package com.example.siggtrat.dto;

import java.time.LocalDate;
import java.util.List;

/** Contagens de pessoa-dia e minutos físicos de uma única lotação/jornada. */
public record AcompanhamentoFrequenciaPostoDTO(
        LocalDate inicio, LocalDate fim, boolean incluiHoje, Totais totais, List<Faixa> faixas
) {
    public record Faixa(LocalDate inicio, LocalDate fim, Totais totais) {}

    public record Totais(long previstos, long lancados, long pendentes,
                         long presencas, long parciais, long faltas, long atestados, long minutosFisicos) {}
}
