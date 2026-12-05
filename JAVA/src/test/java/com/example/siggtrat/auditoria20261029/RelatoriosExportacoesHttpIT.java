package com.example.siggtrat.auditoria20261029;

import com.fasterxml.jackson.databind.JsonNode;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/** Fixtures commitadas: os executores reais leem em transações e conexões próprias. */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class RelatoriosExportacoesHttpIT extends AuditoriaHttpSuporte {
    @ParameterizedTest
    @ValueSource(strings = {"frequencia-consolidada", "absenteismo", "terceirizados"})
    void exportacaoSincronaXlsxPossuiConteudoSignificativoEIsolamento(String tipo) throws Exception {
        Cenario c = criarCenarioPersistido();
        // O controle nominal do arquivo exige fonte sintética conhecida no período.
        declararFonteNominalSintetica(c, "EXPORTACAO-SINCRONA-" + tipo);
        registrar(c);
        MvcResult r = executar(c.localA, parametros(get("/api/relatorios/" + tipo + "/exportacao"), tipo, c)
                .param("formato", "XLSX"), 200, "Exportação XLSX síncrona " + tipo);
        verificarXlsx(r, c);
    }

    @ParameterizedTest
    @ValueSource(strings = {"frequencia-consolidada", "absenteismo", "terceirizados"})
    void exportacaoAssincronaConcluiAutorizaProprietarioEEntregaArquivo(String tipo) throws Exception {
        Cenario c = criarCenarioPersistido();
        // O controle nominal do arquivo exige fonte sintética conhecida no período.
        declararFonteNominalSintetica(c, "EXPORTACAO-ASSINCRONA-" + tipo);
        registrar(c);
        JsonNode solicitada = dados(executar(c.localA,
                parametros(post("/api/relatorios/" + tipo + "/exportacao/solicitacao"), tipo, c)
                        .param("formato", "XLSX").param("totalEstimado", "1"),
                202, "Solicitação assíncrona aceita " + tipo));
        String id = solicitada.path("id").asText();
        assertDoesNotThrow(() -> UUID.fromString(id));
        assertEquals("XLSX", solicitada.path("formato").asText());
        assertFalse(solicitada.path("nomeArquivo").asText().isBlank());
        executar(c.localB, get("/api/relatorios/exportacoes/{id}", id), 403,
                "Outro usuário não lê progresso de exportação");
        executar(c.localB, get("/api/relatorios/exportacoes/{id}/arquivo", id), 403,
                "Outro usuário não baixa relatório");
        JsonNode pronta = aguardar(c, id);
        assertEquals("CONCLUIDO", pronta.path("status").asText());
        assertTrue(pronta.path("podeBaixar").asBoolean());
        assertTrue(pronta.path("tamanhoBytes").asLong() > 0);
        MvcResult arquivo = executar(c.localA, get("/api/relatorios/exportacoes/{id}/arquivo", id),
                200, "Download de exportação pronta " + tipo);
        verificarXlsx(arquivo, c);
        assertEquals(pronta.path("tamanhoBytes").asLong(), arquivo.getResponse().getContentAsByteArray().length);
        JsonNode baixada = dados(executar(c.localA, get("/api/relatorios/exportacoes/{id}", id), 200,
                "Download confirma consumo do arquivo temporário"));
        assertEquals("BAIXADO", baixada.path("status").asText());
        assertFalse(baixada.path("podeBaixar").asBoolean());
        executar(c.localA, get("/api/relatorios/exportacoes/{id}/arquivo", id), 409,
                "Arquivo já consumido exige uma nova exportação");
    }

    @Test
    void gestorLocalBaixaPdfNominalEPresidenciaConsultaSomenteAgregados() throws Exception {
        Cenario c = criarCenarioPersistido();
        declararFonteNominalSintetica(c, "EXPORTACAO-PDF-NOMINAL");
        registrar(c);
        String rota = "/api/relatorios/frequencia-consolidada/exportacao";
        executar(c.presidente, parametros(get(rota), "frequencia-consolidada", c).param("formato", "PDF"),
                403, "Presidência não tem acesso ao PDF nominal de frequência");
        var executivo = dados(executar(c.presidente, get("/api/painel-executivo")
                .param("competencia", "2026-06").param("dataCorte", DATA.toString()), 200,
                "Presidência consulta agregados da mesma competência"));
        assertFalse(executivo.path("total").isMissingNode());
        assertFalse(executivo.toString().contains(c.pessoaA.getNome()));

        MvcResult r = executar(c.localA, parametros(get(rota), "frequencia-consolidada", c)
                .param("formato", "PDF"), 200, "Gestor Local baixa o PDF nominal da sua gestão");
        assertEquals("application/pdf", r.getResponse().getContentType());
        PdfReader leitor = new PdfReader(r.getResponse().getContentAsByteArray());
        try {
            assertTrue(leitor.getNumberOfPages() >= 1);
            assertTrue(new PdfTextExtractor(leitor).getTextFromPage(1).contains(c.pessoaA.getNome()));
        }
        finally { leitor.close(); }
        assertTrue(r.getResponse().getHeader("Content-Disposition").contains(".pdf"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"XLSX", "PDF"})
    void frequenciaPreservaPeriodoSolicitadoECorteFixadoNaEmissaoDiretaEEmFila(String formato) throws Exception {
        Cenario c = criarCenarioPersistido();
        declararFonteNominalSintetica(c, "EXPORTACAO-PERIODO-SOLICITADO");
        registrar(c);
        String rota = "/api/relatorios/frequencia-consolidada/exportacao";
        Map<String, String> filtros = Map.of("inicio", DATA.minusDays(1).toString(),
                "fim", DATA.plusDays(4).toString(), "dataCorte", DATA.toString(),
                "contratoIds", c.contratoA.getId().toString(), "formato", formato,
                "lotacaoId", c.lotacaoA.getId().toString(), "jornadaId", c.jornadaA.getId().toString());
        var direto = get(rota);
        var fila = post(rota + "/solicitacao");
        filtros.forEach((chave, valor) -> {
            direto.param(chave, valor);
            fila.param(chave, valor);
        });
        var arquivoDireto = executar(c.localA, direto, 200, "Download direto com corte fixado");
        String id = dados(executar(c.localA, fila, 202, "Fila com corte fixado")).path("id").asText();
        aguardar(c, id);
        var arquivoEmFila = executar(c.localA, get("/api/relatorios/exportacoes/{id}/arquivo", id),
                200, "Download da fila com corte fixado");
        String periodo = "Período solicitado: 09/06/2026 a 14/06/2026 | Corte efetivo (Brasília): 10/06/2026 | Parcial";
        for (var arquivo : List.of(arquivoDireto, arquivoEmFila)) {
            byte[] conteudo = arquivo.getResponse().getContentAsByteArray();
            if ("XLSX".equals(formato)) {
                var linhas = PlanilhaXlsxAssercoes.linhasXlsx(conteudo);
                assertTrue(linhas.getFirst().getFirst().contains(periodo));
                assertEquals(List.of("09/06", "10/06", "P"), linhas.get(4).subList(6, 9));
                assertEquals(List.of("SL", "F"), linhas.get(5).subList(6, 8));
                assertTrue(linhas.get(1).getFirst().contains(c.lotacaoA.getNome()));
                assertTrue(linhas.get(1).getFirst().contains(c.jornadaA.getDescricao()));
            } else {
                String primeiraPagina = primeiraPaginaPdf(conteudo);
                assertTrue(primeiraPagina.contains(periodo), primeiraPagina);
                assertTrue(primeiraPagina.replaceAll("\\s+", "").contains("09/0610/06"), primeiraPagina);
                assertFalse(primeiraPagina.contains("11/06"), primeiraPagina);
            }
        }
    }

    @Test
    void taxaSemBaseEZeroComBaseSaoValoresDistintosNoResumoENosArquivos() throws Exception {
        Cenario c = criarCenarioPersistido();
        declararFonteNominalSintetica(c, "ABSENTEISMO-TAXA-SEM-BASE");
        emTransacao(() -> {
            var presenca = frequencia(c, false, LocalDate.of(2026, 2, 2), "PRESENCA");
            presenca.setEntrada1("08:00"); presenca.setSaida1("12:00");
            presenca.setEntrada2("13:00"); presenca.setSaida2("17:00");
            return null;
        });
        final String base = "/api/relatorios/absenteismo";
        for (int diasPrevistos : List.of(0, 1)) {
            String corte = LocalDate.of(2026, 2, 1).plusDays(diasPrevistos).toString();
            var resumo = dados(executar(c.localA, parametrosAbsenteismo(get(base + "/resumo"), c, corte),
                    200, "Resumo com corte " + corte));
            assertEquals(diasPrevistos, resumo.path("diasTrabalhaveis").asInt());
            assertEquals(0, resumo.path("faltas").asInt());
            assertTrue(resumo.has("taxaGeral"));
            if (diasPrevistos == 0) assertTrue(resumo.path("taxaGeral").isNull());
            else {
                assertEquals(1, resumo.path("diasComLancamento").asInt());
                assertTrue(resumo.path("taxaGeral").isNumber());
                assertEquals(0.0, resumo.path("taxaGeral").asDouble());
            }
            var lista = dados(executar(c.localA, parametrosAbsenteismo(get(base), c, corte),
                    200, "Taxa individual na lista"));
            var paginaIndividual = dados(executar(c.localA, parametrosAbsenteismo(get(base + "/paginado"), c, corte),
                    200, "Taxa individual paginada"));
            var previa = dados(executar(c.localA, post("/api/relatorios/administrativos/previa")
                    .contentType(APPLICATION_JSON).content(json(Map.of("tipo", "ABSENTEISMO", "formato", "VISUALIZACAO",
                            "inicio", "2026-02-01", "fim", corte, "contratoIds", List.of(c.contratoA.getId())))),
                    200, "Taxa individual na prévia administrativa"));
            assertEquals(1, lista.size());
            assertEquals(1, paginaIndividual.path("registros").size());
            assertEquals(1, previa.path("conteudo").size());
            assertEquals(diasPrevistos, resumo.path("maioresTaxas").size());
            for (var item : List.of(lista.get(0), paginaIndividual.path("registros").get(0),
                    previa.path("conteudo").get(0))) {
                assertEquals(diasPrevistos, item.path("diasTrabalhaveis").asInt());
                assertTrue(item.has("taxaIndividual"));
                if (diasPrevistos == 0) assertTrue(item.path("taxaIndividual").isNull(), item.toString());
                else {
                    assertTrue(item.path("taxaIndividual").isNumber());
                    assertEquals(0.0, item.path("taxaIndividual").asDouble());
                }
            }
            var planilha = executar(c.localA, parametrosAbsenteismo(get(base + "/exportacao"), c, corte)
                    .param("formato", "XLSX"), 200, "Planilha com corte " + corte);
            var linhas = PlanilhaXlsxAssercoes.linhasXlsx(planilha.getResponse().getContentAsByteArray());
            var total = linhas.stream().filter(l -> !l.isEmpty() && l.getFirst().startsWith("TOTAL GERAL"))
                    .findFirst().orElseThrow();
            assertEquals(diasPrevistos == 0 ? "Sem base" : "0.0", total.get(9));
            assertEquals(diasPrevistos == 0 ? "Sem base" : "0.0", linhas.get(6).get(9));
            if (diasPrevistos == 0) assertEquals("Sem base", linhas.get(6).get(11));
            var pdf = executar(c.localA, parametrosAbsenteismo(get(base + "/exportacao"), c, corte)
                    .param("formato", "PDF"), 200, "PDF com corte " + corte);
            String pagina = primeiraPaginaPdf(pdf.getResponse().getContentAsByteArray());
            assertTrue(pagina.contains(diasPrevistos == 0 ? "Sem base" : "0,00%"), pagina);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"XLSX", "PDF"})
    void contratosHomonimosSaoIdentificadosNosArquivosVaziosDiretosEEmFila(String formato) throws Exception {
        Cenario c = criarCenarioPersistido();
        String descricao = c.contratoA.getDescricao();
        var segundo = emTransacao(() -> {
            var novo = contrato(c.gestaoA, c.tipoA, "SEG-" + c.contratoA.getId());
            novo.setDescricao(descricao);
            return novo;
        });
        String rota = "/api/relatorios/frequencia-consolidada";
        String inicio = com.example.siggtrat.utilitario.RelogioSistema.hoje().toString();
        String fim = LocalDate.parse(inicio).plusDays(2).toString();
        var opcoes = dados(executar(c.localA, get("/api/relatorios/filtros"), 200, "Contratos oferecidos no seletor"));
        for (var par : List.of(List.of(c.contratoA, segundo), List.of(segundo, c.contratoA))) {
            var escolhido = par.get(0);
            var outro = par.get(1);
            JsonNode opcao = java.util.stream.StreamSupport.stream(opcoes.path("contratos").spliterator(), false)
                    .filter(valor -> valor.path("id").asLong() == escolhido.getId()).findFirst().orElseThrow();
            assertEquals(descricao, opcao.path("descricao").asText());
            assertEquals(escolhido.getNumeroContrato(), opcao.path("numeroContrato").asText());
            String selecionado = escolhido.getId().toString();
            var quadro = dados(executar(c.localA, get(rota + "/paginada").param("inicio", inicio).param("fim", fim)
                    .param("contratoIds", selecionado), 200, "Grade com o mesmo filtro e período sem base"));
            assertTrue(quadro.path("periodo").path("semDiasConcluidos").asBoolean());
            assertEquals(0, quadro.path("registros").size());
            var direta = executar(c.localA, get(rota + "/exportacao").param("inicio", inicio).param("fim", fim)
                    .param("contratoIds", selecionado).param("formato", formato), 200, "Emissão direta sem linhas");
            var fila = dados(executar(c.localA, post(rota + "/exportacao/solicitacao")
                    .param("inicio", inicio).param("fim", fim).param("contratoIds", selecionado)
                    .param("formato", formato), 202, "Emissão em fila sem linhas"));
            String id = fila.path("id").asText();
            aguardar(c, id);
            var baixada = executar(c.localA, get("/api/relatorios/exportacoes/{id}/arquivo", id), 200,
                    "Download em fila sem linhas");
            for (var arquivo : List.of(direta, baixada)) {
                byte[] bytes = arquivo.getResponse().getContentAsByteArray();
                String texto = "PDF".equals(formato) ? primeiraPaginaPdf(bytes)
                        : PlanilhaXlsxAssercoes.linhasXlsx(bytes).get(1).getFirst();
                assertTrue(texto.contains("Contratos: " + escolhido.getNumeroContrato()), texto);
                assertFalse(texto.contains(outro.getNumeroContrato()), texto);
            }
        }
        executar(c.localA, get(rota + "/exportacao").param("inicio", inicio).param("fim", fim)
                .param("contratoIds", c.contratoB.getId().toString()).param("formato", formato), 404,
                "Seleção fora do escopo não produz documento");
    }

    private MockHttpServletRequestBuilder parametrosAbsenteismo(
            MockHttpServletRequestBuilder r, Cenario c, String corte) {
        return r.param("mes", "2").param("ano", "2026")
                .param("dataCorte", corte).param("contratoId", c.contratoA.getId().toString());
    }

    private String primeiraPaginaPdf(byte[] conteudo) throws Exception {
        var leitor = new PdfReader(conteudo);
        try {
            return new PdfTextExtractor(leitor).getTextFromPage(1);
        } finally {
            leitor.close();
        }
    }

    @Test
    void exportacoesRejeitamFormatosCompetenciasPerfilEIdentificadoresInvalidos() throws Exception {
        Cenario c = criarCenarioPersistido();
        for (String tipo : new String[]{"frequencia-consolidada", "absenteismo", "terceirizados"}) {
            executar(c.localA, parametros(get("/api/relatorios/" + tipo + "/exportacao"), tipo, c)
                    .param("formato", "CSV"), 400, "Formato não previsto para exportação síncrona " + tipo);
            executar(c.localA, parametros(post("/api/relatorios/" + tipo + "/exportacao/solicitacao"), tipo, c)
                    .param("formato", "CSV"), 400, "Formato não previsto para fila " + tipo);
            executar(c.operacionalA, parametros(get("/api/relatorios/" + tipo + "/exportacao"), tipo, c),
                    403, "Operacional não exporta relatórios gerenciais " + tipo);
            executar(c.operacionalA, parametros(post("/api/relatorios/" + tipo + "/exportacao/solicitacao"), tipo, c),
                    403, "Operacional não cria tarefa de exportação " + tipo);
        }
        executar(c.localA, get("/api/relatorios/absenteismo/exportacao").param("mes", "13").param("ano", "2026"),
                400, "Competência inválida antes de iniciar streaming");
        executar(c.localA, post("/api/relatorios/absenteismo/exportacao/solicitacao").param("mes", "13").param("ano", "2026"),
                400, "Competência inválida não entra na fila");
        executar(c.localA, get("/api/relatorios/exportacoes/{id}", UUID.randomUUID()), 404, "Tarefa inexistente");
        executar(c.localA, get("/api/relatorios/exportacoes/{id}/arquivo", UUID.randomUUID()), 404, "Arquivo inexistente");
        executar(c.localA, get("/api/relatorios/exportacoes/invalido"), 400, "Identificador deve ser UUID");
    }

    private AbstractMockHttpServletRequestBuilder<?> parametros(AbstractMockHttpServletRequestBuilder<?> r, String tipo, Cenario c) {
        if (tipo.equals("frequencia-consolidada")) return r.param("inicio", DATA.toString())
                .param("fim", DATA.toString()).param("contratoIds", c.contratoA.getId().toString());
        if (tipo.equals("absenteismo")) r.param("mes", "6").param("ano", "2026");
        return r.param("contratoId", c.contratoA.getId().toString());
    }
    private JsonNode aguardar(Cenario c, String id) throws Exception {
        long limite = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(25);
        JsonNode estado;
        do {
            estado = dados(executar(c.localA, get("/api/relatorios/exportacoes/{id}", id), 200,
                    "Consulta do progresso pelo solicitante"));
            assertFalse(estado.path("falhou").asBoolean(), estado.toString());
            if (estado.path("podeBaixar").asBoolean()) return estado;
            Thread.sleep(100);
        } while (System.nanoTime() < limite);
        return fail("Exportação não concluiu dentro de 25s: " + estado);
    }
    private void verificarXlsx(MvcResult r, Cenario c) throws Exception {
        assertEquals("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", r.getResponse().getContentType());
        assertTrue(r.getResponse().getHeader("Content-Disposition").contains(".xlsx"));
        assertEquals("no-store", r.getResponse().getHeader("Cache-Control"));
        byte[] bytes = r.getResponse().getContentAsByteArray();
        StringBuilder xml = new StringBuilder(); boolean workbook = false;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            for (ZipEntry e; (e = zip.getNextEntry()) != null;) {
                if (e.getName().equals("xl/workbook.xml")) workbook = true;
                if (e.getName().endsWith(".xml")) xml.append(new String(zip.readAllBytes(), StandardCharsets.UTF_8));
            }
        }
        assertTrue(workbook, "O arquivo precisa ter estrutura XLSX válida.");
        assertTrue(xml.toString().contains(c.pessoaA.getNome()), "A planilha contém a pessoa do escopo selecionado.");
        assertFalse(xml.toString().contains(c.pessoaB.getNome()), "A planilha não pode vazar pessoa da outra gestão.");
    }
    private void registrar(Cenario c) throws Exception {
        executar(c.localA, post("/api/frequencias").contentType(APPLICATION_JSON).content(json(Map.of(
                "vinculoContratualId", c.vinculoA.getId(), "dataReferencia", DATA.toString(), "status", "FALTA",
                "justificativaRetificacao", "Ausência documentada para relatório exportado",
                "chaveIdempotencia", "exportar-" + UUID.randomUUID()))), 200, "Fonte persistida antes do processamento assíncrono");
    }
}
