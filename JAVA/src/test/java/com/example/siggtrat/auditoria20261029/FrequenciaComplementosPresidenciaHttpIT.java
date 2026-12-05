package com.example.siggtrat.auditoria20261029;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/** Conferência das fontes gerenciais e do agregado executivo por perfil. */
class FrequenciaComplementosPresidenciaHttpIT extends ContratosHttpBase {

    @ParameterizedTest
    @ValueSource(strings = {"excecoes", "adicionais"})
    void gestoresConsultamComplementosEPresidenciaConsultaSomenteAgregado(String recurso) throws Exception {
        Cenario c = criarCenario();
        // O controle de minimização parte de uma identidade histórica comprovada.
        // A fixture genérica continua sem fonte para os cenários de ausência.
        declararFonteNominalSintetica(c, "COMPLEMENTOS-PRESIDENCIA-" + recurso);
        String rota = "/api/frequencias-" + recurso;
        String narrativaOriginal = "Comprovante pessoal apresentado para compensacao original";
        String narrativaRetificada = "Conferencia pessoal reservada do documento retificado";
        String campoNarrativa = recurso.equals("excecoes") ? "observacao" : "justificativa";
        Map<String, Object> corpo = recurso.equals("excecoes")
                ? mapa("empregadoId", c.empregadoA.getId(), "dataInicio", DATA, "dataFim", DATA,
                        "tipo", "FOLGA_REMUNERADA", campoNarrativa, narrativaOriginal)
                : mapa("empregadoId", c.empregadoA.getId(), "dataReferencia", DATA, "tipo", "RT",
                        "minutos", 60, "quantidade", 1, campoNarrativa, narrativaOriginal);
        JsonNode criado = enviar(c.localA, rota, corpo, 201, "Gestor publica a fonte manual no contexto valido");
        long id = criado.path("id").asLong();
        Map<String, Object> retificacao = mapa(campoNarrativa, narrativaRetificada);
        if (recurso.equals("excecoes")) retificacao.put("justificativa", "Conferencia documental corrigiu a narrativa pessoal");
        executar(c.localA, put(rota + "/{id}", id).contentType(APPLICATION_JSON)
                        .content(json(retificacao)),
                200, "Retificacao produz duas fotografias pessoais preservadas");
        JsonNode provaOriginal = consultar(c.localA, rota + "/" + id + "/eventos",
                "Gestor Local consulta a prova integral");
        assertEquals(2, provaOriginal.size());
        assertEquals(c.empregadoA.getNome(), provaOriginal.get(0).path("fotografia").path("empregadoNome").asText());
        assertEquals(narrativaOriginal, provaOriginal.get(0).path("fotografia").path(campoNarrativa).asText());

        JsonNode lista = dados(executar(c.estadualA, get(rota).param("data", DATA.toString())
                        .param("contratoId", c.contratoA.getId().toString()),
                200, "Gestor Estadual consulta a fonte do seu estado"));
        assertEquals(1, lista.path("content").size());
        JsonNode item = lista.path("content").get(0);
        assertEquals(id, item.path("id").asLong());
        assertEquals(criado.path("tipo").asText(), item.path("tipo").asText());
        assertEquals(c.empregadoA.getNome(), item.path("empregadoNome").asText());
        assertEquals("", item.path(campoNarrativa).asText(""), "O acesso estadual minimiza a narrativa");

        JsonNode eventos = consultar(c.estadualA, rota + "/" + id + "/eventos",
                "Gestor Estadual consulta as versões da fonte autorizada");
        assertEquals(2, eventos.size());
        for (int versao = 0; versao < eventos.size(); versao++) {
            JsonNode evento = eventos.get(versao);
            assertEquals(versao + 1, evento.path("numeroVersao").asInt());
            assertEquals(provaOriginal.get(versao).path("hashVersao").asText(), evento.path("hashVersao").asText(),
                    "A consulta estadual preserva o hash da prova integral armazenada");
            assertEquals(c.empregadoA.getNome(), evento.path("fotografia").path("empregadoNome").asText());
            assertEquals("", evento.path("fotografia").path(campoNarrativa).asText(""));
            assertEquals("", evento.path("usuarioUsername").asText(""));
            assertEquals("", evento.path("justificativa").asText(""));
        }
        assertFalse(eventos.toString().contains(narrativaOriginal));
        assertFalse(eventos.toString().contains(narrativaRetificada));

        executar(c.presidente, get(rota).param("data", DATA.toString())
                        .param("contratoId", c.contratoA.getId().toString()),
                403, "A lista de complementos pertence ao fluxo gerencial");
        executar(c.presidente, get(rota + "/{id}/eventos", id),
                403, "As versões nominais pertencem ao fluxo gerencial");

        var diaControle = DATA.minusDays(1);
        var antes = dados(executar(c.presidente, get("/api/painel-executivo")
                        .param("competencia", "2026-06").param("dataCorte", diaControle.toString()),
                200, "Agregado executivo anterior ao lançamento de controle")).path("total");
        enviar(c.localA, "/api/frequencias", mapa("vinculoContratualId", c.vinculoA.getId(),
                "dataReferencia", diaControle, "status", "PRESENCA",
                "entrada1", "08:00", "saida1", "12:00", "entrada2", "13:00", "saida2", "17:00",
                "chaveIdempotencia", "agregado-complemento-" + c.vinculoA.getId(),
                "justificativaRetificacao", "Registro sintético para o controle do agregado"), 200,
                "Gestor registra a presença do dia de controle");
        var executivo = dados(executar(c.presidente, get("/api/painel-executivo")
                        .param("competencia", "2026-06").param("dataCorte", diaControle.toString()),
                200, "Presidência consulta o agregado com a presença registrada"));
        var total = executivo.path("total");
        assertEquals(antes.path("diasComLancamento").asLong() + 1, total.path("diasComLancamento").asLong());
        assertEquals(antes.path("presencas").asLong() + 1, total.path("presencas").asLong());
        assertEquals(antes.path("minutosFisicos").asLong() + 480, total.path("minutosFisicos").asLong());
        assertFalse(executivo.toString().contains(c.empregadoA.getNome()));
        assertFalse(executivo.toString().contains(narrativaOriginal));
        assertFalse(executivo.toString().contains(narrativaRetificada));

        executar(c.presidente, post(rota).contentType(APPLICATION_JSON).content(json(corpo)),
                403, "O cadastro de complemento pertence ao Gestor Local");
        executar(c.presidente, put(rota + "/{id}", id).contentType(APPLICATION_JSON)
                        .content(json(mapa(campoNarrativa, "Tentativa sem competencia de escrita"))),
                403, "A retificação de complemento pertence ao Gestor Local");
        executar(c.presidente, delete(rota + "/{id}", id),
                403, "O cancelamento de complemento pertence ao Gestor Local");
        assertEquals(provaOriginal, consultar(c.localA, rota + "/" + id + "/eventos",
                "A prova integral permanece idêntica após as consultas e recusas"));
    }
}
