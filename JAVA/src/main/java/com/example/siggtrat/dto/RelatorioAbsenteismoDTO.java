package com.example.siggtrat.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;

public record RelatorioAbsenteismoDTO(
        Long empregadoId,
        String nome,
        String cargo,
        String lotacao,
        String turno,
        int faltas,
        int atestados,
        int dsrPerdido,
        int spells,
        @JsonInclude(JsonInclude.Include.ALWAYS) Double taxaIndividual,
        double disrupcao,
        int diasTrabalhaveis,
        int minutosPrevistos,
        int diasComLancamento,
        @JsonIgnore String identidadeContratoDocumento
) {
    public RelatorioAbsenteismoDTO(Long empregadoId, String nome, String cargo, String lotacao, String turno,
            int faltas, int atestados, int dsrPerdido, int spells, Double taxaIndividual, double disrupcao,
            int diasTrabalhaveis, int minutosPrevistos, int diasComLancamento) {
        this(empregadoId, nome, cargo, lotacao, turno, faltas, atestados, dsrPerdido, spells, taxaIndividual,
                disrupcao, diasTrabalhaveis, minutosPrevistos, diasComLancamento, null);
    }

    public RelatorioAbsenteismoDTO comIdentidadeContratoDocumento(String identidade) {
        return new RelatorioAbsenteismoDTO(empregadoId, nome, cargo, lotacao, turno, faltas, atestados, dsrPerdido,
                spells, taxaIndividual, disrupcao, diasTrabalhaveis, minutosPrevistos, diasComLancamento, identidade);
    }

    public RelatorioAbsenteismoDTO {
        if (diasTrabalhaveis == 0) taxaIndividual = null;
    }
}
