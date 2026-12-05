package com.example.siggtrat.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * Indicadores nacionais/gerenciais calculados sobre toda a população filtrada,
 * sem manter todos os colaboradores simultaneamente em memória.
 */
public record RelatorioAbsenteismoResumoDTO(
        long faltas,
        long atestados,
        long dsrPerdido,
        long totalColaboradores,
        long diasTrabalhaveis,
        long alertasDisrupcao,
        @JsonInclude(JsonInclude.Include.ALWAYS) Double taxaGeral,
        List<RelatorioAbsenteismoDTO> maioresTaxas,
        AvisoRevisaoRelatorioDTO revisao,
        long diasComLancamento,
        PeriodoAbsenteismoDTO periodo,
        CoberturaAbsenteismoDTO cobertura
) {
    public RelatorioAbsenteismoResumoDTO(long faltas, long atestados, long dsrPerdido,
                                         long totalColaboradores, long diasTrabalhaveis,
                                         long alertasDisrupcao, Double taxaGeral,
                                         List<RelatorioAbsenteismoDTO> maioresTaxas) {
        this(faltas, atestados, dsrPerdido, totalColaboradores, diasTrabalhaveis,
                alertasDisrupcao, taxaGeral, maioresTaxas, AvisoRevisaoRelatorioDTO.definitivo(), 0L, null, null);
    }

    public RelatorioAbsenteismoResumoDTO {
        if (diasTrabalhaveis == 0) taxaGeral = null;
    }

    public static Double calcularTaxaGeral(long faltas, long atestados, long diasTrabalhaveis) {
        if (diasTrabalhaveis == 0) return null;
        double taxa = (faltas + atestados) * 100.0 / diasTrabalhaveis;
        return Math.round(taxa * 100.0) / 100.0;
    }

    public RelatorioAbsenteismoResumoDTO comApuracao(AvisoRevisaoRelatorioDTO aviso, long lancados, PeriodoAbsenteismoDTO periodo) {
        return new RelatorioAbsenteismoResumoDTO(faltas, atestados, dsrPerdido, totalColaboradores,
                diasTrabalhaveis, alertasDisrupcao, taxaGeral, maioresTaxas, aviso, lancados, periodo, periodo.cobertura(diasTrabalhaveis, lancados));
    }
}
