package com.example.siggtrat.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

public record ContratoOpcaoDTO(
        Long id,
        String numeroContrato,
        Integer anoContrato,
        String descricao,
        Boolean ativo,
        Long quantidadeColaboradores,
        @JsonInclude(JsonInclude.Include.NON_NULL) String identificacaoTemporal
) {
    public ContratoOpcaoDTO(Long id, String numeroContrato, Integer anoContrato, String descricao,
                           Boolean ativo, Long quantidadeColaboradores) {
        this(id, numeroContrato, anoContrato, descricao, ativo, quantidadeColaboradores, null);
    }
}
