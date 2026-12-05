package com.example.siggtrat.dto;

import com.example.siggtrat.utilitario.RelogioSistema;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/** Intervalo civil solicitado e último dia apurado, inclusive. O corte é nulo quando não há dias concluídos. */
public record PeriodoFrequenciaDTO(LocalDate inicio, LocalDate fim, LocalDate dataCorte) {
    public PeriodoFrequenciaDTO {
        validarIntervalo(inicio, fim);
        if (dataCorte != null && (dataCorte.isBefore(inicio) || dataCorte.isAfter(fim))) {
            throw new IllegalArgumentException("A data de corte deve pertencer ao intervalo solicitado.");
        }
    }

    public static PeriodoFrequenciaDTO apurar(LocalDate inicio, LocalDate fim) {
        return apurar(inicio, fim, null, Clock.system(RelogioSistema.ZONA));
    }

    public static PeriodoFrequenciaDTO apurar(LocalDate inicio, LocalDate fim, Clock relogio) {
        return apurar(inicio, fim, null, relogio);
    }

    public static PeriodoFrequenciaDTO apurar(
            LocalDate inicio, LocalDate fim, LocalDate corteSolicitado, Clock relogio) {
        validarIntervalo(inicio, fim);
        LocalDate ultimoCompleto = RelogioSistema.ultimoDiaConcluido(relogio);
        if (corteSolicitado != null) {
            if (corteSolicitado.isBefore(inicio) || corteSolicitado.isAfter(fim)
                    || corteSolicitado.isAfter(ultimoCompleto)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "A data de corte deve ser um dia concluído em Brasília dentro do período solicitado.");
            }
            return new PeriodoFrequenciaDTO(inicio, fim, corteSolicitado);
        }
        LocalDate corte = fim.isAfter(ultimoCompleto) ? ultimoCompleto : fim;
        return new PeriodoFrequenciaDTO(inicio, fim, corte.isBefore(inicio) ? null : corte);
    }

    @JsonProperty("semDiasConcluidos")
    public boolean semDiasConcluidos() {
        return dataCorte == null;
    }

    @JsonProperty("periodoParcial")
    public boolean periodoParcial() {
        return semDiasConcluidos() || dataCorte.isBefore(fim);
    }

    public LocalDate fimDaResposta() {
        return semDiasConcluidos() ? fim : dataCorte;
    }

    public static void validarIntervalo(LocalDate inicio, LocalDate fim) {
        if (inicio == null || fim == null || inicio.isAfter(fim)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Período inválido.");
        }
        if (ChronoUnit.DAYS.between(inicio, fim) >= 366) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "O relatório aceita no máximo 366 dias.");
        }
    }
}
