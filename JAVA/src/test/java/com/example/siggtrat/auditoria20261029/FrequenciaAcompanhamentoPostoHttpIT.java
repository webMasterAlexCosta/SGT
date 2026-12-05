package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.entidade.Jornada;
import com.example.siggtrat.entidade.Lotacao;
import com.example.siggtrat.entidade.UsuarioAplicacao;
import com.example.siggtrat.utilitario.RelogioSistema;
import com.fasterxml.jackson.databind.JsonNode;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

class FrequenciaAcompanhamentoPostoHttpIT extends AuditoriaHttpSuporte {
    private static final String POSTO = "/api/frequencias/acompanhamento-posto";
    private static final String OFICIAL = "/api/relatorios/frequencia-consolidada";

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void cincoPeriodosConferemComContagemIndependenteEArquivosEmCadaEscopo() throws Exception {
        Cenario c = criarCenarioPersistido();
        declararFonteNominalSintetica(c, "FREQUENCIA-147-PERIODOS");
        emTransacao(() -> {
            var parcial = frequencia(c, false, DATA, "PRESENCA_PARCIAL");
            parcial.setEntrada1("08:00"); parcial.setSaida1("12:00");
            frequencia(c, false, DATA.minusDays(1), "FALTA");
            frequencia(c, false, DATA.plusDays(1), "ATESTADO");
            frequencia(c, true, DATA, "FALTA");
            return null;
        });

        var periodos = List.of(new Periodo("DIARIO", DATA, 1, 1, 0),
                new Periodo("SEMANAL", LocalDate.of(2026, 6, 8), 3, 3, 1),
                new Periodo("MENSAL", LocalDate.of(2026, 6, 1), 8, 10, 1),
                new Periodo("TRIMESTRAL", LocalDate.of(2026, 4, 1), 51, 3, 1),
                new Periodo("ANUAL", LocalDate.of(2026, 1, 1), 115, 6, 1));
        for (var p : periodos) {
            JsonNode posto = dados(executar(c.operacionalA, posto(p.tipo(), DATA, c.lotacaoA.getId(), c.jornadaA.getId()),
                    200, "Acompanhamento do posto " + p.tipo()));
            assertEquals(p.inicio().toString(), posto.path("inicio").asText());
            assertEquals(DATA.toString(), posto.path("fim").asText());
            assertFalse(posto.path("incluiHoje").asBoolean());
            assertEquals(p.faixas(), posto.path("faixas").size());
            JsonNode t = posto.path("totais");
            assertEquals(p.previstos(), t.path("previstos").asInt());
            assertEquals(1 + p.faltas(), t.path("lancados").asInt());
            assertEquals(p.previstos() - 1 - p.faltas(), t.path("pendentes").asInt());
            assertEquals(1, t.path("parciais").asInt());
            assertEquals(p.faltas(), t.path("faltas").asInt());
            assertEquals(0, t.path("atestados").asInt());
            assertEquals(240, t.path("minutosFisicos").asInt());
            assertFalse(posto.toString().contains(c.pessoaA.getNome()));
            assertFalse(posto.toString().contains(c.pessoaB.getNome()));
            long horasSomadas = 0;
            for (JsonNode faixa : posto.path("faixas")) horasSomadas += faixa.path("totais").path("minutosFisicos").asLong();
            assertEquals(240, horasSomadas);

            for (UsuarioAplicacao gestor : List.of(c.localA, c.estadualA)) {
                JsonNode resposta = dados(executar(gestor, oficial(OFICIAL, p.inicio(), DATA, c),
                        200, "Consolidado " + gestor.getPerfil() + " " + p.tipo()));
                JsonNode totais = resposta.path("totais");
                assertEquals(1, resposta.path("registros").size());
                assertFalse(resposta.path("registros").get(0).has("vinculosDocumento"));
                assertEquals(p.previstos(), totais.path("diasTrabalhaveis").asInt());
                assertEquals(1 + p.faltas(), totais.path("diasLancados").asInt());
                assertEquals(p.previstos() - 1 - p.faltas(), totais.path("semLancamento").asInt());
                assertEquals(1, totais.path("presencasParciais").asInt());
                assertEquals(p.faltas(), totais.path("faltas").asInt());
                assertEquals(240, totais.path("minutosFisicos").asInt());
                String identificador = c.contratoA.getNumeroContrato() + "/" + c.contratoA.getAnoContrato();
                assertEquals(identificador, resposta.path("registros").get(0).path("contrato").asText());
                assertEquals(c.contratoA.getId().longValue(),
                        resposta.path("registros").get(0).path("contratoId").asLong());
                verificarArquivos(gestor, c, p, identificador);
            }
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void lancamentoDiarioContinuaVisivelNoPostoEConsolidadoFechaNaVespera() throws Exception {
        LocalDate hoje = RelogioSistema.hoje(), ontem = hoje.minusDays(1);
        Cenario c = emTransacao(() -> criarCenario(hoje.getDayOfWeek()));
        JsonNode grade = dados(executar(c.operacionalA, get("/api/empregados/filtrados-frequencia")
                .param("dataRef", hoje.toString()).param("lotacaoId", c.lotacaoA.getId().toString())
                .param("turnoId", c.jornadaA.getId().toString()), 200, "Grade pendente do posto fornece o vínculo canônico"));
        assertEquals(c.vinculoA.getId().longValue(), grade.path("content").get(0).path("vinculoContratualId").asLong());

        executar(c.operacionalA, post("/api/frequencias").contentType(APPLICATION_JSON).content(json(Map.of(
                "vinculoContratualId", c.vinculoA.getId(), "empregado", Map.of("id", c.empregadoA.getId()),
                "dataReferencia", hoje.toString(), "status", "PRESENCA",
                "chaveIdempotencia", "frequencia147-" + c.vinculoA.getId()))),
                200, "Operacional registra uma presença da grade em seu próprio posto");
        JsonNode posto = dados(executar(c.operacionalA, posto("DIARIO", hoje, c.lotacaoA.getId(), c.jornadaA.getId()),
                200, "Acompanhamento provisório confirma a presença"));
        assertTrue(posto.path("incluiHoje").asBoolean());
        assertEquals(1, posto.path("totais").path("presencas").asInt());

        for (var gestor : List.of(c.localA, c.estadualA)) {
            JsonNode oficial = dados(executar(gestor, oficial(OFICIAL, ontem, hoje.plusDays(10), c),
                    200, "Consolidado encerra na véspera"));
            assertEquals(ontem.toString(), oficial.path("periodo").path("dataCorte").asText());
            assertEquals(hoje.plusDays(10).toString(), oficial.path("periodo").path("fim").asText());
            assertTrue(oficial.path("periodo").path("periodoParcial").asBoolean());
            assertEquals(0, oficial.path("totais").path("presencas").asInt());
            assertEquals(0, oficial.path("totais").path("faltas").asInt());
            JsonNode pagina = dados(executar(gestor, oficial(OFICIAL + "/paginada", ontem, hoje.plusDays(10), c),
                    200, "Paginação aplica o mesmo corte"));
            assertEquals(ontem.toString(), pagina.path("fim").asText());
            assertFalse(pagina.path("registros").get(0).path("diario").has(hoje.toString()));
            JsonNode vazio = dados(executar(gestor, oficial(OFICIAL + "/paginada", hoje, hoje.plusDays(10), c),
                    200, "Intervalo sem dias concluídos"));
            assertEquals(hoje.toString(), vazio.path("inicio").asText());
            assertEquals(hoje.plusDays(10).toString(), vazio.path("fim").asText());
            assertTrue(vazio.path("periodo").path("semDiasConcluidos").asBoolean());
            assertEquals(0, vazio.path("registros").size());
            var xlsx = executar(gestor, oficial(OFICIAL + "/exportacao", ontem, hoje.plusDays(10), c)
                    .param("formato", "XLSX"), 200, "Planilha também encerra na véspera");
            var linhas = PlanilhaXlsxAssercoes.linhasXlsx(xlsx.getResponse().getContentAsByteArray());
            assertEquals(17, linhas.get(4).size());
            assertEquals(ontem.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM")), linhas.get(4).get(6));
            var pdf = executar(gestor, oficial(OFICIAL + "/exportacao", hoje, hoje.plusDays(10), c)
                    .param("formato", "PDF"), 200, "PDF explicita a ausência de dias concluídos");
            var leitor = new PdfReader(pdf.getResponse().getContentAsByteArray());
            try {
                assertTrue(new PdfTextExtractor(leitor).getTextFromPage(1).contains("Corte efetivo (Brasília): nenhum dia concluído | Parcial, sem base"));
            } finally { leitor.close(); }
        }
    }

    @Test
    void consultaDoPostoNaoConcedeEscopoGerencialNemCombinaLotacaoOuTurnoDeFora() throws Exception {
        Cenario c = criarCenario();
        var outraJornada = new Jornada();
        outraJornada.setDescricao("Segundo turno sintético " + c.gestaoA.getId());
        outraJornada.setGestaoLocal(c.gestaoA);
        em.persist(outraJornada);
        c.lotacaoA.getTurnos().add(outraJornada);
        var outraLotacao = new Lotacao("Segunda lotação sintética " + c.gestaoA.getId());
        outraLotacao.setGestaoLocal(c.gestaoA);
        outraLotacao.getTurnos().add(c.jornadaA);
        em.persist(outraLotacao);
        em.flush();

        executar(c.operacionalA, posto("ANUAL", DATA, c.lotacaoA.getId(), outraJornada.getId()), 403, "Outro turno na mesma lotação");
        executar(c.operacionalA, posto("ANUAL", DATA, outraLotacao.getId(), c.jornadaA.getId()), 403, "Outra lotação na mesma gestão");
        executar(c.operacionalA, posto("ANUAL", DATA, c.lotacaoB.getId(), c.jornadaB.getId()), 403, "Posto de outra gestão");
        executar(c.localA, posto("ANUAL", DATA, c.lotacaoA.getId(), c.jornadaA.getId()), 403, "Gestor Local usa os seus relatórios");
        executar(c.estadualA, posto("ANUAL", DATA, c.lotacaoA.getId(), c.jornadaA.getId()), 403, "Gestor Estadual usa os seus relatórios");
        executar(c.operacionalA, get("/api/painel/analitico"), 403, "Painel gerencial permanece restrito");
        executar(c.operacionalA, oficial(OFICIAL + "/exportacao", DATA, DATA, c), 403, "Exportação nominal permanece restrita");
    }

    private void verificarArquivos(UsuarioAplicacao gestor, Cenario c, Periodo p, String identificador)
            throws Exception {
        var xlsx = executar(gestor, oficial(OFICIAL + "/exportacao", p.inicio(), DATA, c).param("formato", "XLSX"),
                200, "XLSX " + gestor.getPerfil() + " " + p.tipo());
        int dias = (int) p.inicio().datesUntil(DATA.plusDays(1)).count();
        var linhas = PlanilhaXlsxAssercoes.linhasXlsx(xlsx.getResponse().getContentAsByteArray(), dias + 16);
        assertEquals(identificador, linhas.get(5).get(4));
        assertEquals("#" + c.vinculoA.getId(), linhas.get(5).get(5));
        var total = linhas.stream().filter(l -> !l.isEmpty() && l.getFirst().startsWith("TOTAL GERAL"))
                .findFirst().orElseThrow();
        assertEquals(List.of("0", "1", Integer.toString(p.faltas()), "0",
                        Integer.toString(dias - p.previstos()),
                        "0", "04:00", "00:00", "04:00", "4.0"),
                total.subList(total.size() - 10, total.size()));
        var pdf = executar(gestor, oficial(OFICIAL + "/exportacao", p.inicio(), DATA, c).param("formato", "PDF"),
                200, "PDF " + gestor.getPerfil() + " " + p.tipo());
        var leitor = new PdfReader(pdf.getResponse().getContentAsByteArray());
        try {
            var extrator = new PdfTextExtractor(leitor);
            StringBuilder texto = new StringBuilder();
            for (int n = 1; n <= leitor.getNumberOfPages(); n++) texto.append(extrator.getTextFromPage(n));
            var compacto = texto.toString().replaceAll("\\s+", "");
            assertTrue(compacto.contains("P:0|PP:1|F:" + p.faltas() + "|AT:0"), compacto);
            assertTrue(compacto.contains("H.REAL:04:00|H.NOT:00:00|H.PAG:04:00"), compacto);
            assertTrue(compacto.contains("Contrato" + identificador), compacto);
            assertTrue(compacto.contains("Vínculo#" + c.vinculoA.getId()), compacto);
            assertFalse(compacto.contains(c.pessoaB.getNome().replace(" ", "")));
        } finally { leitor.close(); }
    }

    private MockHttpServletRequestBuilder posto(String tipo, LocalDate data, Long lotacao, Long jornada) {
        return get(POSTO).param("granularidade", tipo).param("referencia", data.toString())
                .param("lotacaoId", lotacao.toString()).param("jornadaId", jornada.toString());
    }

    private MockHttpServletRequestBuilder oficial(String rota, LocalDate inicio, LocalDate fim, Cenario c) {
        return get(rota).param("inicio", inicio.toString()).param("fim", fim.toString())
                .param("contratoIds", c.contratoA.getId().toString());
    }

    private record Periodo(String tipo, LocalDate inicio, int previstos, int faixas, int faltas) {}
}
