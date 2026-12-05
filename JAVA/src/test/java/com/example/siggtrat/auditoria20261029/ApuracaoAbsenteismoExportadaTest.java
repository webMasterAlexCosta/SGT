package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.dominio.acesso.NivelExposicaoDadosPessoais;
import com.example.siggtrat.dominio.acesso.PerfilAcesso;
import com.example.siggtrat.dto.*;
import com.example.siggtrat.servico.*;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.io.ByteArrayOutputStream;
import java.nio.file.Path;
import java.time.*;
import java.util.*;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ApuracaoAbsenteismoExportadaTest {
    @TempDir Path dir;
    final RelatorioFrequenciaConsolidadoServico dominio=mock(RelatorioFrequenciaConsolidadoServico.class);
    final PendenciaAdministrativaServico pendencias=mock(PendenciaAdministrativaServico.class);
    ArmazenamentoTemporarioRelatorioServico armazem;
    RelatorioExportacaoServico relatorios;
    @BeforeEach void preparar() {
        armazem = new ArmazenamentoTemporarioRelatorioServico(dir.toString(),3_600_000);
        relatorios = new RelatorioExportacaoServico(dominio, null, armazem, pendencias);
    }
    @AfterEach void limpar() { SecurityContextHolder.clearContext(); }

    @ParameterizedTest @CsvSource({"PDF,false","XLSX,false","PDF,true","XLSX,true"})
    void periodoCongeladoCoberturaTotalESituacaoIndependemDoFormatoEDaFila(String formato, boolean fila) throws Exception {
        // 05/12 em UTC, mas 04/12 23:30 em Brasília: o último dia completo é 03/12.
        var d1=LocalDate.of(2026,12,1); var df=LocalDate.of(2026,12,31);
        var p=PeriodoAbsenteismoDTO.apurar(d1,df,null,
                Clock.fixed(Instant.parse("2026-12-05T02:30:00Z"), ZoneOffset.UTC));
        assertEquals(d1.plusDays(2), p.dataCorte());
        when(dominio.processarAbsenteismoEmLotes(eq(p),isNull(),isNull(),isNull(),anyInt(),any())).thenAnswer(inv -> {
            Consumer<List<RelatorioAbsenteismoDTO>> lote=inv.getArgument(5);
            lote.accept(List.of(new RelatorioAbsenteismoDTO(1L,"Joana", "Cargo", "RJ", "Manhã",
                    1,0,0,1,50.0,1,2,960,1)));
            lote.accept(List.of(new RelatorioAbsenteismoDTO(1L,"Joana", "Cargo", "RJ", "Tarde",
                    0,1,0,1,33.33,1,3,1440,2)));
            return 1L;
        });
        var dados=new ByteArrayOutputStream();
        if (fila) {
            var sc=SecurityContextHolder.createEmptyContext();
            sc.setAuthentication(new UsernamePasswordAuthenticationToken("gestor-teste","",List.of()));
            SecurityContextHolder.setContext(sc);
            var auth=mock(AutorizacaoExportacaoRelatorioServico.class);
            var permissao=new AutorizacaoExportacaoRelatorioServico.Contexto(1L,"gestor-teste",PerfilAcesso.GESTOR_LOCAL,
                    NivelExposicaoDadosPessoais.COMPLETO,null,null,null,List.of(),true,true,true,false,true);
            when(auth.capturar("gestor-teste")).thenReturn(new AutorizacaoExportacaoRelatorioServico.Fotografia(permissao,Map.of()));
            List<Runnable> filaLocal=new ArrayList<>();
            var servico=new RelatorioExportacaoAssincronaServico(relatorios,armazem,auth,filaLocal::add,3_600_000);
            var tarefa=servico.solicitarAbsenteismo(p,null,null,null,3,50,formato,2L);
            verifyNoInteractions(dominio);
            filaLocal.getFirst().run();
            assertTrue(servico.consultar(tarefa.id()).podeBaixar());
            servico.transferirArquivo(servico.prepararTransferencia(tarefa.id()),dados);
        } else {
            var contexto=relatorios.criarContextoAbsenteismo(null,null,null).comPeriodo(p);
            if (formato.equals("PDF")) relatorios.exportarAbsenteismoPdf(dados,d1,df,null,null,null,3,50,contexto);
            else relatorios.exportarAbsenteismoXlsx(dados,d1,df,null,null,null,3,50,contexto);
        }
        verify(dominio).processarAbsenteismoEmLotes(eq(p),isNull(),isNull(),isNull(),anyInt(),any());
        verify(pendencias).avisoRelatorio(d1,p.dataCorte(),null,null,null);
        String texto=texto(dados.toByteArray(),formato);
        for (String esperado:List.of("Período solicitado: 01/12/2026 a 31/12/2026", "Data de corte: 03/12/2026 (Brasília)",
                "Resultado: PROVISÓRIO", "Dias com lançamento: 3 de 5 previstos até o corte", "Pendentes: 2",
                "Cobertura: 60,00%", "Colaboradores distintos: 1", "Alocações: 2", "não é falta.")) {
            assertTrue(texto.contains(esperado.replace(" ","")),esperado);
        }
        if (formato.equals("XLSX")) {
            var total=PlanilhaXlsxAssercoes.linhasXlsx(dados.toByteArray()).stream()
                    .filter(l -> !l.isEmpty()&&l.getFirst().startsWith("TOTAL GERAL")).findFirst().orElseThrow();
            assertEquals(List.of("5","1","1","0","2","40.0"),total.subList(4,10));
            assertEquals("CONTRATO", PlanilhaXlsxAssercoes.linhasXlsx(dados.toByteArray()).get(5).getLast());
            conferirMetadadosDaPlanilha(dados.toByteArray());
        } else assertTrue(texto.contains("40,00%"));
    }

    @ParameterizedTest @ValueSource(strings={"PDF","XLSX"})
    void periodoFuturoSemDiasNaoTemTaxaMetaOuCoberturaNumericaNemVerificaPendenciasFuturas(String formato) throws Exception {
        var d1=LocalDate.of(2027,2,1); var df=d1.plusDays(27);
        var p=PeriodoAbsenteismoDTO.apurar(d1,df,null,Clock.fixed(Instant.parse("2027-01-31T14:00:00Z"),ZoneOffset.UTC));
        var dados=new ByteArrayOutputStream();
        var contexto = relatorios.criarContextoAbsenteismo(null,null,null).comPeriodo(p);
        if (formato.equals("PDF")) relatorios.exportarAbsenteismoPdf(dados,d1,df,null,null,null,3,50,contexto);
        else relatorios.exportarAbsenteismoXlsx(dados,d1,df,null,null,null,3,50,contexto);
        verifyNoInteractions(pendencias);
        String t=texto(dados.toByteArray(),formato);
        if (formato.equals("XLSX")) {
            var totais = PlanilhaXlsxAssercoes.linhasXlsx(dados.toByteArray()).stream()
                    .filter(l -> !l.isEmpty() && l.getFirst().startsWith("TOTAL GERAL")).findFirst().orElseThrow();
            assertEquals("Sem base", totais.get(9));
            assertEquals("Sem base", totais.get(11));
        } else assertTrue(t.contains("Sembase"));
        assertTrue(t.contains("Nenhumdiatranscorridonoperíodo."));
        assertTrue(t.contains("Cobertura:nãoseaplica(semdiasprevistos)"));
        assertTrue(t.contains("Resultado:PROVISÓRIO"));
    }

    /** Autofiltro apenas sobre dados; faixas de apuração não entram no filtro nem invalidam a ordem do XML. */
    private static void conferirMetadadosDaPlanilha(byte[] dados) throws Exception {
        try (var zip = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(dados))) {
            for (var entrada = zip.getNextEntry(); entrada != null; entrada = zip.getNextEntry()) {
                if (!entrada.getName().equals("xl/worksheets/sheet1.xml")) continue;
                String xml = new String(zip.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                int filtro = xml.indexOf("<autoFilter ref=\"A6:M8\""), faixas = xml.indexOf("<mergeCells");
                assertTrue(filtro >= 0 && faixas > filtro);
                return;
            }
        }
        fail("Folha ausente na exportação XLSX.");
    }

    private static String texto(byte[] dados,String formato) throws Exception {
        StringBuilder s=new StringBuilder();
        if (formato.equals("XLSX")) {
            PlanilhaXlsxAssercoes.linhasXlsx(dados).forEach(l -> s.append(String.join(" ",l)).append(' '));
        } else {
            var leitor=new PdfReader(dados);
            try {
                var extrator=new PdfTextExtractor(leitor);
                for(int i=1;i<=leitor.getNumberOfPages();i++) s.append(extrator.getTextFromPage(i));
            } finally { leitor.close(); }
        }
        return s.toString().replaceAll("\\s+","");
    }
}
