package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.dominio.acesso.PerfilAcesso;
import com.example.siggtrat.entidade.UsuarioAplicacao;
import com.example.siggtrat.utilitario.RelogioSistema;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.http.MediaType;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** MVC real, duas sessões autorizadas e transações PostgreSQL separadas. */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class IntegridadeEdicaoRascunhoContratoHttpIT extends ContratosHttpBase {
    @Test
    void versaoZeroInteiraEValidaMasOmissaoEValoresDeTipoOuFaixaInvalidosNaoSao() throws Exception {
        var c = criarCenarioPersistido();
        var corpo = rascunhoDeIntegridade(c);
        JsonNode criado = enviar(c.localA, "/api/contratos", corpo, 201, "criar rascunho");
        long id = criado.path("id").asLong();
        assertThat(criado.path("version").asLong(-1)).isZero();

        corpo.put("descricao", "Não deve ser gravada sem a versão");
        atualizar(c.localA, id, corpo, 400);
        corpo.put("versaoEsperada", null);
        atualizar(c.localA, id, corpo, 400);
        corpo.put("versaoEsperada", -1);
        atualizar(c.localA, id, corpo, 400);
        corpo.put("versaoEsperada", "0");
        atualizar(c.localA, id, corpo, 400);
        corpo.put("versaoEsperada", 0.5);
        atualizar(c.localA, id, corpo, 400);
        JsonNode intacto = consultar(c.localA, base(id), "requisições inválidas preservam a revisão");
        assertThat(intacto.path("descricao").asText()).isEqualTo(criado.path("descricao").asText());
        assertThat(intacto.path("version").asLong(-1)).isZero();

        corpo.put("versaoEsperada", 0);
        JsonNode salvo = atualizar(c.localA, id, corpo, 200);
        assertThat(salvo.path("version").asLong(-1)).isEqualTo(1L);
        assertThat(salvo.path("diaSemanaReduzido").isNull()).isTrue();
        assertThat(salvo.path("horasDiaReduzido").isNull()).isTrue();
    }

    @Test
    void segundaSessaoNaoSobrescreveEPrimeiraPodeUsarARevisaoDaResposta() throws Exception {
        var c = criarCenarioPersistido();
        var outroGestor = segundoGestor(c);
        var corpo = rascunhoDeIntegridade(c);
        long id = enviar(c.localA, "/api/contratos", corpo, 201, "criar rascunho").path("id").asLong();
        long versaoPrimeira = consultar(c.localA, base(id), "primeiro gestor abre").path("version").asLong(-1);
        long versaoSegunda = consultar(outroGestor, base(id), "segundo gestor abre").path("version").asLong(-1);
        assertThat(versaoPrimeira).isZero().isEqualTo(versaoSegunda);

        corpo.put("descricao", "Alteração confirmada pelo primeiro gestor");
        corpo.put("versaoEsperada", versaoPrimeira);
        JsonNode primeiro = atualizar(c.localA, id, corpo, 200);
        assertThat(primeiro.path("version").asLong(-1)).isEqualTo(versaoPrimeira + 1);

        corpo.put("descricao", "Texto do formulário desatualizado");
        corpo.put("versaoEsperada", versaoSegunda);
        JsonNode conflito = atualizar(outroGestor, id, corpo, 409);
        assertThat(conflito.path("code").asText()).isEqualTo("CONTRACT_DRAFT_VERSION_CONFLICT");
        JsonNode vigente = consultar(outroGestor, base(id), "conflito não altera o que foi confirmado");
        assertThat(vigente.path("descricao").asText()).isEqualTo("Alteração confirmada pelo primeiro gestor");
        assertThat(vigente.path("version").asLong(-1)).isEqualTo(primeiro.path("version").asLong(-1));

        corpo.put("descricao", "Continuação com a revisão devolvida pelo PUT");
        corpo.put("versaoEsperada", primeiro.path("version").asLong(-1));
        JsonNode segundo = atualizar(c.localA, id, corpo, 200);
        assertThat(segundo.path("version").asLong(-1)).isEqualTo(versaoPrimeira + 2);
        JsonNode relido = consultar(outroGestor, base(id), "segunda gravação confirmada no banco");
        assertThat(relido.path("descricao").asText()).isEqualTo(corpo.get("descricao"));
        assertThat(relido.path("version").asLong(-1)).isEqualTo(segundo.path("version").asLong(-1));
    }

    @Test
    @Timeout(45)
    void somenteUmDosDoisGestoresSimultaneosSalvaAMesmaRevisao() throws Exception {
        var c = criarCenarioPersistido();
        var outroGestor = segundoGestor(c);
        var corpo = rascunhoDeIntegridade(c);
        JsonNode criado = enviar(c.localA, "/api/contratos", corpo, 201, "criar rascunho");
        long id = criado.path("id").asLong();
        long versao = criado.path("version").asLong(-1);
        corpo.put("versaoEsperada", versao);
        corpo.put("descricao", "Alteração concorrente da primeira sessão");
        var primeiroPedido = autenticar(put(base(id)).contentType(MediaType.APPLICATION_JSON).content(json(corpo)), c.localA);
        corpo.put("descricao", "Alteração concorrente da segunda sessão");
        var segundoPedido = autenticar(put(base(id)).contentType(MediaType.APPLICATION_JSON).content(json(corpo)), outroGestor);

        var inicio = new CyclicBarrier(2);
        var executor = Executors.newFixedThreadPool(2);
        try {
            var primeiro = executor.submit(() -> {
                inicio.await(5, TimeUnit.SECONDS);
                return mvc.perform(primeiroPedido).andReturn();
            });
            var segundo = executor.submit(() -> {
                inicio.await(5, TimeUnit.SECONDS);
                return mvc.perform(segundoPedido).andReturn();
            });
            var a = primeiro.get(30, TimeUnit.SECONDS);
            var b = segundo.get(30, TimeUnit.SECONDS);
            assertThat(java.util.List.of(a.getResponse().getStatus(), b.getResponse().getStatus()))
                    .containsExactlyInAnyOrder(200, 409);
            var sucesso = dados(a.getResponse().getStatus() == 200 ? a : b);
            var conflito = dados(a.getResponse().getStatus() == 409 ? a : b);
            assertThat(conflito.path("code").asText()).isEqualTo("CONTRACT_DRAFT_VERSION_CONFLICT");
            JsonNode persistido = consultar(c.localA, base(id), "somente o vencedor ficou persistido");
            assertThat(persistido.path("descricao").asText()).isEqualTo(sucesso.path("descricao").asText());
            assertThat(persistido.path("version").asLong(-1)).isEqualTo(versao + 1);
        } finally {
            executor.shutdownNow();
        }
    }

    @Test
    void editarDescricaoPreservaJornadaReduzidaAteAPublicacaoEHistorico() throws Exception {
        var c = criarCenarioPersistido();
        var corpo = rascunhoDeIntegridade(c);
        corpo.put("diaSemanaReduzido", "FRIDAY");
        corpo.put("horasDiaReduzido", 4);
        JsonNode criado = enviar(c.localA, "/api/contratos", corpo, 201, "criar rascunho com jornada reduzida");
        long id = criado.path("id").asLong();
        corpo.remove("diaSemanaReduzido");
        corpo.remove("horasDiaReduzido");
        corpo.put("versaoEsperada", criado.path("version").asLong(-1));
        corpo.put("descricao", "Apenas a descrição foi editada");
        conferirJornadaReduzida(atualizar(c.localA, id, corpo, 200));
        conferirJornadaReduzida(consultar(c.localA, base(id), "jornada reduzida persistida"));

        enviar(c.localA, base(id) + "/composicoes", composicao(c, c.cargoA.getId(), 10), 201, "preparar composição");
        var publicado = enviar(c.localA, base(id) + "/publicar",
                mapa("referenciaSei", "SEI-SINTETICO", "dataPublicacao", RelogioSistema.hoje()),
                200, "publicar sem perder jornada reduzida");
        assertThat(publicado.path("estadoNegocial").asText()).isEqualTo("PUBLICADO");
        conferirJornadaReduzida(publicado);
        var historico = consultar(c.localA, base(id) + "/versoes", "fotografia contratual preservada");
        assertThat(historico.size()).isEqualTo(1);
        conferirJornadaReduzida(historico.get(0));
        assertThat(historico.get(0).path("descricao").asText()).isEqualTo(corpo.get("descricao"));
    }

    @Test
    void jornadaExigeParCompletoEApenasComandoExplicitoRemove() throws Exception {
        var c = criarCenarioPersistido();
        var corpo = rascunhoDeIntegridade(c);
        JsonNode criado = enviar(c.localA, "/api/contratos", corpo, 201, "criar rascunho sem jornada reduzida");
        long id = criado.path("id").asLong();
        corpo.put("versaoEsperada", criado.path("version").asLong(-1));
        corpo.put("diaSemanaReduzido", "FRIDAY");
        atualizar(c.localA, id, corpo, 400);
        corpo.put("horasDiaReduzido", 25);
        atualizar(c.localA, id, corpo, 400);
        corpo.put("horasDiaReduzido", 4);
        var comPar = atualizar(c.localA, id, corpo, 200);
        conferirJornadaReduzida(comPar);

        corpo.put("versaoEsperada", comPar.path("version").asLong(-1));
        corpo.put("removerJornadaReduzida", true);
        atualizar(c.localA, id, corpo, 400);
        corpo.remove("removerJornadaReduzida");
        corpo.put("diaSemanaReduzido", null);
        corpo.put("horasDiaReduzido", null);
        var semAlteracaoDoPar = atualizar(c.localA, id, corpo, 200);
        conferirJornadaReduzida(semAlteracaoDoPar);
        corpo.put("versaoEsperada", semAlteracaoDoPar.path("version").asLong(-1));
        corpo.put("removerJornadaReduzida", true);
        var removido = atualizar(c.localA, id, corpo, 200);
        assertThat(removido.path("diaSemanaReduzido").isNull()).isTrue();
        assertThat(removido.path("horasDiaReduzido").isNull()).isTrue();
        var relido = consultar(c.localA, base(id), "remoção explícita confirmada");
        assertThat(relido.path("diaSemanaReduzido").isNull()).isTrue();
        assertThat(relido.path("horasDiaReduzido").isNull()).isTrue();
    }

    private void conferirJornadaReduzida(JsonNode contrato) {
        assertThat(contrato.path("diaSemanaReduzido").asText()).isEqualTo("FRIDAY");
        assertThat(contrato.path("horasDiaReduzido").asInt(-1)).isEqualTo(4);
    }

    private UsuarioAplicacao segundoGestor(Cenario c) {
        return emTransacao(() -> usuario(PerfilAcesso.GESTOR_LOCAL, c.gestaoA));
    }

    private Map<String, Object> rascunhoDeIntegridade(Cenario c) {
        var inicio = RelogioSistema.hoje().plusDays(2);
        return rascunho(c, "INTEGRIDADE-" + UUID.randomUUID(), 10, inicio, inicio.plusDays(60));
    }

    private JsonNode atualizar(UsuarioAplicacao gestor, long id, Map<String, Object> corpo, int esperado) throws Exception {
        return dados(executar(gestor, put(base(id)).contentType(MediaType.APPLICATION_JSON).content(json(corpo)),
                esperado, "atualizar rascunho com controle de revisão"));
    }
}
