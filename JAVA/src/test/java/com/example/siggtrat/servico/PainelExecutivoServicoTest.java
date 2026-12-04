package com.example.siggtrat.servico;

import com.example.siggtrat.dto.PeriodoAbsenteismoDTO;
import com.example.siggtrat.servico.RelatorioFrequenciaConsolidadoServico.DiaExecutivo;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

class PainelExecutivoServicoTest {
    private final RelatorioFrequenciaConsolidadoServico frequencia = mock(RelatorioFrequenciaConsolidadoServico.class);

    private PainelExecutivoServico comHorario(String utc) {
        return new PainelExecutivoServico(frequencia, Clock.fixed(Instant.parse(utc), ZoneOffset.UTC));
    }

    @Test
    void totalEstadosEDiasCompartilhamOCorteEReconciliamCoberturaAusenciaEHoras() {
        LocalDate dia1 = LocalDate.parse("2026-12-01"), dia2 = dia1.plusDays(1);
        doAnswer(invocacao -> {
            PeriodoAbsenteismoDTO periodo = invocacao.getArgument(0);
            assertThat(periodo.dataCorte()).isEqualTo(dia2);
            Consumer<DiaExecutivo> registrar = invocacao.getArgument(1);
            registrar.accept(new DiaExecutivo(dia1, "RJ", true, true, false, false, true, false, 480, 480));
            registrar.accept(new DiaExecutivo(dia1, "SP", true, true, false, false, false, true, 210, 220));
            registrar.accept(new DiaExecutivo(dia1, "SP", true, false, false, false, false, false, 0, 0));
            registrar.accept(new DiaExecutivo(dia2, "RJ", true, true, true, false, false, false, 0, 0));
            registrar.accept(new DiaExecutivo(dia2, null, true, true, false, true, false, false, 0, 0));
            return null;
        }).when(frequencia).processarDiasExecutivos(any(), any());

        var servico = comHorario("2026-12-04T02:59:00Z"); // 03/12 às 23h59 em Brasília
        var nacional = servico.consultar("2026-12", null, null);
        var sp = servico.consultar("2026-12", dia2, "sp");

        assertThat(nacional.periodo().inicio()).isEqualTo(dia1);
        assertThat(nacional.periodo().fim()).isEqualTo(dia1.plusDays(30));
        assertThat(nacional.provisorio()).isTrue();
        assertThat(nacional.total().diasPrevistos()).isEqualTo(5);
        assertThat(nacional.total().diasComLancamento()).isEqualTo(4);
        assertThat(nacional.total().pendencias()).isOne();
        assertThat(nacional.total().cobertura()).isEqualTo(80.0);
        assertThat(nacional.total().absenteismo()).isEqualTo(40.0);
        assertThat(nacional.total().ausencias()).isEqualTo(2);
        assertThat(nacional.total().presencas()).isOne();
        assertThat(nacional.total().presencasParciais()).isOne();
        assertThat(nacional.total().minutosFisicos()).isEqualTo(690);
        assertThat(nacional.total().minutosPagaveis()).isEqualTo(700);
        assertThat(nacional.estados()).extracting(e -> e.uf()).containsExactly("RJ", "SP", null);
        assertThat(nacional.estados().stream().mapToLong(e -> e.indicadores().ausencias()).sum()).isEqualTo(2);
        assertThat(nacional.evolucao()).extracting(e -> e.data()).containsExactly(dia1, dia2);
        assertThat(nacional.evolucao().stream().mapToLong(e -> e.indicadores().diasPrevistos()).sum()).isEqualTo(5);

        assertThat(sp.uf()).isEqualTo("SP");
        assertThat(sp.estados()).extracting(e -> e.uf()).containsExactly("SP");
        assertThat(sp.total().diasPrevistos()).isEqualTo(2);
        assertThat(sp.total().cobertura()).isEqualTo(50.0);
        assertThat(sp.total().absenteismo()).isZero();
        assertThat(sp.evolucao().getLast().indicadores().cobertura()).isNull();
    }

    @Test
    void diaPrimeiroNaoContaDiaAtualNemConfundeAusenciaDeBaseComZero() {
        var resultado = comHorario("2026-12-02T01:00:00Z").consultar(null, null, null);
        assertThat(resultado.periodo().inicio()).isEqualTo("2026-12-01");
        assertThat(resultado.periodo().dataCorte()).isEqualTo("2026-11-30");
        assertThat(resultado.provisorio()).isTrue();
        assertThat(resultado.evolucao()).isEmpty();
        assertThat(resultado.total().cobertura()).isNull();
        assertThat(resultado.total().absenteismo()).isNull();
        verifyNoInteractions(frequencia);
    }

    @Test
    void competenciaEncerradaCobreMesInteiroEReconheceLacunasQuandoExistem() {
        LocalDate fim = LocalDate.parse("2026-11-30");
        doAnswer(invocacao -> {
            PeriodoAbsenteismoDTO periodo = invocacao.getArgument(0);
            Consumer<DiaExecutivo> registrar = invocacao.getArgument(1);
            assertThat(periodo.dataCorte()).isEqualTo(fim);
            registrar.accept(new DiaExecutivo(fim, "SP", true, false, false, false, false, false, 0, 0));
            return null;
        }).when(frequencia).processarDiasExecutivos(any(), any());
        var resultado = comHorario("2026-12-04T15:00:00Z").consultar("2026-11", null, null);
        assertThat(resultado.evolucao()).hasSize(30);
        assertThat(resultado.periodo().periodoParcial()).isFalse();
        assertThat(resultado.total().pendencias()).isOne();
        assertThat(resultado.provisorio()).isTrue();
    }

    @Test
    void validaFiltrosAntesDeConsultarDados() {
        var servico = comHorario("2026-12-04T15:00:00Z");
        assertThatThrownBy(() -> servico.consultar("2027-01", null, null))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> servico.consultar("2026-12", LocalDate.parse("2026-11-30"), null))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> servico.consultar("2026-12", null, "XX"))
                .isInstanceOf(ResponseStatusException.class);
        verifyNoInteractions(frequencia);
    }
}
