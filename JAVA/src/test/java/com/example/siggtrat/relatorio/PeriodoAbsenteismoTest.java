package com.example.siggtrat.relatorio;

import com.example.siggtrat.dto.PeriodoAbsenteismoDTO;
import java.time.*;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

class PeriodoAbsenteismoTest {
    private static final YearMonth DEZ = YearMonth.of(2026, 12);
    private static Clock utc(String instante) { return Clock.fixed(Instant.parse(instante), ZoneOffset.UTC); }

    @Test void viradaBrasileiraNaoConfundeDiaUtcNemIncluiHoje() {
        var aindaDiaQuatro = PeriodoAbsenteismoDTO.competenciaOperacional(DEZ, null, utc("2026-12-05T02:59:59Z"));
        var jaDiaCinco = PeriodoAbsenteismoDTO.competenciaOperacional(DEZ, null, utc("2026-12-05T03:00:00Z"));
        assertEquals(DEZ.atDay(3), aindaDiaQuatro.dataCorte());
        assertEquals(DEZ.atDay(4), jaDiaCinco.dataCorte());
        assertTrue(jaDiaCinco.periodoParcial());
        assertEquals(aindaDiaQuatro, PeriodoAbsenteismoDTO.competenciaOperacional(DEZ, aindaDiaQuatro.dataCorte(),
                utc("2026-12-05T03:15:00Z")));
    }

    @Test void inicioDoMesSemDiaCompletoNaoInventaBase() {
        var diaUm = utc("2026-12-01T19:00:00Z");
        var foto = PeriodoAbsenteismoDTO.competenciaOperacional(DEZ, null, diaUm);
        assertEquals(LocalDate.of(2026, 11, 30), foto.dataCorte());
        assertEquals(foto, PeriodoAbsenteismoDTO.competenciaOperacional(DEZ, foto.dataCorte(), diaUm));
        assertFalse(foto.temDiasApurados());
        assertNull(foto.cobertura(0, 0).percentual());
        assertTrue(foto.cobertura(0, 0).provisorio());
    }

    @Test void mesAnteriorIncluiUltimoDiaEDiasPendentesContinuamDistintosDeFalta() {
        var nov = DEZ.minusMonths(1);
        var foto = PeriodoAbsenteismoDTO.competenciaOperacional(nov, null, utc("2026-12-01T03:00:00Z"));
        assertEquals(nov.atEndOfMonth(), foto.dataCorte());
        assertFalse(foto.periodoParcial());
        assertTrue(foto.cobertura(3, 2).provisorio());
        assertEquals(1L, foto.cobertura(3, 2).diasPendentes());
        assertEquals(66.67, foto.cobertura(3, 2).percentual());
        assertFalse(foto.cobertura(3, 3).provisorio());
        assertThrows(IllegalArgumentException.class, () -> foto.cobertura(2, 3));
    }

    @Test void recusaCompetenciaFuturaCorteForaDoMesEAtualOuPosterior() {
        var hoje = utc("2026-12-04T14:00:00Z");
        assertThrows(ResponseStatusException.class, () -> PeriodoAbsenteismoDTO.competenciaOperacional(DEZ.plusMonths(1), null, hoje));
        for (LocalDate invalido : java.util.List.of(DEZ.atDay(4), DEZ.atDay(5), DEZ.minusMonths(1).atDay(20)))
            assertThrows(ResponseStatusException.class, () -> PeriodoAbsenteismoDTO.competenciaOperacional(DEZ, invalido, hoje));
    }
}
