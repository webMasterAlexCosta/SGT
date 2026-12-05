package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.entidade.EmissaoRelatorioAdministrativo;
import com.example.siggtrat.entidade.Frequencia;
import com.example.siggtrat.servico.InvalidacaoEmissaoRelatorioServico;
import com.example.siggtrat.repositorio.EmissaoRelatorioAdministrativoRepositorio;
import com.example.siggtrat.utilitario.RelogioSistema;
import com.fasterxml.jackson.databind.JsonNode;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.security.MessageDigest;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import java.util.zip.GZIPInputStream;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@Transactional(propagation = Propagation.NOT_SUPPORTED)
class EmissaoFormalCorteDiasCompletosHttpIT extends AuditoriaHttpSuporte {
    private static final String DOMINIO = "/api/relatorios/administrativos";
    private static final DateTimeFormatter DATA_BR = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    @Autowired private EmissaoRelatorioAdministrativoRepositorio emissoes;
    @Autowired private InvalidacaoEmissaoRelatorioServico invalidacao;

    @ParameterizedTest
    @CsvSource({"FREQUENCIA_CONSOLIDADA,PDF", "FREQUENCIA_CONSOLIDADA,XLSX", "ABSENTEISMO,PDF", "ABSENTEISMO,XLSX"})
    void recorteFormalUsaDiasConcluidosESalvaAProvaDoArquivo(String tipo, String formato) throws Exception {
        LocalDate hoje = RelogioSistema.hoje(), corte = hoje.minusDays(1);
        LocalDate desde = hoje.with(TemporalAdjusters.previous(DayOfWeek.WEDNESDAY));
        LocalDate fimPedido = hoje.plusDays(2);
        Cenario c = emTransacao(() -> criarCenario(hoje.getDayOfWeek()));
        declararFonteNominalSintetica(c, "EMISSAO-CORTE-" + tipo + "-" + formato);
        emTransacao(() -> {
            for (LocalDate dia : java.util.List.of(desde, hoje)) {
                var presenca = frequencia(c, false, dia, "PRESENCA");
                presenca.setEntrada1("08:00"); presenca.setSaida1("12:00");
                presenca.setEntrada2("13:00"); presenca.setSaida2("17:00");
            }
            return null;
        });

        var intradia = dados(executar(c.operacionalA, get("/api/frequencias/acompanhamento-posto")
                .param("granularidade", "DIARIO").param("referencia", hoje.toString())
                .param("lotacaoId", c.lotacaoA.getId().toString()).param("jornadaId", c.jornadaA.getId().toString()),
                200, "O posto lê as oito horas de hoje"));
        assertEquals(480, intradia.path("totais").path("minutosFisicos").asInt());

        long quantidadeOriginal = emissoes.count();
        String semDias = json(carga(c, tipo, formato, hoje, fimPedido));
        JsonNode previaVazia = dados(executar(c.localA,
                post(DOMINIO + "/previa").contentType(APPLICATION_JSON).content(semDias),
                200, "Prévia de intervalo sem dia concluído"));
        assertTrue(previaVazia.path("metadados").path("periodo").path("semDiasConcluidos").asBoolean());
        assertTrue(previaVazia.path("metadados").path("periodo").path("dataCorte").isNull());
        assertTrue(previaVazia.path("metadados").path("estado").isNull()
                || previaVazia.path("metadados").path("estado").isMissingNode());
        executar(c.localA, post(DOMINIO + "/emissoes").contentType(APPLICATION_JSON).content(semDias),
                409, "Recusa publicar sem dias concluídos");
        assertEquals(quantidadeOriginal, emissoes.count());

        String recorte = json(carga(c, tipo, formato, desde, fimPedido));
        JsonNode previa = dados(executar(c.localA, post(DOMINIO + "/previa")
                .contentType(APPLICATION_JSON).content(recorte), 200, "Prévia parcial"));
        JsonNode criada = dados(executar(c.localA, post(DOMINIO + "/emissoes")
                .contentType(APPLICATION_JSON).content(recorte), 201, "Publicação parcial"));
        JsonNode metadados = criada.path("metadados");
        JsonNode periodo = metadados.path("periodo");
        JsonNode conteudo = criada.path("conteudo");
        assertEquals(desde.toString(), periodo.path("inicio").asText());
        assertEquals(fimPedido.toString(), periodo.path("fim").asText());
        assertEquals(corte.toString(), periodo.path("dataCorte").asText());
        assertTrue(periodo.path("periodoParcial").asBoolean());
        assertEquals(previa.path("conteudo"), conteudo);
        if ("FREQUENCIA_CONSOLIDADA".equals(tipo)) {
            assertEquals(periodo, conteudo.path("periodo"));
            assertEquals(1, conteudo.path("totais").path("presencas").asInt());
            assertEquals(480, conteudo.path("totais").path("minutosFisicos").asInt());
            assertFalse(conteudo.path("registros").get(0).path("diario").has(hoje.toString()));
        } else {
            JsonNode linhas = conteudo.isArray() ? conteudo : conteudo.path("registros");
            JsonNode linha = linhas.get(0);
            assertEquals(1, linha.path("diasComLancamento").asInt());
            assertEquals(0.0, linha.path("taxaIndividual").asDouble());
        }
        assertEquals(quantidadeOriginal + 1, emissoes.count());
        long id = metadados.path("id").asLong();
        EmissaoRelatorioAdministrativo persistida = emissoes.findById(id).orElseThrow();
        assertEquals(corte, persistida.getDataCorte());
        try (var gzip = new GZIPInputStream(new ByteArrayInputStream(persistida.getConteudoSnapshotGzip()))) {
            byte[] bytes = gzip.readAllBytes();
            assertEquals(metadados.path("hashConteudo").asText(),
                    HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)));
            assertEquals(periodo, mapper.readTree(bytes).path("periodo"));
        }
        int afetadas = emTransacao(() -> {
            var intradiaSalva = em.createQuery("""
                    select f from Frequencia f where f.vinculoContratual.id = :vinculo and f.dataReferencia = :dia
                    """, Frequencia.class).setParameter("vinculo", c.vinculoA.getId())
                    .setParameter("dia", hoje).getSingleResult();
            return invalidacao.invalidarPorFrequencia(intradiaSalva, "Controle do dia fora do corte", c.localA);
        });
        assertEquals(0, afetadas, "Uma alteração fora do corte não invalida a emissão parcial.");
        assertEquals(criada, dados(executar(c.localA, get(DOMINIO + "/emissoes/{id}", id),
                200, "Releitura da versão gravada")));
        assertEquals(criada, dados(executar(c.localA, post(DOMINIO + "/emissoes")
                .contentType(APPLICATION_JSON).content(recorte), 201, "Reenvio idempotente da mesma versão")));
        var comparacao = dados(executar(c.localA, get(DOMINIO + "/emissoes/{id}/comparacao-vigente", id),
                200, "Compara a verdade vigente no corte da emissão"));
        assertFalse(comparacao.path("alterado").asBoolean(), comparacao.toString());
        assertEquals(criada.path("conteudo"), comparacao.path("conteudoHistorico"));

        String caminho = DOMINIO + "/emissoes/{id}/arquivo";
        executar(c.localB, get(caminho, id), 404, "Arquivo fora da gestão permanece restrito");
        executar(c.presidente, get(caminho, id), 403, "Presidência consulta indicadores agregados");
        var resultado = executar(c.estadualA, get(caminho, id), 200, "Arquivo da mesma emissão no escopo estadual");
        byte[] arquivo = resultado.getResponse().getContentAsByteArray();
        String texto;
        if ("XLSX".equals(formato)) {
            texto = PlanilhaXlsxAssercoes.linhasXlsx(arquivo).toString();
        } else {
            var leitor = new PdfReader(arquivo);
            try { texto = new PdfTextExtractor(leitor).getTextFromPage(1); }
            finally { leitor.close(); }
        }
        assertTrue(texto.contains(desde.format(DATA_BR)) && texto.contains(fimPedido.format(DATA_BR)), texto);
        assertTrue(texto.contains(corte.format(DATA_BR)) && texto.toLowerCase().contains("parcial"), texto);
        assertTrue(texto.contains(c.contratoA.getNumeroContrato()), texto);
        if ("FREQUENCIA_CONSOLIDADA".equals(tipo)) {
            assertTrue(texto.contains("#" + c.vinculoA.getId()), texto);
        }
    }

    private Map<String, Object> carga(Cenario c, String tipo, String formato, LocalDate inicio, LocalDate fim) {
        return Map.of("tipo", tipo, "formato", formato, "inicio", inicio, "fim", fim,
                "contratoIds", java.util.List.of(c.contratoA.getId()), "chaveIdempotencia", UUID.randomUUID().toString());
    }
}
