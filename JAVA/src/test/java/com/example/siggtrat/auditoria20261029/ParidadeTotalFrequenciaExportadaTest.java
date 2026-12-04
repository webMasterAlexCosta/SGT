package com.example.siggtrat.auditoria20261029;

import com.example.siggtrat.dto.RelatorioFrequenciaConsolidadoDTO.Dia;
import com.example.siggtrat.dto.RelatorioFrequenciaConsolidadoDTO.Linha;
import com.example.siggtrat.dto.RelatorioFrequenciaConsolidadoDTO.Totais;
import com.example.siggtrat.servico.ArmazenamentoTemporarioRelatorioServico;
import com.example.siggtrat.servico.PendenciaAdministrativaServico;
import com.example.siggtrat.servico.RelatorioExportacaoServico;
import com.example.siggtrat.servico.RelatorioFrequenciaConsolidadoServico;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import java.nio.file.*;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Consumer;
import java.util.stream.IntStream;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Gera e relê os dois formatos. Dados de serviço em três lotes, inclusive duas alocações da mesma pessoa. */
class ParidadeTotalFrequenciaExportadaTest {
    @TempDir Path dir;
    private static final LocalDate DIA = LocalDate.of(2026, 3, 2);
    @ParameterizedTest @ValueSource(ints={103, 0})
    void somaTodasAsAlocacoesSemDependerDaPaginaDoPdfOuDoLote(int qtd) throws Exception {
        var servico = mock(RelatorioFrequenciaConsolidadoServico.class);
        var pendencias = mock(PendenciaAdministrativaServico.class);
        var gerador = new RelatorioExportacaoServico(servico, null,
                new ArmazenamentoTemporarioRelatorioServico(dir.toString(), 3_600_000), null, null, pendencias);
        List<Linha> linhas = IntStream.range(0, qtd).mapToObj(this::linha).toList();
        when(servico.processarFrequenciaEmLotes(eq(DIA), eq(DIA), isNull(), isNull(), isNull(), anyInt(), any()))
                .thenAnswer(inv -> {
                    Consumer<List<Linha>> destino = inv.getArgument(6);
                    for (int i=0; i<linhas.size(); i+=42) {
                        destino.accept(linhas.subList(i, Math.min(i+42, linhas.size())));
                    }
                    return linhas.stream().map(Linha::empregadoId).distinct().count();
                });
        List<Long> lotesXlsx = new ArrayList<>(), lotesPdf = new ArrayList<>();
        var planilha = gerador.prepararFrequenciaXlsx(DIA,DIA,null,null,null,null,lotesXlsx::add);
        var pdf = gerador.prepararFrequenciaPdf(DIA,DIA,null,null,null,null,lotesPdf::add);
        List<List<String>> celulas = PlanilhaXlsxAssercoes.linhasXlsx(Files.readAllBytes(planilha));
        var totalXlsx = celulas.stream().filter(l -> !l.isEmpty() && l.getFirst().startsWith("TOTAL GERAL"))
                .toList();
        assertEquals(1, totalXlsx.size());
        assertEquals("TOTAL GERAL - " + qtd + " alocação(ões)", totalXlsx.getFirst().getFirst());
        assertEquals(lotesXlsx,lotesPdf);
        assertEquals(qtd == 0 ? List.of() : List.of(42L,42L,19L), lotesPdf);
        var numeros = totalXlsx.getFirst().subList(5,15);
        assertEquals(qtd == 0 ? List.of("0","0","0","0","0","0","00:00","00:00","00:00","0.0")
                : List.of("18","17","17","17","17","17","314:00","34:00","318:15","318.25"), numeros);
        var leitor = new PdfReader(Files.readAllBytes(pdf));
        try {
            assertTrue(leitor.getNumberOfPages() >= (qtd == 0 ? 1 : 2));
            var extrator = new PdfTextExtractor(leitor);
            var texto = new StringBuilder();
            for (int n = 1; n <= leitor.getNumberOfPages(); n++) texto.append(extrator.getTextFromPage(n));
            String compacto = texto.toString().replaceAll("\\s+", "");
            assertEquals(2, compacto.split("TOTALGERALDAFREQUÊNCIA",-1).length);
            assertTrue(compacto.contains("Totalexportado:"+qtd+"alocação(ões)."));
            String esperado = "P:"+numeros.get(0)+"|PP:"+numeros.get(1)+"|F:"+numeros.get(2)
                    +"|AT:"+numeros.get(3)+"|D:"+numeros.get(4)+"|RT:"+numeros.get(5);
            assertTrue(compacto.contains(esperado), esperado);
            String horas = "H.REAL:"+numeros.get(6)+"|H.NOT:"+numeros.get(7)+"|H.PAG:"+numeros.get(8)
                +"|H.PAGDEC:"+String.format(Locale.forLanguageTag("pt-BR"),"%.2f",Double.parseDouble(numeros.get(9)));
            assertTrue(compacto.contains(horas), horas);
            if (qtd > 0) {
                assertTrue(compacto.contains("Pessoa000") && compacto.contains("Pessoa102"));
                assertTrue(celulas.stream().anyMatch(l -> l.contains("Pessoa000")));
                assertTrue(celulas.stream().anyMatch(l -> l.contains("Pessoa102")));
            }
        } finally { leitor.close(); }
    }
    private Linha linha(int i) {
        int k=i%6;
        int fis=k==0?480:k==1?210:k==5?390:0, not=k==5?120:0, pag=k==5?405:fis;
        String situacao=List.of("PRESENCA","PRESENCA_PARCIAL","FALTA","ATESTADO","FOLGA","RT").get(k);
        var dia=new Dia(DIA,k<4,k<4?480:0,true,situacao,null,null,null,null,
                fis,k==5?105:0,not,0,pag,"sintetico",false);
        var t=new Totais(k<4?1:0,1,k==0?1:0,k==1?1:0,k==2?1:0,k==3?1:0,k==4?1:0,0,k<4?480:0,
                fis,k==5?105:0,not,0,pag);
        return new Linha("alocacao-"+i,i/2L+1,"Pessoa"+String.format(Locale.ROOT,"%03d",i),
                1L,"Contrato",2L,"Lotação",3L,"Turno",4L,"Cargo",Map.of(DIA.toString(),dia),t);
    }
}
