package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.entidade.Contrato;
import com.example.siggtrat.entidade.Lotacao;
import com.example.siggtrat.entidade.UsuarioAplicacao;
import com.fasterxml.jackson.databind.JsonNode;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.StreamSupport;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@Transactional(propagation = Propagation.NOT_SUPPORTED)
class IdentificacaoContratoRelatoriosHttpIT extends AuditoriaHttpSuporte {
    private static final String RELATORIOS = "/api/relatorios";
    private static final String EMISSOES = RELATORIOS + "/administrativos/emissoes";
    private static final LocalDate PRIMEIRO_DIA = DATA.withDayOfMonth(1);
    private static final int DIAS_PREVISTOS_ATE_QUARTA_10 = 8;

    @Test
    void exerciciosDaMesmaDescricaoEDoMesmoNumeroSobrevivemAsTresViasERespeitamOsIds() throws Exception {
        var c = criarCenarioPersistido();
        var outroExercicio = emTransacao(() -> {
            var segundo = new Cenario();
            segundo.gestaoA = c.gestaoA;
            segundo.localA = c.localA;
            segundo.contratoA = contrato(c.gestaoA, c.tipoA, c.contratoA.getNumeroContrato(), 2027,
                    c.contratoA.getDescricao());
            segundo.composicaoA = composicao(segundo.contratoA, c.lotacaoA, c.jornadaA, c.cargoA, 5);
            segundo.pessoaA = pessoa("Outro Exercício " + segundo.contratoA.getId(),
                    cpf(154_000_000 + segundo.contratoA.getId().intValue()));
            segundo.vinculoA = vinculo(segundo.pessoaA, segundo.contratoA);
            segundo.alocacaoA = alocacao(segundo.vinculoA, segundo.composicaoA);
            segundo.empregadoA = projecao.projetar(segundo.vinculoA, segundo.alocacaoA);
            return segundo;
        });
        Lotacao vazia = criarLotacaoVazia(c);
        declararFonteNominalSintetica(c, "EXERCICIO-2026");
        declararFonteNominalSintetica(outroExercicio, "EXERCICIO-2027");
        emTransacao(() -> {
            var presenca = frequencia(c, false, DATA, "PRESENCA");
            presenca.setEntrada1("08:00");
            presenca.setSaida1("12:00");
            presenca.setEntrada2("13:00");
            presenca.setSaida2("17:00");
            frequencia(outroExercicio, false, DATA, "FALTA");
            return null;
        });

        for (var gestor : List.of(c.localA, c.estadualA)) {
            var opcoes = dados(executar(gestor, get(RELATORIOS + "/filtros"), 200, "Opções autorizadas"))
                    .path("contratos");
            for (Contrato contrato : List.of(c.contratoA, outroExercicio.contratoA)) {
                var opcao = StreamSupport.stream(opcoes.spliterator(), false)
                        .filter(item -> item.path("id").asLong() == contrato.getId()).findFirst().orElseThrow();
                assertEquals(contrato.getNumeroContrato(), opcao.path("numeroContrato").asText());
                assertEquals(contrato.getAnoContrato().intValue(), opcao.path("anoContrato").asInt());
                assertEquals(c.contratoA.getDescricao(), opcao.path("descricao").asText());
            }
            assertTrue(StreamSupport.stream(opcoes.spliterator(), false)
                    .noneMatch(item -> item.path("id").asLong() == c.contratoB.getId()));
        }

        var primeiro = new Controle(c.contratoA, c.pessoaA.getNome(), 1, 0, 480);
        var segundo = new Controle(outroExercicio.contratoA, outroExercicio.pessoaA.getNome(), 0, 1, 0);
        for (var controle : List.of(primeiro, segundo)) {
            var outro = controle == primeiro ? segundo : primeiro;
            for (boolean semLinhas : List.of(false, true)) {
                long lotacao = semLinhas ? vazia.getId() : c.lotacaoA.getId();
                for (boolean absenteismo : List.of(false, true)) {
                    String rota = RELATORIOS + (absenteismo ? "/absenteismo" : "/frequencia-consolidada");
                    conferirConsulta(c.estadualA, rota, controle, outro, lotacao, absenteismo, semLinhas);
                    for (String formato : List.of("PDF", "XLSX")) {
                        var direto = executar(c.estadualA, filtros(get(rota + "/exportacao"), controle, lotacao, absenteismo)
                                .param("formato", formato), 200, "Arquivo direto " + controle.rotulo());
                        var job = dados(executar(c.estadualA,
                                filtros(post(rota + "/exportacao/solicitacao"), controle, lotacao, absenteismo)
                                        .param("formato", formato),
                                202, "Solicitação em fila " + controle.rotulo()));
                        var fila = baixarFila(c.estadualA, job.path("id").asText());
                        String carga = json(Map.of("tipo", absenteismo ? "ABSENTEISMO" : "FREQUENCIA_CONSOLIDADA",
                                "formato", formato, "inicio", PRIMEIRO_DIA, "fim", DATA,
                                "contratoIds", List.of(controle.contrato().getId()), "lotacaoId", lotacao,
                                "chaveIdempotencia", UUID.randomUUID().toString()));
                        var emitida = dados(executar(c.localA, post(EMISSOES)
                                .contentType(APPLICATION_JSON).content(carga), 201, "Emissão formal " + controle.rotulo()));
                        long id = emitida.path("metadados").path("id").asLong();
                        assertEquals(DATA.toString(), emitida.path("metadados").path("periodo").path("dataCorte").asText());
                        assertEquals(emitida, dados(executar(c.localA, get(EMISSOES + "/{id}", id), 200, "Releitura formal")));
                        var formal = executar(c.localA, get(EMISSOES + "/{id}/arquivo", id), 200, "Arquivo formal");
                        for (MvcResult arquivo : List.of(direto, fila, formal)) {
                            conferirArquivo(arquivo, formato, controle, outro, absenteismo, semLinhas);
                        }
                    }
                }
            }
        }

        conferirLinhasDosDoisExercicios(c, primeiro, segundo);

        executar(c.presidente, get(RELATORIOS + "/filtros"), 403, "Presidência usa a visão agregada");
        var agregado = dados(executar(c.presidente, get("/api/painel-executivo")
                .param("competencia", "2026-06").param("dataCorte", DATA.toString()), 200, "Agregado da mesma competência"));
        assertTrue(agregado.path("total").path("diasPrevistos").asInt() > 0);
        assertFalse(agregado.toString().contains(c.contratoA.getNumeroContrato()));
        executar(c.localB, filtros(get(RELATORIOS + "/absenteismo/exportacao"), segundo, vazia.getId(), true),
                404, "O contrato do exercício 2027 pertence a outra gestão");
    }

    @Test
    void absenteismoComNumerosDistintosRegistraIdentificadoresCompletosMesmoSemLinhas() throws Exception {
        var c = criarCenarioPersistido();
        var longos = emTransacao(() -> contrato(c.gestaoA, c.tipoA,
                "CONTRATO-IDENTIFICADOR-EXTENSO-SINTETICO-" + c.contratoA.getId(), 2025,
                c.contratoA.getDescricao()));
        var a = new Controle(c.contratoA, c.pessoaA.getNome(), 0, 0, 0);
        var b = new Controle(longos, "Sem vínculo", 0, 0, 0);
        var vazia = criarLotacaoVazia(c);
        for (var controle : List.of(a, b)) {
            var outro = controle == a ? b : a;
            for (String formato : List.of("PDF", "XLSX")) {
                String rota = RELATORIOS + "/absenteismo/exportacao";
                var direto = executar(c.localA, filtros(get(rota), controle, vazia.getId(), true)
                        .param("formato", formato), 200, "Absenteísmo direto sem linhas");
                var job = dados(executar(c.localA, filtros(post(rota + "/solicitacao"), controle, vazia.getId(), true)
                        .param("formato", formato), 202, "Absenteísmo em fila sem linhas"));
                var fila = baixarFila(c.localA, job.path("id").asText());
                for (var arquivo : List.of(direto, fila)) conferirArquivo(arquivo, formato, controle, outro, true, true);
            }
        }
    }

    private void conferirLinhasDosDoisExercicios(Cenario c, Controle primeiro, Controle segundo) throws Exception {
        for (boolean abs : List.of(false, true)) {
            String rota = RELATORIOS + (abs ? "/absenteismo" : "/frequencia-consolidada") + "/exportacao";
            for (String formato : List.of("XLSX", "PDF")) {
                var direto = executar(c.localA, recorteDosDoisExercicios(get(rota), abs, primeiro, segundo)
                        .param("formato", formato), 200, "Exportação com os dois exercícios");
                var job = dados(executar(c.localA, recorteDosDoisExercicios(post(rota + "/solicitacao"), abs, primeiro, segundo)
                        .param("formato", formato), 202, "Fila com os dois exercícios"));
                var fila = baixarFila(c.localA, job.path("id").asText());
                String carga = json(Map.of("tipo", abs ? "ABSENTEISMO" : "FREQUENCIA_CONSOLIDADA",
                        "formato", formato, "inicio", PRIMEIRO_DIA, "fim", DATA,
                        "contratoIds", List.of(primeiro.contrato().getId(), segundo.contrato().getId()),
                        "chaveIdempotencia", UUID.randomUUID().toString()));
                var emitida = dados(executar(c.localA, post(EMISSOES).contentType(APPLICATION_JSON).content(carga),
                        201, "Emissão formal com os dois exercícios"));
                var formal = executar(c.localA, get(EMISSOES + "/{id}/arquivo",
                        emitida.path("metadados").path("id").asLong()), 200, "Arquivo formal dos dois exercícios");

                for (var arquivo : List.of(direto, fila, formal)) {
                    var bytes = arquivo.getResponse().getContentAsByteArray();
                    if ("XLSX".equals(formato)) {
                        var linhas = PlanilhaXlsxAssercoes.linhasXlsx(bytes);
                        int coluna = abs ? 12 : 4;
                        for (var pessoa : List.of(primeiro, segundo)) {
                            var linha = linhas.stream().filter(l -> l.getFirst().equals(pessoa.pessoa())).findFirst().orElseThrow();
                            assertEquals(pessoa.rotulo(), linha.get(coluna));
                        }
                    } else {
                        var leitor = new PdfReader(bytes);
                        try {
                            String texto = new PdfTextExtractor(leitor).getTextFromPage(1).replaceAll("\\s+", " ");
                            for (var pessoa : List.of(primeiro, segundo)) {
                                String outroNome = pessoa == primeiro ? segundo.pessoa() : primeiro.pessoa();
                                int comeco = texto.indexOf(pessoa.pessoa());
                                assertTrue(comeco >= 0, texto);
                                int fim = texto.indexOf(outroNome, comeco + pessoa.pessoa().length());
                                String trecho = fim < 0 ? texto.substring(comeco) : texto.substring(comeco, fim);
                                assertTrue(trecho.contains("Contrato " + pessoa.rotulo()), trecho);
                            }
                        } finally { leitor.close(); }
                    }
                }
            }
        }
    }

    private MockHttpServletRequestBuilder recorteDosDoisExercicios(MockHttpServletRequestBuilder req, boolean abs,
            Controle primeiro, Controle segundo) {
        req.param("dataCorte", DATA.toString());
        // Absenteísmo corrente usa todos os autorizados para reunir mais de um contrato.
        if (abs) return req.param("mes", "6").param("ano", "2026");
        return req.param("inicio", PRIMEIRO_DIA.toString()).param("fim", DATA.toString())
                .param("contratoIds", primeiro.contrato().getId().toString(), segundo.contrato().getId().toString());
    }

    private Lotacao criarLotacaoVazia(Cenario c) {
        return emTransacao(() -> {
            var lotacao = new Lotacao("Posto vazio " + c.gestaoA.getId());
            lotacao.setGestaoLocal(c.gestaoA);
            lotacao.setMunicipio(c.lotacaoA.getMunicipio());
            lotacao.getTurnos().add(c.jornadaA);
            em.persist(lotacao);
            return lotacao;
        });
    }

    private void conferirConsulta(UsuarioAplicacao gestor, String rota, Controle controle, Controle outro,
            long lotacao, boolean absenteismo, boolean semLinhas) throws Exception {
        var dados = dados(executar(gestor, filtros(get(rota + (absenteismo ? "/paginado" : "/paginada")),
                controle, lotacao, absenteismo), 200, "Grade autorizada " + controle.rotulo()));
        var linhas = dados.path("registros");
        assertEquals(semLinhas ? 0 : 1, linhas.size());
        if (semLinhas) return;
        assertEquals(controle.pessoa(), linhas.get(0).path("nome").asText());
        assertFalse(dados.toString().contains(outro.pessoa()));
        if (absenteismo) {
            assertEquals(DIAS_PREVISTOS_ATE_QUARTA_10, linhas.get(0).path("diasTrabalhaveis").asInt());
            assertEquals(controle.taxa(), linhas.get(0).path("taxaIndividual").asDouble());
        } else {
            assertEquals(controle.contrato().getId().longValue(), linhas.get(0).path("contratoId").asLong());
            var totais = linhas.get(0).path("totais");
            assertEquals(controle.presencas(), totais.path("presencas").asInt());
            assertEquals(controle.faltas(), totais.path("faltas").asInt());
            assertEquals(controle.minutos(), totais.path("minutosFisicos").asInt());
        }
    }

    private MockHttpServletRequestBuilder filtros(MockHttpServletRequestBuilder req, Controle controle,
            long lotacao, boolean absenteismo) {
        req.param("lotacaoId", Long.toString(lotacao)).param("dataCorte", DATA.toString());
        String id = controle.contrato().getId().toString();
        return absenteismo
                ? req.param("mes", "6").param("ano", "2026").param("contratoId", id)
                : req.param("inicio", PRIMEIRO_DIA.toString()).param("fim", DATA.toString()).param("contratoIds", id);
    }

    private MvcResult baixarFila(UsuarioAplicacao gestor, String id) throws Exception {
        String rota = RELATORIOS + "/exportacoes/{id}";
        for (int tentativa = 0; tentativa < 70; tentativa++) {
            var job = dados(executar(gestor, get(rota, id), 200, "Estado da exportação"));
            if (job.path("podeBaixar").asBoolean()) {
                return executar(gestor, get(rota + "/arquivo", id), 200, "Download da exportação");
            }
            assertFalse(job.path("falhou").asBoolean(), job.toString());
            Thread.sleep(80);
        }
        throw new AssertionError("Exportação não ficou pronta no tempo esperado");
    }

    private void conferirArquivo(MvcResult resposta, String formato, Controle controle, Controle outro,
            boolean absenteismo, boolean semLinhas) throws Exception {
        byte[] bytes = resposta.getResponse().getContentAsByteArray();
        String texto;
        if ("PDF".equals(formato)) {
            var leitor = new PdfReader(bytes);
            try {
                var extrator = new PdfTextExtractor(leitor);
                StringBuilder todas = new StringBuilder();
                for (int pagina = 1; pagina <= leitor.getNumberOfPages(); pagina++) todas.append(extrator.getTextFromPage(pagina));
                texto = todas.toString().replaceAll("\\s+", " ");
                if (absenteismo) {
                    assertTrue(texto.contains(semLinhas ? "Sem base" : controle.taxa() == 0.0 ? "0,00%" : "12,50%"), texto);
                    assertTrue(texto.contains("Alocações: " + (semLinhas ? 0 : 1)), texto);
                } else {
                    String semEspaco = texto.replace(" ", "");
                    assertTrue(semEspaco.contains("P:" + (semLinhas ? 0 : controle.presencas())
                            + "|PP:0|F:" + (semLinhas ? 0 : controle.faltas())), texto);
                    assertTrue(texto.contains("H.REAL: " + (semLinhas ? "00:00" : controle.horas())), texto);
                }
            } finally { leitor.close(); }
        } else {
            var linhas = PlanilhaXlsxAssercoes.linhasXlsx(bytes);
            texto = linhas.toString();
            var total = linhas.stream().filter(l -> !l.isEmpty() && l.getFirst().startsWith("TOTAL GERAL"))
                    .findFirst().orElseThrow();
            if (absenteismo) {
                assertEquals(semLinhas ? "0" : Integer.toString(DIAS_PREVISTOS_ATE_QUARTA_10), total.get(4));
                assertEquals(semLinhas ? "Sem base" : Double.toString(controle.taxa()), total.get(9));
            } else {
                int primeira = total.size() - 10;
                assertEquals(Integer.toString(semLinhas ? 0 : controle.presencas()), total.get(primeira));
                assertEquals(Integer.toString(semLinhas ? 0 : controle.faltas()), total.get(primeira + 2));
                assertEquals(semLinhas ? "00:00" : controle.horas(), total.get(primeira + 6));
            }
        }
        assertTrue(texto.contains("Contratos: " + controle.rotulo()), texto);
        assertFalse(texto.contains("1 contrato selecionado"), texto);
        assertFalse(texto.contains(outro.rotulo()), texto);
        assertEquals(!semLinhas, texto.contains(controle.pessoa()), texto);
        assertFalse(texto.contains(outro.pessoa()), texto);
    }

    private record Controle(Contrato contrato, String pessoa, int presencas, int faltas, int minutos) {
        String rotulo() { return contrato.getNumeroContrato() + "/" + contrato.getAnoContrato(); }
        String horas() { return minutos == 0 ? "00:00" : "08:00"; }
        double taxa() { return faltas * 100.0 / DIAS_PREVISTOS_ATE_QUARTA_10; }
    }
}
