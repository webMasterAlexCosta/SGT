package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.dominio.relatorio.EstadoEmissaoRelatorio;
import com.example.siggtrat.dominio.relatorio.FormatoEmissaoRelatorio;
import com.example.siggtrat.dominio.relatorio.NaturezaEmissaoRelatorio;
import com.example.siggtrat.dominio.relatorio.TipoRelatorioAdministrativo;
import com.example.siggtrat.dto.RelatorioAbsenteismoDTO;
import com.example.siggtrat.entidade.EmissaoRelatorioAdministrativo;
import com.example.siggtrat.entidade.Lotacao;
import com.example.siggtrat.entidade.UsuarioAplicacao;
import com.example.siggtrat.utilitario.RelogioSistema;
import com.fasterxml.jackson.databind.JsonNode;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.StreamSupport;
import java.util.zip.GZIPOutputStream;
import java.util.zip.ZipInputStream;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@Transactional(propagation = Propagation.NOT_SUPPORTED)
class IdentidadeTemporalDocumentosHttpIT extends ContratosHttpBase {
    private static final String RELATORIOS = "/api/relatorios";
    private static final String EMISSOES = RELATORIOS + "/administrativos/emissoes";
    private static final LocalDate PRIMEIRO = DATA.withDayOfMonth(1);
    private static final LocalDate EFICACIA = DATA.plusDays(1);

    @Test
    void correcaoPosteriorNaoRenomeiaFatosEAsFaixasAparecemNasTresVias() throws Exception {
        Cenario c = criarCenarioPersistido();
        declararFonteNominalSintetica(c, "IDENTIDADE-TEMPORAL-1411");
        emTransacao(() -> {
            var presenca = frequencia(c, false, DATA, "PRESENCA");
            presenca.setEntrada1("08:00");
            presenca.setSaida1("12:00");
            presenca.setEntrada2("13:00");
            presenca.setSaida2("17:00");
            frequencia(c, false, EFICACIA, "FALTA");
            return null;
        });
        var vazio = lotacaoSemPessoas(c);
        String atual = c.contratoA.getNumeroContrato() + "/" + c.contratoA.getAnoContrato();
        String numeroNovo = "NOVO-" + c.contratoA.getId();
        String posterior = numeroNovo + "/2027";

        JsonNode original = emitir(c.localA, false, "PDF", c.contratoA.getId(), c.lotacaoA.getId(), DATA);
        long anteriorId = original.path("metadados").path("id").asLong();
        conferirRotulos(texto(arquivoFormal(c.localA, anteriorId), "PDF"), atual, posterior, false);
        JsonNode recorteMistoAntes = emitir(c.localA, false, "XLSX", c.contratoA.getId(), c.lotacaoA.getId(), EFICACIA);
        var metaMisto = recorteMistoAntes.path("metadados");
        long mistoId = metaMisto.path("id").asLong();
        var planilhaAntes = PlanilhaXlsxAssercoes.linhasXlsx(arquivoFormal(c.localA, mistoId).getResponse().getContentAsByteArray());

        conceder(c, c.contratoA.getId(), "CORRECAO_IDENTIFICADOR_CONTRATO");
        enviar(c.localA, base(c.contratoA.getId()) + "/correcoes-identificador",
                mapa("novoNumero", numeroNovo, "novoAno", 2027, "dataEfetiva", EFICACIA,
                        "dataAto", RelogioSistema.hoje(), "motivo", "Ato de teste com eficácia no dia seguinte",
                        "referenciaSei", "SEI-1411", "autorizacaoAdministrativa", "ATO-HTTP",
                        "chaveIdempotencia", UUID.randomUUID().toString()),
                201, "Correção de identidade no fluxo negocial");
        for (var dia : List.of(DATA, EFICACIA)) {
            var versao = consultar(c.localA, base(c.contratoA.getId()) + "/posicao-temporal?data=" + dia,
                    "Posição temporal do contrato").path("versaoContratual");
            assertEquals(dia.equals(DATA) ? atual : posterior,
                    versao.path("numeroContrato").asText() + "/" + versao.path("anoContrato").asInt());
        }
        long contratoId = c.contratoA.getId();
        String misto = atual + " (10/06/2026) | " + posterior + " (11/06/2026)";
        for (var leitor : List.of(c.localA, c.estadualA)) {
            conferirOpcao(leitor, contratoId, DATA, DATA, atual, c.contratoA.getNumeroContrato(), c.contratoA.getAnoContrato());
            conferirOpcao(leitor, contratoId, EFICACIA, EFICACIA, posterior, numeroNovo, 2027);
            conferirOpcao(leitor, contratoId, DATA, EFICACIA, misto, null, null);
            var previa = enviar(leitor, RELATORIOS + "/administrativos/previa", mapa(
                    "tipo", "ABSENTEISMO", "formato", "VISUALIZACAO", "inicio", DATA, "fim", EFICACIA,
                    "contratoIds", List.of(contratoId), "lotacaoId", vazio.getId()), 200, "Prévia no mesmo recorte do seletor");
            assertEquals(misto, previa.path("metadados").path("filtroContratos").path("identificacao").asText());
            assertEquals(0, previa.path("conteudo").size());
        }
        var alheios = consultar(c.localB, RELATORIOS + "/filtros?inicio=" + DATA + "&fim=" + EFICACIA,
                "O seletor de outra gestão não recebe o contrato").path("contratos");
        assertTrue(StreamSupport.stream(alheios.spliterator(), false).noneMatch(opcao -> opcao.path("id").asLong() == contratoId));
        assertEquals(original, consultar(c.localA, EMISSOES + "/" + anteriorId, "Reler a emissão de origem"));
        var comparacao = consultar(c.localA, EMISSOES + "/" + anteriorId + "/comparacao-vigente",
                "Comparar no corte registrado depois de uma correção posterior");
        assertFalse(comparacao.path("alterado").asBoolean(), comparacao.toString());
        JsonNode comparacaoMista = consultar(c.localA, EMISSOES + "/" + mistoId + "/comparacao-vigente",
                "Comparação corrente no corte atingido pela nova identidade");
        assertTrue(comparacaoMista.path("alterado").asBoolean());
        assertEquals(metaMisto.path("hashConteudo"), comparacaoMista.path("hashHistorico"));
        assertEquals(recorteMistoAntes.path("conteudo").path("totais"), comparacaoMista.path("conteudoVigente").path("totais"));
        assertEquals("VIGENTE", consultar(c.localA, EMISSOES + "/" + mistoId, "Estado da versão formal")
                .path("metadados").path("estado").asText());
        JsonNode conhecidaAntes = dados(executar(c.localA, post(EMISSOES + "/conhecimento")
                .param("conhecidoAte", metaMisto.path("geradoEm").asText()).contentType(APPLICATION_JSON)
                .content(json(carga(false, "XLSX", c.contratoA.getId(), c.lotacaoA.getId(), EFICACIA))),
                200, "Recuperação conhecida antes da renumeração"));
        assertEquals(recorteMistoAntes, conhecidaAntes);
        assertEquals(planilhaAntes, PlanilhaXlsxAssercoes.linhasXlsx(
                arquivoFormal(c.localA, mistoId).getResponse().getContentAsByteArray()));

        for (boolean abs : List.of(false, true)) {
            String rota = RELATORIOS + (abs ? "/absenteismo" : "/frequencia-consolidada") + "/exportacao";
            for (var fim : List.of(DATA, EFICACIA)) {
                boolean cruzou = fim.equals(EFICACIA);
                for (long lotacao : List.of(c.lotacaoA.getId(), vazio.getId())) {
                    boolean semLinhas = lotacao == vazio.getId();
                    for (String formato : List.of("PDF", "XLSX")) {
                        long contrato = c.contratoA.getId();
                        var direta = executar(c.estadualA, parametros(get(rota), contrato, lotacao, fim, abs)
                                .param("formato", formato), 200, "Download direto por data efetiva");
                        var job = dados(executar(c.estadualA,
                                parametros(post(rota + "/solicitacao"), contrato, lotacao, fim, abs)
                                        .param("formato", formato), 202, "Exportação em fila por data efetiva"));
                        var fila = baixarFila(c.estadualA, job.path("id").asText());
                        var emissao = emitir(c.localA, abs, formato, contrato, lotacao, fim);
                        long id = emissao.path("metadados").path("id").asLong();
                        assertEquals(fim.toString(), emissao.path("metadados").path("periodo").path("dataCorte").asText());
                        for (var arquivo : List.of(direta, fila, arquivoFormal(c.localA, id))) {
                            String conteudo = texto(arquivo, formato);
                            conferirRotulos(conteudo, atual, posterior, cruzou);
                            assertEquals(!semLinhas, conteudo.contains(c.pessoaA.getNome()), conteudo);
                            conferirTotais(arquivo, formato, abs, cruzou, semLinhas);
                        }
                    }
                }
            }
        }
        JsonNode mistoSuperado = consultar(c.localA, EMISSOES + "/" + mistoId, "Releitura após nova emissão");
        assertEquals("SUPERADA", mistoSuperado.path("metadados").path("estado").asText());
        assertEquals(metaMisto.path("hashConteudo"), mistoSuperado.path("metadados").path("hashConteudo"));
        assertEquals(recorteMistoAntes.path("conteudo"), mistoSuperado.path("conteudo"));
        conferirGradeComHomonimo(c, atual, posterior, misto);
        executar(c.presidente, get(EMISSOES + "/{id}/arquivo", anteriorId), 403, "Presidência sem arquivo nominal");
        executar(c.localB, get(EMISSOES + "/{id}/arquivo", anteriorId), 404, "Emissão de outra gestão");
    }

    @Test
    void historicoDeAusenciaSemLinhasGuardaExercicioDoFiltro() throws Exception {
        Cenario c = criarCenarioPersistido();
        var outro = emTransacao(() -> contrato(c.gestaoA, c.tipoA, c.contratoA.getNumeroContrato(), 2027,
                c.contratoA.getDescricao()));
        long lotacao = lotacaoSemPessoas(c).getId();
        for (var contrato : List.of(c.contratoA, outro)) {
            long id = contrato.getId();
            String rotulo = contrato.getNumeroContrato() + "/" + contrato.getAnoContrato();
            var criacao = emitir(c.localA, true, "VISUALIZACAO", id, lotacao, DATA);
            long emissaoId = criacao.path("metadados").path("id").asLong();
            assertEquals(0, criacao.path("conteudo").size());
            var detalhe = consultar(c.localA, EMISSOES + "/" + emissaoId, "Abrir emissão de absenteísmo vazia");
            var selecionado = detalhe.path("metadados").path("filtroContratos");
            assertEquals(id, selecionado.path("ids").get(0).asLong());
            assertEquals(rotulo, selecionado.path("identificacao").asText());
            var historico = consultar(c.localA, EMISSOES + "?tipo=ABSENTEISMO", "Histórico de emissões").path("content");
            assertTrue(java.util.stream.StreamSupport.stream(historico.spliterator(), false)
                    .anyMatch(entrada -> entrada.path("id").asLong() == emissaoId
                            && selecionado.equals(entrada.path("filtroContratos"))));
            var conhecida = dados(executar(c.localA, post(EMISSOES + "/conhecimento")
                    .param("conhecidoAte", detalhe.path("metadados").path("geradoEm").asText())
                    .contentType(APPLICATION_JSON).content(json(carga(true, "VISUALIZACAO", id, lotacao, DATA))),
                    200, "Recuperar o mesmo filtro pelo instante"));
            assertEquals(detalhe, conhecida);
        }
    }

    @Test
    void documentosLegadosVaziosUsamAMesmaProvaDaListaSemRegravar() throws Exception {
        Cenario c = criarCenarioPersistido();
        Long id = c.contratoA.getId();
        String todos = "Todos os contratos autorizados";
        String apenasId = "Contrato #" + id + " (número e exercício não registrados)";
        var casos = List.of(
                new ProvaLegada(List.of(id), "FILTRO-ARQUIVADO/1998", "DOCUMENTO-ARQUIVADO/1999",
                        "FILTRO-ARQUIVADO/1998", "FILTRO-ARQUIVADO/1998"),
                new ProvaLegada(List.of(id), null, "DOCUMENTO-ARQUIVADO/1999",
                        "DOCUMENTO-ARQUIVADO/1999", "DOCUMENTO-ARQUIVADO/1999"),
                new ProvaLegada(List.of(id), null, null, null, apenasId),
                new ProvaLegada(List.of(id), todos, todos, null, apenasId),
                new ProvaLegada(List.of(), null, null, todos, todos),
                new ProvaLegada(null, null, null, null, "Identificação não registrada")
        );
        var provas = new LinkedHashMap<EmissaoRelatorioAdministrativo, ProvaLegada>();
        for (var formato : List.of(FormatoEmissaoRelatorio.PDF, FormatoEmissaoRelatorio.XLSX)) {
            for (var caso : casos) provas.put(inserirLegado(c, formato, caso, List.of()), caso);
        }

        for (var leitor : List.of(c.localA, c.estadualA)) {
            var pagina = consultar(leitor, EMISSOES + "?tipo=ABSENTEISMO", "Histórico de edições legadas").path("content");
            for (var entrada : provas.entrySet()) {
                var prova = entrada.getKey();
                var caso = entrada.getValue();
                var detalhe = consultar(leitor, EMISSOES + "/" + prova.getId(), "Reabrir emissão sem registros");
                var lista = StreamSupport.stream(pagina.spliterator(), false)
                        .filter(meta -> meta.path("id").asLong() == prova.getId()).findFirst().orElseThrow();
                var dados = detalhe.path("metadados");
                var filtro = dados.path("filtroContratos");
                assertEquals(filtro, lista.path("filtroContratos"));
                assertEquals(prova.getHashConteudo(), dados.path("hashConteudo").asText());
                assertEquals(prova.getEstado().name(), lista.path("estado").asText());
                assertTrue(detalhe.path("conteudo").isEmpty());
                assertEquals(caso.identidadeEsperada(), filtro.path("identificacao").asText(null));
                if (caso.contratos() == null) {
                    assertTrue(filtro.isNull() || filtro.isMissingNode());
                } else {
                    var idsGravados = StreamSupport.stream(filtro.path("ids").spliterator(), false)
                            .map(JsonNode::asLong).toList();
                    assertEquals(caso.contratos(), idsGravados);
                }
                var arquivo = arquivoFormal(leitor, prova.getId());
                String formato = prova.getFormato().name();
                String exibido = texto(arquivo, formato);
                assertTrue(exibido.contains("Contratos: " + caso.rotuloExibido()), exibido);
                assertEquals(todos.equals(caso.rotuloExibido()), exibido.contains(todos), exibido);
                conferirTotais(arquivo, formato, true, false, true);
            }
        }
        emTransacao(() -> {
            for (var prova : provas.keySet()) {
                var persistida = em.find(EmissaoRelatorioAdministrativo.class, prova.getId());
                assertArrayEquals(prova.getConteudoSnapshotGzip(), persistida.getConteudoSnapshotGzip());
                assertEquals(prova.getHashConteudo(), persistida.getHashConteudo());
                assertEquals(prova.getFiltrosJson(), persistida.getFiltrosJson());
                assertEquals(prova.getEstado(), persistida.getEstado());
                assertEquals(prova.getVersion(), persistida.getVersion());
            }
            return null;
        });
    }

    @Test
    void planilhaLegadaComLinhasConservaODesenhoDaFaixa() throws Exception {
        Cenario c = criarCenarioPersistido();
        String rotulo = "PROVA-LEGADA/1999";
        var linha = new RelatorioAbsenteismoDTO(c.empregadoA.getId(), c.pessoaA.getNome(), c.cargoA.getNome(),
                c.lotacaoA.getNome(), "Diurno", 1, 0, 0, 1, 12.5, 1, 8, 3840, 1);
        var prova = new ProvaLegada(List.of(c.contratoA.getId()), null, rotulo, rotulo, rotulo);
        var arquivada = inserirLegado(c, FormatoEmissaoRelatorio.XLSX, prova, List.of(linha));
        byte[] bytes = arquivoFormal(c.localA, arquivada.getId()).getResponse().getContentAsByteArray();
        var linhas = PlanilhaXlsxAssercoes.linhasXlsx(bytes, 12);
        assertTrue(linhas.get(1).getFirst().contains("Contratos: " + rotulo));
        assertTrue(linhas.stream().anyMatch(celulas -> celulas.getFirst().equals(linha.nome())));
        try (var zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            var entrada = zip.getNextEntry();
            while (entrada != null && !entrada.getName().equals("xl/worksheets/sheet1.xml")) {
                entrada = zip.getNextEntry();
            }
            assertNotNull(entrada);
            String xml = new String(zip.readAllBytes(), StandardCharsets.UTF_8);
            assertFalse(xml.contains("ref=\"A2:L2\""), "A faixa legada com linhas tem seu próprio leiaute");
        }
    }

    @Test
    void recorteAnteriorAVigenciaIdentificaContratoFuturoEPostoVazioTemOutroSignificado() throws Exception {
        Cenario c = criarCenarioPersistido();
        long id = c.contratoA.getId();
        String numero = c.contratoA.getNumeroContrato();
        Integer exercicio = c.contratoA.getAnoContrato();
        String identidade = numero + "/" + exercicio;
        LocalDate antes = INICIO.minusDays(1);
        long vazio = lotacaoSemPessoas(c).getId();
        for (var leitor : List.of(c.localA, c.estadualA)) {
            for (var dia : List.of(antes, DATA)) {
                String esperado = dia.equals(antes)
                        ? identidade + " (futuro no recorte, início da vigência em 01/01/2026)" : identidade;
                conferirOpcao(leitor, id, dia, dia, esperado, numero, exercicio);
                for (boolean abs : List.of(false, true)) {
                    for (var formato : List.of("PDF", "XLSX")) {
                        var pedido = carga(abs, formato, id, vazio, dia);
                        pedido.put("inicio", dia);
                        var previa = enviar(leitor, RELATORIOS + "/administrativos/previa", pedido, 200, "Prévia sem linhas");
                        var filtro = previa.path("metadados").path("filtroContratos");
                        assertEquals(id, filtro.path("ids").get(0).asLong());
                        assertEquals(esperado, filtro.path("identificacao").asText());
                        var emitida = enviar(leitor, EMISSOES, pedido, 201, "Emissão com recorte sem linhas");
                        var meta = emitida.path("metadados");
                        assertEquals(filtro, meta.path("filtroContratos"));
                        assertEquals(dia.toString(), meta.path("periodo").path("dataCorte").asText());
                        assertTrue((abs ? emitida.path("conteudo") : emitida.path("conteudo").path("registros")).isEmpty());
                        long emissaoId = meta.path("id").asLong();
                        var lista = consultar(leitor, EMISSOES + "?inicio=" + dia + "&fim=" + dia,
                                "Identidade contratual na lista de emissões").path("content");
                        assertTrue(StreamSupport.stream(lista.spliterator(), false)
                                .anyMatch(item -> item.path("id").asLong() == emissaoId
                                        && filtro.equals(item.path("filtroContratos"))));
                        assertEquals(emitida, consultar(leitor, EMISSOES + "/" + emissaoId, "Reabrir a mesma emissão"));
                        var arquivo = arquivoFormal(leitor, emissaoId);
                        String conteudo = texto(arquivo, formato);
                        assertTrue(conteudo.contains("Contratos: " + esperado), conteudo);
                        assertEquals(dia.equals(antes), conteudo.contains("futuro no recorte"), conteudo);
                        conferirTotais(arquivo, formato, abs, false, true);
                    }
                }
            }
        }
        for (var gestorExterno : List.of(c.localB, c.estadualB)) {
            var catalogo = consultar(gestorExterno, RELATORIOS + "/filtros?inicio=" + antes + "&fim=" + antes,
                    "Catálogo anterior à vigência conserva o escopo").path("contratos");
            assertFalse(StreamSupport.stream(catalogo.spliterator(), false).anyMatch(opcao -> opcao.path("id").asLong() == id));
        }
    }

    private void conferirGradeComHomonimo(Cenario c, String atual, String posterior, String misto) throws Exception {
        String numero = c.contratoA.getNumeroContrato();
        int exercicioHomonimo = 2028;
        var segundo = emTransacao(() -> {
            var fixture = new Cenario();
            fixture.gestaoA = c.gestaoA;
            fixture.localA = c.localA;
            fixture.contratoA = contrato(c.gestaoA, c.tipoA, numero, exercicioHomonimo, c.contratoA.getDescricao());
            fixture.composicaoA = composicao(fixture.contratoA, c.lotacaoA, c.jornadaA, c.cargoA, 1);
            fixture.pessoaA = pessoa("Segundo contrato homônimo", cpf(900_000_000 + c.pessoaA.getId().intValue()));
            fixture.vinculoA = vinculo(fixture.pessoaA, fixture.contratoA);
            fixture.alocacaoA = alocacao(fixture.vinculoA, fixture.composicaoA);
            fixture.empregadoA = projecao.projetar(fixture.vinculoA, fixture.alocacaoA);
            var presenca = frequencia(fixture, false, DATA, "PRESENCA");
            presenca.setEntrada1("08:00");
            presenca.setSaida1("12:00");
            presenca.setEntrada2("13:00");
            presenca.setSaida2("17:00");
            return fixture;
        });
        declararFonteNominalSintetica(segundo, "HOMONIMOS-NA-GRADE");
        String rotaSelecao = "/api/contratos/opcoes-frequencia";
        for (var leitor : List.of(c.operacionalA, c.localA, c.estadualA)) {
            for (var dia : List.of(INICIO.minusDays(1), DATA, EFICACIA)) {
                var opcoes = consultar(leitor, rotaSelecao + "?dataRef=" + dia, "Contratos da frequência diária");
                var a = opcaoPorId(opcoes, c.contratoA.getId());
                var b = opcaoPorId(opcoes, segundo.contratoA.getId());
                if (dia.isBefore(INICIO)) {
                    for (var opcao : List.of(a, b)) {
                        assertTrue(opcao.path("numeroContrato").isNull());
                        assertTrue(opcao.path("anoContrato").isNull());
                        assertTrue(opcao.path("descricao").isNull());
                        assertEquals("Contrato #" + opcao.path("id").asLong() + " (identidade não comprovada)",
                                opcao.path("identificacaoTemporal").asText());
                    }
                } else {
                    assertEquals(dia.equals(DATA) ? atual : posterior, a.path("identificacaoTemporal").asText());
                    assertEquals(numero + "/" + exercicioHomonimo, b.path("identificacaoTemporal").asText());
                    assertEquals(a.path("descricao"), b.path("descricao"));
                }
            }
        }
        for (var leitor : List.of(c.operacionalA, c.localA)) {
            String rotaVinculos = "/api/vinculos-contratuais/elegiveis-frequencia?lotacaoId=" + c.lotacaoA.getId()
                    + "&jornadaId=" + c.jornadaA.getId() + "&contratoId=" + c.contratoA.getId();
            for (var dia : List.of(DATA, EFICACIA)) {
                var vinculo = opcaoPorId(consultar(leitor, rotaVinculos + "&dataRef=" + dia,
                        "Vínculo elegível e identificado na data").path("content"), c.vinculoA.getId());
                assertEquals(c.contratoA.getId(), vinculo.path("contratoId").asLong());
                assertEquals(dia.equals(DATA) ? atual : posterior,
                        vinculo.path("contratoNumero").asText() + "/" + vinculo.path("contratoAno").asInt());
            }
        }
        for (var externo : List.of(c.operacionalB, c.localB, c.estadualB)) {
            var opcoes = consultar(externo, rotaSelecao + "?dataRef=" + DATA, "Gestão de outro escopo");
            assertFalse(StreamSupport.stream(opcoes.spliterator(), false)
                    .anyMatch(o -> o.path("id").asLong() == c.contratoA.getId()));
        }
        executar(c.presidente, get(rotaSelecao).param("dataRef", DATA.toString()), 403, "Presidência somente agregada");

        for (var leitor : List.of(c.localA, c.estadualA)) {
            for (var fim : List.of(DATA, EFICACIA)) {
                String periodo = "?inicio=" + DATA + "&fim=" + fim + "&lotacaoId=" + c.lotacaoA.getId()
                        + "&contratoIds=" + c.contratoA.getId() + "," + segundo.contratoA.getId();
                String rota = RELATORIOS + "/frequencia-consolidada";
                var consolidado = consultar(leitor, rota + periodo, "Consolidado com dois exercícios");
                var pagina = consultar(leitor, rota + "/paginada" + periodo, "Grade com dois exercícios");
                var registros = pagina.path("registros");
                assertEquals(consolidado.path("registros"), registros);
                assertEquals(2, registros.size());
                var linhaA = linhaDoContrato(registros, c.contratoA.getId());
                var linhaB = linhaDoContrato(registros, segundo.contratoA.getId());
                assertEquals(fim.equals(DATA) ? atual : misto, linhaA.path("contrato").asText());
                assertEquals(numero + "/" + exercicioHomonimo, linhaB.path("contrato").asText());
                assertFalse(linhaB.path("contrato").asText().contains(posterior));
                var totais = consolidado.path("totais");
                assertEquals(2, totais.path("presencas").asInt());
                assertEquals(fim.equals(DATA) ? 0 : 1, totais.path("faltas").asInt());
                assertEquals(960, totais.path("minutosFisicos").asInt());
                for (String formato : List.of("PDF", "XLSX", "VISUALIZACAO")) {
                    var carga = mapa("tipo", "FREQUENCIA_CONSOLIDADA", "formato", formato,
                            "inicio", DATA, "fim", fim, "lotacaoId", c.lotacaoA.getId(),
                            "contratoIds", List.of(c.contratoA.getId(), segundo.contratoA.getId()),
                            "chaveIdempotencia", UUID.randomUUID().toString());
                    var previa = enviar(leitor, RELATORIOS + "/administrativos/previa", carga, 200,
                            "Prévia identifica individualmente duas linhas homônimas");
                    var emitida = enviar(leitor, EMISSOES, carga, 201, "Emissão com identificação da faixa por linha");
                    long id = emitida.path("metadados").path("id").asLong();
                    var reaberta = consultar(leitor, EMISSOES + "/" + id, "Reabrir conserva a identidade gravada");
                    for (var relatorio : List.of(previa, emitida, reaberta)) {
                        var conteudo = relatorio.path("conteudo");
                        assertEquals(totais, conteudo.path("totais"));
                        assertEquals(linhaA.path("contrato"), linhaDoContrato(conteudo.path("registros"), c.contratoA.getId()).path("contrato"));
                        assertEquals(linhaB.path("contrato"), linhaDoContrato(conteudo.path("registros"), segundo.contratoA.getId()).path("contrato"));
                    }
                    if (!formato.equals("VISUALIZACAO")) {
                        var arquivo = texto(arquivoFormal(leitor, id), formato);
                        assertTrue(arquivo.contains(atual), arquivo);
                        assertTrue(arquivo.contains(numero + "/" + exercicioHomonimo), arquivo);
                        assertEquals(fim.equals(EFICACIA), arquivo.contains(posterior), arquivo);
                    }
                }

                var painel = consultar(leitor, "/api/painel/analitico?granularidade=DIARIO&referencia=" + fim,
                        "Catálogo do painel usa a identidade no dia dos indicadores");
                var opcoes = painel.at("/filtros/contratos");
                assertEquals(fim.equals(DATA) ? atual : posterior, opcaoPainel(opcoes, c.contratoA.getId()));
                assertEquals(numero + "/" + exercicioHomonimo, opcaoPainel(opcoes, segundo.contratoA.getId()));
                var painelMensal = consultar(leitor, "/api/painel/analitico?granularidade=MENSAL&referencia=" + fim,
                        "Catálogo do painel mostra as duas identidades quando o mês cruza o ato");
                var rotulo = opcaoPainel(painelMensal.at("/filtros/contratos"), c.contratoA.getId());
                assertTrue(rotulo.contains(atual), rotulo);
                assertEquals(fim.equals(EFICACIA), rotulo.contains(posterior), rotulo);
                if (fim.equals(EFICACIA)) assertTrue(rotulo.contains(" | "), rotulo);
            }
        }
    }

    private static String opcaoPainel(JsonNode opcoes, long contratoId) {
        return StreamSupport.stream(opcoes.spliterator(), false)
                .filter(opcao -> opcao.path("id").asLong() == contratoId).findFirst().orElseThrow()
                .path("nome").asText();
    }

    private static JsonNode linhaDoContrato(JsonNode registros, long contratoId) {
        return StreamSupport.stream(registros.spliterator(), false)
                .filter(linha -> linha.path("contratoId").asLong() == contratoId).findFirst().orElseThrow();
    }

    private record ProvaLegada(List<Long> contratos, String identidadeFiltro, String identidadeDocumento,
                               String identidadeEsperada, String rotuloExibido) {}

    private JsonNode opcaoPorId(JsonNode lista, long id) {
        return StreamSupport.stream(lista.spliterator(), false)
                .filter(opcao -> opcao.path("id").asLong() == id).findFirst().orElseThrow();
    }

    private void conferirOpcao(UsuarioAplicacao leitor, long id, LocalDate inicio, LocalDate fim,
                               String identidade, String numero, Integer exercicio) throws Exception {
        var catalogo = consultar(leitor, RELATORIOS + "/filtros?inicio=" + inicio + "&fim=" + fim,
                "Catálogo de contratos no recorte autorizado").path("contratos");
        var opcao = StreamSupport.stream(catalogo.spliterator(), false)
                .filter(item -> item.path("id").asLong() == id).findFirst().orElseThrow();
        assertEquals(identidade, opcao.path("identificacaoTemporal").asText());
        assertEquals(numero, opcao.path("numeroContrato").asText(null));
        assertEquals(exercicio, opcao.path("anoContrato").isNumber() ? opcao.path("anoContrato").asInt() : null);
    }

    /** Insere uma representação antiga no banco de teste, sem editar emissões existentes. */
    private EmissaoRelatorioAdministrativo inserirLegado(Cenario c, FormatoEmissaoRelatorio formato,
            ProvaLegada prova, List<RelatorioAbsenteismoDTO> registros) throws Exception {
        var snapshot = mapa("registros", registros);
        if (prova.identidadeDocumento() != null) {
            snapshot.put("documento", Map.of("contratos", prova.identidadeDocumento(),
                    "contratosComExercicio", !registros.isEmpty()));
        }
        byte[] conteudo = json(snapshot).getBytes(StandardCharsets.UTF_8);
        var compactado = new ByteArrayOutputStream();
        try (var gzip = new GZIPOutputStream(compactado)) {
            gzip.write(conteudo);
        }
        var digest = MessageDigest.getInstance("SHA-256");
        String chave = UUID.randomUUID().toString();
        var emissao = new EmissaoRelatorioAdministrativo();
        emissao.setChaveSerie(HexFormat.of().formatHex(digest.digest(chave.getBytes(StandardCharsets.UTF_8))));
        emissao.setNumeroVersao(1);
        emissao.setTipo(TipoRelatorioAdministrativo.ABSENTEISMO);
        emissao.setFormato(formato);
        emissao.setNatureza(NaturezaEmissaoRelatorio.ORIGINAL);
        emissao.setEstado(EstadoEmissaoRelatorio.VIGENTE);
        emissao.setInicio(PRIMEIRO);
        emissao.setFim(DATA);
        emissao.setDataCorte(DATA);
        emissao.setFonteConhecidaAte(emissao.getGeradoEm());
        emissao.setUsuarioId(c.localA.getId());
        emissao.setUsuarioUsername(c.localA.getUsername());
        emissao.setPerfilUsuario(c.localA.getPerfil().name());
        emissao.setGestaoLocalEscopoId(c.gestaoA.getId());
        emissao.setSuperintendenciaEscopoId(c.gestaoA.getSuperintendencia().getId());
        emissao.setAvisoRevisao("Emissão sintética de compatibilidade");
        emissao.setConteudoSnapshotGzip(compactado.toByteArray());
        emissao.setTamanhoConteudoBytes(conteudo.length);
        emissao.setHashConteudo(HexFormat.of().formatHex(digest.digest(conteudo)));
        var filtros = mapa();
        if (prova.contratos() != null) filtros.put("contratoIds", prova.contratos());
        if (prova.identidadeFiltro() != null) filtros.put("identificacaoContratos", prova.identidadeFiltro());
        emissao.setFiltrosJson(json(filtros));
        emissao.setChaveIdempotencia(chave);
        emissao.setHashIntencao(emissao.getChaveSerie());
        return emTransacao(() -> {
            em.persist(emissao);
            return emissao;
        });
    }

    private Lotacao lotacaoSemPessoas(Cenario c) {
        return emTransacao(() -> {
            var lotacao = new Lotacao("Lotação vazia " + c.gestaoA.getId());
            lotacao.setMunicipio(c.lotacaoA.getMunicipio());
            lotacao.setGestaoLocal(c.gestaoA);
            lotacao.getTurnos().add(c.jornadaA);
            em.persist(lotacao);
            return lotacao;
        });
    }

    private java.util.Map<String, Object> carga(boolean abs, String formato, long contrato, long lotacao, LocalDate fim) {
        return mapa("tipo", abs ? "ABSENTEISMO" : "FREQUENCIA_CONSOLIDADA", "formato", formato,
                "inicio", PRIMEIRO, "fim", fim, "contratoIds", List.of(contrato), "lotacaoId", lotacao,
                "chaveIdempotencia", UUID.randomUUID().toString());
    }

    private JsonNode emitir(UsuarioAplicacao gestor, boolean abs, String formato, long contrato, long lotacao, LocalDate fim)
            throws Exception {
        return enviar(gestor, EMISSOES, carga(abs, formato, contrato, lotacao, fim), 201, "Emissão formal do recorte");
    }

    private MockHttpServletRequestBuilder parametros(MockHttpServletRequestBuilder req,
            long contrato, long lotacao, LocalDate fim, boolean abs) {
        req.param("lotacaoId", Long.toString(lotacao)).param("dataCorte", fim.toString());
        return abs ? req.param("mes", "6").param("ano", "2026").param("contratoId", Long.toString(contrato))
                : req.param("inicio", PRIMEIRO.toString()).param("fim", fim.toString())
                    .param("contratoIds", Long.toString(contrato));
    }

    private MvcResult baixarFila(UsuarioAplicacao gestor, String id) throws Exception {
        String rota = RELATORIOS + "/exportacoes/{id}";
        for (int tentativa = 0; tentativa < 70; tentativa++) {
            var status = dados(executar(gestor, get(rota, id), 200, "Estado da fila"));
            if (status.path("podeBaixar").asBoolean()) {
                return executar(gestor, get(rota + "/arquivo", id), 200, "Baixar resultado da fila");
            }
            assertFalse(status.path("falhou").asBoolean(), status.toString());
            Thread.sleep(80);
        }
        throw new AssertionError("Exportação em fila excedeu o prazo da bancada");
    }

    private MvcResult arquivoFormal(UsuarioAplicacao gestor, long id) throws Exception {
        return executar(gestor, get(EMISSOES + "/{id}/arquivo", id), 200, "Baixar a fotografia arquivada");
    }

    private String texto(MvcResult arquivo, String formato) throws Exception {
        byte[] bytes = arquivo.getResponse().getContentAsByteArray();
        if ("XLSX".equals(formato)) return PlanilhaXlsxAssercoes.linhasXlsx(bytes).toString();
        var leitor = new PdfReader(bytes);
        try {
            var extrator = new PdfTextExtractor(leitor);
            StringBuilder texto = new StringBuilder();
            for (int i = 1; i <= leitor.getNumberOfPages(); i++) texto.append(extrator.getTextFromPage(i));
            return texto.toString().replaceAll("\\s+", " ");
        } finally { leitor.close(); }
    }

    private void conferirRotulos(String texto, String original, String posterior, boolean cruzou) {
        assertTrue(texto.contains("Contratos: " + original), texto);
        assertEquals(cruzou, texto.contains(posterior), texto);
        if (cruzou) {
            assertTrue(texto.contains("01/06/2026 a 10/06/2026"), texto);
            assertTrue(texto.contains(posterior + " (11/06/2026)"), texto);
        }
    }

    private void conferirTotais(MvcResult arquivo, String formato, boolean abs, boolean cruzou, boolean semLinhas)
            throws Exception {
        int faltas = cruzou && !semLinhas ? 1 : 0;
        int dias = semLinhas ? 0 : cruzou ? 9 : 8;
        if ("XLSX".equals(formato)) {
            var linhas = PlanilhaXlsxAssercoes.linhasXlsx(arquivo.getResponse().getContentAsByteArray());
            var total = linhas.stream().filter(l -> l.getFirst().startsWith("TOTAL GERAL")).findFirst().orElseThrow();
            if (abs) {
                assertEquals(Integer.toString(dias), total.get(4));
                assertEquals(Integer.toString(faltas), total.get(5));
                assertEquals(semLinhas ? "Sem base" : cruzou ? "11.11" : "0.0", total.get(9));
            } else {
                assertEquals(Integer.toString(faltas), total.get(total.size() - 8));
                assertEquals(semLinhas ? "00:00" : "08:00", total.get(total.size() - 4));
            }
        } else {
            String valores = texto(arquivo, formato).replace(" ", "");
            if (abs) assertTrue(valores.contains(semLinhas ? "Sembase" : cruzou ? "11,11%" : "0,00%"), valores);
            else assertTrue(valores.contains("P:" + (semLinhas ? 0 : 1) + "|PP:0|F:" + faltas), valores);
        }
    }
}
