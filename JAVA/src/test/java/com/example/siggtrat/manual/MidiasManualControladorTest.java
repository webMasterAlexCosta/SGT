package com.example.siggtrat.manual;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.example.siggtrat.configuracao.TratadorRespostaSucesso;
import com.example.siggtrat.diagnostico.AspectoDiagnosticoOperacao;
import com.example.siggtrat.dominio.acesso.PerfilAcesso;
import com.example.siggtrat.seguranca.DetalhesUsuarioAutenticado;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.slf4j.LoggerFactory;
import org.springframework.aop.aspectj.annotation.AspectJProxyFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class MidiasManualControladorTest {
    private static final String BASE = "/api/manual/midias";
    private static final String ADMIN = "parametros-consulta-admin";
    private static final String OPERACIONAL = "frequencia-operacional";
    private static final PerfilAcesso PAPEL_ADMIN = PerfilAcesso.ADMINISTRADOR;
    private static final PerfilAcesso PAPEL_OPERACIONAL = PerfilAcesso.OPERACIONAL;
    private static final byte[] VIDEO_FIXTURE = {0, 1, 2, 3, 4, 5};
    @TempDir Path temporarios;

    @ParameterizedTest
    @CsvSource({
        "OPERACIONAL, frequencia-operacional, 5",
        "GESTOR_LOCAL, contrato-publicacao-local, 5",
        "GESTOR_ESTADUAL, frequencia-leitura-estadual, 4",
        "GESTOR_NACIONAL, frequencia-mensal-nacional, 3",
        "ADMINISTRADOR, parametros-consulta-admin, 3",
        "OPERACIONAL, revisao-solicitar-operacional, 4",
        "GESTOR_LOCAL, revisao-decidir-local, 4"
    })
    void listaSomenteJornadaPublicadaParaOPerfilDoPrincipal(PerfilAcesso perfil, String id, int total) throws Exception {
        preparar(perfil, id, total);
        preparar(PerfilAcesso.OPERACIONAL, "outra-jornada-nao-declarada", total);

        mvc(temporarios).perform(get(BASE).principal(sessao(perfil)).param("perfil", "OPERACIONAL"))
            .andExpect(status().isOk())
            .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "private, no-store"))
            .andExpect(jsonPath("$.data.length()").value(1))
            .andExpect(jsonPath("$.data[0].idJornada").value(id))
            .andExpect(jsonPath("$.data[0].passos.length()").value(total))
            .andExpect(jsonPath("$.data[0].passos[0].id").value("p01"));
    }

    @Test void catalogoExecutivoNaoReutilizaVideoDaPreviaAdministrativaAntiga() throws Exception {
        final String idAntigo = "previa-administrativa-presidente";
        preparar(PerfilAcesso.PRESIDENTE, idAntigo, 3);
        var cliente = mvc(temporarios);
        cliente.perform(get(BASE).principal(sessao(PerfilAcesso.PRESIDENTE)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(0));
        cliente.perform(get(BASE + "/" + idAntigo + "/jornada.mp4")
                .principal(sessao(PerfilAcesso.PRESIDENTE)))
            .andExpect(status().isNotFound()).andExpect(content().bytes(new byte[0]));
    }

    @Test void videosUsamRangeComOsBytesSelecionadosENaoSaoCacheados() throws Exception {
        preparar(PAPEL_ADMIN, ADMIN, 3);
        var cliente = mvc(temporarios);
        var resposta = cliente.perform(get(BASE + "/" + ADMIN + "/jornada.mp4")
                .principal(sessao(PAPEL_ADMIN)).header(HttpHeaders.RANGE, "bytes=1-3"))
            .andExpect(request().asyncStarted()).andReturn();
        cliente.perform(asyncDispatch(resposta))
            .andExpect(status().isPartialContent())
            .andExpect(content().contentType("video/mp4"))
            .andExpect(header().string(HttpHeaders.CONTENT_RANGE, "bytes 1-3/6"))
            .andExpect(header().string(HttpHeaders.ACCEPT_RANGES, "bytes"))
            .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "private, no-store"))
            .andExpect(header().string("Cross-Origin-Resource-Policy", "same-origin"))
            .andExpect(content().bytes(new byte[]{1, 2, 3}));
        cliente.perform(get(BASE + "/" + ADMIN + "/jornada.mp4")
                .principal(sessao(PAPEL_ADMIN)).header(HttpHeaders.RANGE, "bytes=12-15"))
            .andExpect(status().isRequestedRangeNotSatisfiable())
            .andExpect(header().string(HttpHeaders.CONTENT_RANGE, "bytes */6"))
            .andExpect(content().bytes(new byte[0]));
        cliente.perform(head(BASE + "/" + ADMIN + "/jornada.mp4").principal(sessao(PAPEL_ADMIN)))
            .andExpect(status().isOk())
            .andExpect(header().longValue(HttpHeaders.CONTENT_LENGTH, 6L))
            .andExpect(content().bytes(new byte[0]));
    }

    @Test void imagensELegendasTemTiposPropriosESemRedirecionar() throws Exception {
        preparar(PAPEL_ADMIN, ADMIN, 3);
        var cliente = mvc(temporarios);
        var imagem = cliente.perform(get(BASE + "/" + ADMIN + "/p01.png").principal(sessao(PAPEL_ADMIN)))
            .andExpect(request().asyncStarted()).andReturn();
        cliente.perform(asyncDispatch(imagem))
            .andExpect(status().isOk())
            .andExpect(content().contentType("image/png"))
            .andExpect(header().string("X-Content-Type-Options", "nosniff"));
        var legenda = cliente.perform(get(BASE + "/" + ADMIN + "/legendas.vtt").principal(sessao(PAPEL_ADMIN)))
            .andExpect(request().asyncStarted()).andReturn();
        cliente.perform(asyncDispatch(legenda))
            .andExpect(status().isOk())
            .andExpect(content().contentType("text/vtt;charset=UTF-8"))
            .andExpect(content().string("WEBVTT\n\n"));
    }

    @Test void naoForneceMidiaSemSessaoNemParaOutroPerfil() throws Exception {
        preparar(PAPEL_ADMIN, ADMIN, 3);
        preparar(PAPEL_OPERACIONAL, OPERACIONAL, 5);
        var cliente = mvc(temporarios);
        cliente.perform(get(BASE + "/" + ADMIN + "/p01.png"))
            .andExpect(status().isUnauthorized()).andExpect(content().bytes(new byte[0]));
        cliente.perform(get(BASE + "/" + ADMIN + "/p01.png").param("perfil", "ADMINISTRADOR")
                .principal(sessao(PAPEL_OPERACIONAL)))
            .andExpect(status().isNotFound()).andExpect(content().bytes(new byte[0]));
        cliente.perform(get(BASE + "/" + ADMIN + "/jornada.json").principal(sessao(PAPEL_ADMIN)))
            .andExpect(status().isNotFound()).andExpect(content().bytes(new byte[0]));
        cliente.perform(get(BASE).principal(sessao(PAPEL_ADMIN)))
            .andExpect(jsonPath("$.data[0].idJornada").value(ADMIN))
            .andExpect(jsonPath("$.data.length()").value(1));
    }

    @Test void diretorioNaoConfiguradoOuJornadaIncompletaMantemCatalogoVazio() throws Exception {
        var pasta = preparar(PAPEL_ADMIN, ADMIN, 3);
        Files.delete(pasta.resolve("p02.png"));
        for (var cliente : List.of(mvc(null), mvc(temporarios))) {
            cliente.perform(get(BASE).principal(sessao(PAPEL_ADMIN)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
            cliente.perform(get(BASE + "/" + ADMIN + "/jornada.mp4").principal(sessao(PAPEL_ADMIN)))
                .andExpect(status().isNotFound()).andExpect(content().bytes(new byte[0]));
        }
    }

    @Test void minutagemIncoerenteNaoPublicaArquivos() throws Exception {
        var pasta = preparar(PAPEL_ADMIN, ADMIN, 3);
        Files.writeString(pasta.resolve("jornada.json"), manifesto(ADMIN, 3).replace("20000", "900000"));
        var cliente = mvc(temporarios);
        cliente.perform(get(BASE).principal(sessao(PAPEL_ADMIN)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
        cliente.perform(get(BASE + "/" + ADMIN + "/legendas.vtt").principal(sessao(PAPEL_ADMIN)))
            .andExpect(status().isNotFound());
    }

    @Test void pastaDeMidiasNaoResolveLinksSimbolicosForaDaRaiz() throws Exception {
        var pasta = preparar(PAPEL_ADMIN, ADMIN, 3);
        var raiz = temporarios.resolve("publicacao");
        Files.createDirectories(raiz.resolve("ADMINISTRADOR"));
        Files.createSymbolicLink(raiz.resolve("ADMINISTRADOR").resolve(ADMIN), pasta);
        var cliente = mvc(raiz);
        cliente.perform(get(BASE).principal(sessao(PAPEL_ADMIN)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
        cliente.perform(get(BASE + "/" + ADMIN + "/jornada.mp4").principal(sessao(PAPEL_ADMIN)))
            .andExpect(status().isNotFound()).andExpect(content().bytes(new byte[0]));
    }

    @Test void registraInterrupcaoDoFluxoSemDadosPrivadosEPreservaProxyDeClasse() throws Exception {
        var pasta = preparar(PAPEL_ADMIN, ADMIN, 3);
        var controlador = new MidiasManualControlador(new CatalogoMidiasManual(temporarios.toString(), new ObjectMapper()));
        var fabrica = new AspectJProxyFactory(controlador);
        fabrica.setProxyTargetClass(true);
        fabrica.addAspect(new AspectoDiagnosticoOperacao());
        MidiasManualControlador proxied = fabrica.getProxy();

        var logger = (Logger) LoggerFactory.getLogger(MidiasManualControlador.class);
        Level nivelInicial = logger.getLevel();
        var appender = new ListAppender<ILoggingEvent>();
        appender.start();
        logger.addAppender(appender);
        logger.setLevel(Level.DEBUG);
        try {
            var pedido = new MockHttpServletRequest("GET", BASE + "/" + ADMIN + "/jornada.mp4");
            var resposta = proxied.obter(sessao(PAPEL_ADMIN), pedido, ADMIN, "jornada.mp4");
            var corpo = resposta.getBody();
            assertNotNull(corpo);
            Files.delete(pasta.resolve("jornada.mp4"));
            assertThrows(IOException.class, () -> corpo.writeTo(new ByteArrayOutputStream()));

            var mensagens = appender.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
            assertTrue(mensagens.stream().anyMatch(m -> m.contains("MidiasManualControlador.obter")));
            assertTrue(mensagens.stream().anyMatch(m -> m.contains("MidiasManualControlador.transmitir")
                && m.contains("fase=interrompida") && m.contains("NoSuchFileException")));
            assertTrue(appender.list.stream().allMatch(e -> e.getThrowableProxy() == null));
            assertTrue(mensagens.stream().noneMatch(m -> m.contains(pasta.toString()) || m.contains(ADMIN)
                || m.contains("jornada.mp4") || m.contains("conta-sintetica") || m.contains("PERFIL_ADMINISTRADOR")
                || m.contains("credencial-nao-utilizada")));
        } finally {
            logger.detachAppender(appender);
            logger.setLevel(nivelInicial);
            appender.stop();
        }
    }

    private static MockMvc mvc(Path diretorio) {
        var mapper = new ObjectMapper();
        var controlador = new MidiasManualControlador(new CatalogoMidiasManual(
            diretorio == null ? "" : diretorio.toString(), mapper));
        return MockMvcBuilders.standaloneSetup(controlador)
            .setControllerAdvice(new TratadorRespostaSucesso(mapper)).build();
    }

    private static Authentication sessao(PerfilAcesso perfil) {
        var autoridades = List.of(new SimpleGrantedAuthority(perfil.autoridade()));
        var principal = new DetalhesUsuarioAutenticado("conta-sintetica", "credencial-nao-utilizada",
            true, true, autoridades, false);
        return UsernamePasswordAuthenticationToken.authenticated(principal, null, autoridades);
    }

    private Path preparar(PerfilAcesso perfil, String id, int total) throws IOException {
        var pasta = Files.createDirectories(temporarios.resolve(perfil.name()).resolve(id));
        Files.write(pasta.resolve("jornada.mp4"), VIDEO_FIXTURE);
        Files.writeString(pasta.resolve("legendas.vtt"), "WEBVTT\n\n");
        for (int passo = 1; passo <= total; passo++) {
            Files.write(pasta.resolve("p%02d.png".formatted(passo)), new byte[]{1, 5});
        }
        Files.writeString(pasta.resolve("jornada.json"), manifesto(id, total));
        return pasta;
    }

    private static String manifesto(String id, int total) {
        var passos = IntStream.range(0, total).mapToObj(indice ->
            "{\"id\":\"p%02d\", \"inicioMs\":%d}".formatted(indice + 1, indice * 10_000))
            .collect(Collectors.joining(","));
        return "{\"idJornada\":\"%s\",\"duracaoMs\":120000,\"passos\":[%s]}".formatted(id, passos);
    }
}
