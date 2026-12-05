package com.example.siggtrat.dto;

public record EmpregadoFrequenciaDTO(
        Long id,
        String nome,
        String matricula,
        String cpf,
        String lotacaoNome,
        Long lotacaoId,
        String turnoDescricao,
        Long turnoId,
        String cargoNome,
        Long vinculoContratualId
) {
    public EmpregadoFrequenciaDTO(Long id, String nome, String matricula, String cpf, String lotacaoNome,
            Long lotacaoId, String turnoDescricao, Long turnoId, String cargoNome) {
        this(id, nome, matricula, cpf, lotacaoNome, lotacaoId, turnoDescricao, turnoId, cargoNome, null);
    }
}