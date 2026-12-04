package com.example.siggtrat.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** Contrato da Presidência: não inclui identificadores de contratos, pessoas ou ocorrências. */
public record PainelExecutivoDTO(
        PeriodoAbsenteismoDTO periodo,
        String uf,
        LocalDateTime geradoEm,
        boolean provisorio,
        Indicadores total,
        List<PorEstado> estados,
        List<PorDia> evolucao
) {
    public record Indicadores(
            long diasPrevistos,
            long diasComLancamento,
            long pendencias,
            long presencas,
            long presencasParciais,
            long ausencias,
            long minutosFisicos,
            long minutosPagaveis,
            Double cobertura,
            Double absenteismo
    ) {}

    /** UF nula representa alocação elegível sem UF histórica comprovada. */
    public record PorEstado(String uf, Indicadores indicadores) {}
    public record PorDia(LocalDate data, Indicadores indicadores) {}
}
