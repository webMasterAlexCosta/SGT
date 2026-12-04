package com.example.siggtrat.seguranca;

import com.example.siggtrat.configuracao.ConfiguracaoSeguranca;
import jakarta.servlet.Filter;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;

import java.util.List;

import static com.example.siggtrat.constante.ConstantesDominio.*;
import static org.junit.jupiter.api.Assertions.*;

/** Política HTTP real, com principal sintético autenticado. PaineisHttpIT cobre MVC, JWT e PostgreSQL reais. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PresidenciaCadeiaAutorizacaoTest {
    private AnnotationConfigWebApplicationContext contexto;
    private Filter cadeia;

    @BeforeAll
    void abrir() {
        contexto = new AnnotationConfigWebApplicationContext();
        contexto.setServletContext(new MockServletContext());
        contexto.register(ConfiguracaoSeguranca.class, CsrfJwtCadeiaRegressaoTest.ConfiguracaoTeste.class);
        contexto.refresh();
        cadeia = contexto.getBean("springSecurityFilterChain", Filter.class);
    }

    @AfterAll
    void fechar() {
        if (contexto != null) contexto.close();
    }

    @Test
    void agregadoExclusivoDaPresidenciaENaoDaAdministracaoTecnica() throws Exception {
        conferir(PERFIL_PRESIDENTE, "/api/painel-executivo", 204);
        for (String perfil : List.of(PERFIL_ADMINISTRADOR, PERFIL_GESTOR_NACIONAL,
                PERFIL_GESTOR_ESTADUAL, PERFIL_GESTOR_LOCAL, PERFIL_OPERACIONAL)) {
            conferir(perfil, "/api/painel-executivo", 403);
        }
        conferir(null, "/api/painel-executivo", 401);
    }

    @Test
    void presidenteConservaContaPropriaSemReceberConsultasOperacionais() throws Exception {
        for (String rota : List.of("/api/autenticacao/sessao", "/api/usuarios/meu-perfil",
                "/api/perfil/2fa/status")) conferir(PERFIL_PRESIDENTE, rota, 204);
        for (String rota : List.of("/api/painel/gestao", "/api/contratos", "/api/ocorrencias",
                "/api/pessoas", "/api/vinculos-contratuais", "/api/relatorios/frequencia-consolidada",
                "/api/relatorios/administrativos/emissoes")) conferir(PERFIL_PRESIDENTE, rota, 403);
    }

    @Test
    void gestoresEAdministradorConservamConsultaDeRelatorioOperacional() throws Exception {
        for (String perfil : List.of(PERFIL_GESTOR_LOCAL, PERFIL_GESTOR_ESTADUAL,
                PERFIL_GESTOR_NACIONAL, PERFIL_ADMINISTRADOR)) {
            conferir(perfil, "/api/relatorios/frequencia-consolidada", 204);
        }
        conferir(PERFIL_OPERACIONAL, "/api/relatorios/frequencia-consolidada", 403);
        conferir(PERFIL_OPERACIONAL, "/api/ocorrencias", 204);
    }

    private void conferir(String perfil, String rota, int esperado) throws Exception {
        var requisicao = new MockHttpServletRequest(contexto.getServletContext(), "GET", rota);
        var resposta = new MockHttpServletResponse();
        try {
            if (perfil != null) {
                var sessao = SecurityContextHolder.createEmptyContext();
                sessao.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(
                        "conta-do-ensaio", null, List.of(new SimpleGrantedAuthority(perfil))));
                new RequestAttributeSecurityContextRepository().saveContext(sessao, requisicao, resposta);
            }
            // O sentinela 204 só é emitido se a cadeia realmente entregar a requisição.
            cadeia.doFilter(requisicao, resposta, (req, resp) -> {
                assertNotNull(perfil, "Um pedido anônimo não deveria chegar ao recurso");
                var auth = SecurityContextHolder.getContext().getAuthentication();
                assertNotNull(auth);
                assertTrue(auth.getAuthorities().contains(new SimpleGrantedAuthority(perfil)));
                ((HttpServletResponse) resp).setStatus(204);
            });
            assertEquals(esperado, resposta.getStatus(), () -> perfil + " GET " + rota);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
