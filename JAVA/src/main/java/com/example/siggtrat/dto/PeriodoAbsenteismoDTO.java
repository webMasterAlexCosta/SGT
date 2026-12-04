package com.example.siggtrat.dto;

import com.example.siggtrat.utilitario.RelogioSistema;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** Datas civis inclusivas: o corte não é um fechamento administrativo nem a data de conhecimento. */
public record PeriodoAbsenteismoDTO(LocalDate inicio, LocalDate fim, LocalDate dataCorte,
                                    boolean periodoParcial) {
    public PeriodoAbsenteismoDTO {
        if (inicio == null || fim == null || dataCorte == null || fim.isBefore(inicio)
                || ChronoUnit.DAYS.between(inicio, fim) >= 366 || dataCorte.isAfter(fim)
                || periodoParcial != dataCorte.isBefore(fim)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Período de apuração inválido.");
        }
    }

    public static PeriodoAbsenteismoDTO apurar(LocalDate inicio, LocalDate fim, LocalDate corteSolicitado, Clock relogio) {
        LocalDate ultimoCompleto = LocalDate.now(relogio.withZone(RelogioSistema.ZONA)).minusDays(1);
        if (corteSolicitado != null && corteSolicitado.isAfter(ultimoCompleto)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "A data de corte não pode incluir hoje ou um dia futuro no horário de Brasília.");
        }
        LocalDate disponivel = corteSolicitado == null ? ultimoCompleto : corteSolicitado;
        LocalDate corte = fim != null && fim.isBefore(disponivel) ? fim : disponivel;
        return new PeriodoAbsenteismoDTO(inicio, fim, corte, fim != null && corte.isBefore(fim));
    }

    public static PeriodoAbsenteismoDTO apurar(LocalDate inicio, LocalDate fim, LocalDate corteSolicitado) {
        return apurar(inicio, fim, corteSolicitado, Clock.system(RelogioSistema.ZONA));
    }

    /** A tela mensal só aceita um corte da competência, ou a fotografia vazia do primeiro dia. */
    public static PeriodoAbsenteismoDTO competenciaOperacional(YearMonth competencia, LocalDate corte, Clock relogio) {
        YearMonth mesLocal = YearMonth.from(LocalDate.now(relogio.withZone(RelogioSistema.ZONA)));
        if (competencia.isAfter(mesLocal))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Não há apuração para competência futura.");
        LocalDate inicio = competencia.atDay(1);
        LocalDate fim = competencia.atEndOfMonth();
        boolean fotoInicialSemDias = competencia.equals(mesLocal) && inicio.minusDays(1).equals(corte);
        if (corte != null && (corte.isAfter(fim) || corte.isBefore(inicio) && !fotoInicialSemDias))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "O corte não pertence à competência consultada.");
        return apurar(inicio, fim, corte, relogio);
    }

    public CoberturaAbsenteismoDTO cobertura(long previstos, long lancados) {
        if (previstos < 0 || lancados < 0 || lancados > previstos)
            throw new IllegalArgumentException("Cobertura de dias previstos inconsistente.");
        long pendentes = previstos - lancados;
        Double percentual = previstos == 0 ? null : Math.round((10000.0 * lancados) / previstos) / 100.0;
        return new CoberturaAbsenteismoDTO(previstos, lancados, pendentes, percentual, periodoParcial || pendentes > 0);
    }

    public boolean temDiasApurados() { return !dataCorte.isBefore(inicio); }
}
