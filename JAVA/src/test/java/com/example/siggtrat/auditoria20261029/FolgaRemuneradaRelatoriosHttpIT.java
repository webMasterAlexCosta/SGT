package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.entidade.UsuarioAplicacao;
import com.example.siggtrat.repositorio.EmissaoRelatorioAdministrativoRepositorio;
import com.example.siggtrat.utilitario.RelogioSistema;
import com.fasterxml.jackson.databind.JsonNode;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@Transactional(propagation = Propagation.NOT_SUPPORTED)
class FolgaRemuneradaRelatoriosHttpIT extends AuditoriaHttpSuporte {
    private static final String REL = "/api/relatorios";
    private static final String EMI = REL + "/administrativos/emissoes";
    private static final String FREQ = "FREQUENCIA_CONSOLIDADA";

    @Autowired private EmissaoRelatorioAdministrativoRepositorio emissoes;

    @Test
    void folgaAprovadaRetiraPendenciaEAtualizaApuracaoSemRegravarEmissaoAnterior() throws Exception {
        Cenario c = criarCenarioPersistido();
        declararFonteNominalSintetica(c, "FOLGA-RELATORIOS-1416");
        LocalDate inicio = DATA.minusDays(1);
        LocalDate rejeitada = DATA.plusDays(1);
        LocalDate semFolga = DATA.plusDays(2);
        ajuste(c, inicio, "PENDENTE");
        ajuste(c, rejeitada, "REJEITADO");
        emTransacao(() -> {
            var falta = frequencia(c, false, semFolga, "FALTA");
            falta.setObservacao("Falta sintética em dia sem folga");
            return null;
        });
        JsonNode emissaoAnterior = emitir(c, FREQ, "PDF", inicio, semFolga);
        long anteriorId = meta(emissaoAnterior).path("id").asLong();
        byte[] snapshot = emissoes.findById(anteriorId).orElseThrow().getConteudoSnapshotGzip();
        assertDia(dia(emissaoAnterior.path("conteudo"), DATA), "SEM_LANCAMENTO", true, 480);
        assertEquals(3, totais(emissaoAnterior.path("conteudo")).path("semLancamento").asInt());

        ajuste(c, DATA, "APROVADO");

        for (UsuarioAplicacao leitor : List.of(c.localA, c.estadualA)) {
            JsonNode atual = dados(executar(leitor, get(REL + "/frequencia-consolidada")
                            .param("inicio", inicio.toString()).param("fim", semFolga.toString())
                            .param("contratoIds", c.contratoA.getId().toString()),
                    200, "Consulta nominal com os quatro controles"));
            assertDia(dia(atual, inicio), "SEM_LANCAMENTO", true, 480);
            assertDia(dia(atual, DATA), "FOLGA_REMUNERADA", false, 0);
            assertFalse(dia(atual, DATA).path("lancado").asBoolean());
            assertTrue(dia(atual, DATA).path("folgaRemuneradaAprovada").asBoolean());
            assertDia(dia(atual, rejeitada), "SEM_LANCAMENTO", true, 480);
            assertDia(dia(atual, semFolga), "FALTA", true, 480);
            assertEquals(3, totais(atual).path("diasTrabalhaveis").asInt());
            assertEquals(2, totais(atual).path("semLancamento").asInt());
            assertEquals(1, totais(atual).path("faltas").asInt());
            assertEquals(1440, totais(atual).path("minutosPrevistos").asInt());

            JsonNode cobertura = dados(executar(leitor, get("/api/painel/analitico")
                            .param("referencia", DATA.toString()).param("contratoId", c.contratoA.getId().toString()),
                    200, "Cobertura no dia da folga")).path("indicadores").path("cobertura");
            assertEquals(0, cobertura.path("esperados").asInt(-1));
            assertEquals(0, cobertura.path("pendentes").asInt(-1));

            JsonNode resumo = dados(executar(leitor, get(REL + "/absenteismo/resumo").param("mes", "6")
                            .param("ano", "2026").param("contratoId", c.contratoA.getId().toString()),
                    200, "Junho de 2026 com 22 dias de segunda a sexta e uma folga aprovada"));
            assertEquals(21, resumo.path("diasTrabalhaveis").asInt(-1));
            assertEquals(1, resumo.path("faltas").asInt(-1));
            assertEquals(4.76, resumo.path("taxaGeral").asDouble(-1));
            assertEquals(20, resumo.path("cobertura").path("diasPendentes").asInt(-1));
        }
        JsonNode relida = dados(executar(c.localA, get(EMI + "/{id}", anteriorId), 200, "Releitura formal"));
        assertEquals("SUPERADA", meta(relida).path("estado").asText());
        assertEquals(meta(emissaoAnterior).path("hashConteudo"), meta(relida).path("hashConteudo"));
        assertEquals(emissaoAnterior.path("conteudo"), relida.path("conteudo"));
        assertArrayEquals(snapshot, emissoes.findById(anteriorId).orElseThrow().getConteudoSnapshotGzip());

        for (String formato : List.of("PDF", "XLSX")) {
            JsonNode formal = emitir(c, FREQ, formato, inicio, semFolga);
            assertEquals(2, totais(formal.path("conteudo")).path("semLancamento").asInt());
            long id = meta(formal).path("id").asLong();
            var arquivo = executar(c.estadualA, get(EMI + "/{id}/arquivo", id), 200, "Arquivo formal atualizado");
            var direto = executar(c.estadualA, get(REL + "/frequencia-consolidada/exportacao")
                    .param("inicio", inicio.toString()).param("fim", semFolga.toString())
                    .param("contratoIds", c.contratoA.getId().toString()).param("formato", formato),
                    200, "Arquivo direto no mesmo recorte");
            for (var download : List.of(arquivo, direto)) {
                byte[] bytes = download.getResponse().getContentAsByteArray();
                if (formato.equals("XLSX")) {
                    assertTrue(PlanilhaXlsxAssercoes.linhasXlsx(bytes).stream().anyMatch(linha ->
                            linha.containsAll(List.of("FR", "SL", "F"))), "FR, SL e falta nas células da mesma pessoa");
                } else {
                    PdfReader leitor = new PdfReader(bytes);
                    try {
                        String pagina = new PdfTextExtractor(leitor).getTextFromPage(1);
                        assertTrue(pagina.contains("FR") && pagina.contains("SL"), pagina);
                    } finally { leitor.close(); }
                }
            }
        }

        executar(c.presidente, get(EMI + "/{id}", anteriorId), 403, "Presidência continua agregada");
        executar(c.localB, get(EMI + "/{id}", anteriorId), 404, "Outra gestão continua fora do recorte");
    }

    @Test
    void folgaDeHojeApareceNoPostoEPermaneceForaDoCorteFormal() throws Exception {
        LocalDate hoje = RelogioSistema.hoje();
        Cenario c = emTransacao(() -> criarCenario(hoje.getDayOfWeek()));
        JsonNode inicial = dados(executar(c.operacionalA, get("/api/frequencias/acompanhamento-posto")
                .param("granularidade", "DIARIO").param("referencia", hoje.toString())
                .param("lotacaoId", c.lotacaoA.getId().toString()).param("jornadaId", c.jornadaA.getId().toString()),
                200, "Acompanhamento intradia antes da aprovação")).path("totais");
        assertEquals(1, inicial.path("previstos").asInt(-1));
        ajuste(c, hoje, "APROVADO");
        for (String periodo : List.of("DIARIO", "SEMANAL", "MENSAL", "TRIMESTRAL", "ANUAL")) {
            var posto = dados(executar(c.operacionalA, get("/api/frequencias/acompanhamento-posto")
                    .param("granularidade", periodo).param("referencia", hoje.toString())
                    .param("lotacaoId", c.lotacaoA.getId().toString()).param("jornadaId", c.jornadaA.getId().toString()),
                    200, "Posto nos cinco períodos"));
            assertEquals(0, posto.path("totais").path("lancados").asInt(-1));
            if (periodo.equals("DIARIO")) assertEquals(0, posto.path("totais").path("previstos").asInt(-1));
        }
        JsonNode formal = emitir(c, FREQ, "VISUALIZACAO", hoje.minusDays(1), hoje.plusDays(1));
        assertEquals(hoje.minusDays(1).toString(), meta(formal).path("periodo").path("dataCorte").asText());
        assertTrue(dia(formal.path("conteudo"), hoje).isMissingNode());
    }

    private void ajuste(Cenario c, LocalDate data, String status) throws Exception {
        executar(c.localA, post("/api/frequencias-excecoes").contentType(APPLICATION_JSON).content(json(Map.of(
                        "empregadoId", c.empregadoA.getId(), "dataInicio", data, "dataFim", data,
                        "tipo", "FOLGA_REMUNERADA", "status", status))),
                201, "Exceção sintética registrada pelo Gestor Local");
    }

    private JsonNode emitir(Cenario c, String tipo, String formato, LocalDate inicio, LocalDate fim) throws Exception {
        return dados(executar(c.localA, post(EMI).contentType(APPLICATION_JSON).content(json(Map.of(
                        "tipo", tipo, "formato", formato, "inicio", inicio, "fim", fim,
                        "contratoIds", List.of(c.contratoA.getId()), "chaveIdempotencia", UUID.randomUUID().toString()))),
                201, "Emissão formal no recorte"));
    }

    private static JsonNode meta(JsonNode emissao) { return emissao.path("metadados"); }
    private static JsonNode totais(JsonNode relatorio) { return relatorio.path("totais"); }
    private static JsonNode dia(JsonNode relatorio, LocalDate data) {
        return relatorio.path("registros").path(0).path("diario").path(data.toString());
    }

    private static void assertDia(JsonNode dia, String estado, boolean trabalha, int minutos) {
        assertEquals(estado, dia.path("status").asText(), dia.toString());
        assertEquals(trabalha, dia.path("diaTrabalho").asBoolean());
        assertEquals(minutos, dia.path("minutosPrevistos").asInt(-1));
    }
}
