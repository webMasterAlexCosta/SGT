package com.example.siggtrat.relatorio;

import com.example.siggtrat.dto.PeriodoFrequenciaDTO;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.*;

class PeriodoFrequenciaTest {
    private static Clock utc(String instante) {
        return Clock.fixed(Instant.parse(instante), ZoneOffset.UTC);
    }

    @Test void aplicaViradaCivilDeBrasiliaAoFimPedido() {
        LocalDate dezembro = LocalDate.of(2026, 12, 1), fim = dezembro.plusDays(30);
        var antes = PeriodoFrequenciaDTO.apurar(dezembro, fim, utc("2026-12-05T02:59:59Z"));
        var depois = PeriodoFrequenciaDTO.apurar(dezembro, fim, utc("2026-12-05T03:00:00Z"));
        assertEquals(LocalDate.of(2026, 12, 3), antes.dataCorte());
        assertEquals(LocalDate.of(2026, 12, 4), depois.dataCorte());
        assertEquals(fim, depois.fim());
        assertTrue(depois.periodoParcial());
        assertEquals(depois.dataCorte(), depois.fimDaResposta());
    }

    @Test void primeiroDiaDaCompetenciaTemEstadoSemBaseEIntervaloOrdenado() {
        LocalDate janeiro = LocalDate.of(2026, 1, 1), fim = janeiro.plusDays(30);
        var periodo = PeriodoFrequenciaDTO.apurar(janeiro, fim, utc("2026-01-01T03:01:00Z"));
        assertTrue(periodo.semDiasConcluidos());
        assertTrue(periodo.periodoParcial());
        assertNull(periodo.dataCorte());
        assertEquals(janeiro, periodo.inicio());
        assertEquals(fim, periodo.fimDaResposta());
    }

    @Test void preservaCorteFixadoSemMudarOFimSolicitadoOuAceitarDataInvalida() {
        LocalDate inicio = LocalDate.of(2026, 12, 1), fim = inicio.plusDays(30), corte = inicio.plusDays(1);
        Clock relogio = utc("2026-12-05T03:00:00Z");
        var periodo = PeriodoFrequenciaDTO.apurar(inicio, fim, corte, relogio);
        assertEquals(corte, periodo.dataCorte());
        assertEquals(fim, periodo.fim());
        assertTrue(periodo.periodoParcial());
        for (LocalDate invalido : new LocalDate[]{inicio.minusDays(1), fim.plusDays(1), inicio.plusDays(4)}) {
            assertThrows(ResponseStatusException.class, () -> PeriodoFrequenciaDTO.apurar(inicio, fim, invalido, relogio));
        }
    }

    @Test void conservaAnoBissextoConcluidoEValidaIntervaloSolicitadoAntesDeCortar() {
        LocalDate inicio = LocalDate.of(2024, 1, 1), fim = inicio.plusDays(365);
        var periodo = PeriodoFrequenciaDTO.apurar(inicio, fim, utc("2025-01-01T03:00:00Z"));
        assertEquals(fim, periodo.dataCorte());
        assertFalse(periodo.periodoParcial());
        assertThrows(ResponseStatusException.class,
                () -> PeriodoFrequenciaDTO.apurar(inicio, fim.plusDays(1), utc("2024-01-02T03:00:00Z")));
        assertThrows(ResponseStatusException.class, () -> PeriodoFrequenciaDTO.apurar(fim, inicio));
    }
}
