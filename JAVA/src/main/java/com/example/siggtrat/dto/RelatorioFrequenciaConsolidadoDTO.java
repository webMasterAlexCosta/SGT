package com.example.siggtrat.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public record RelatorioFrequenciaConsolidadoDTO(
        boolean completo,
        String calculoVersao,
        LocalDate inicio,
        LocalDate fim,
        List<Long> contratos,
        List<Linha> registros,
        Totais totais,
        AvisoRevisaoRelatorioDTO revisao,
        @JsonInclude(JsonInclude.Include.NON_NULL) PeriodoFrequenciaDTO periodo
) {
    public RelatorioFrequenciaConsolidadoDTO(boolean completo, String calculoVersao,
                                             LocalDate inicio, LocalDate fim, List<Long> contratos,
                                             List<Linha> registros, Totais totais, AvisoRevisaoRelatorioDTO revisao) {
        this(completo, calculoVersao, inicio, fim, contratos, registros, totais, revisao, null);
    }

    public RelatorioFrequenciaConsolidadoDTO paraConsulta(PeriodoFrequenciaDTO apuracao) {
        return new RelatorioFrequenciaConsolidadoDTO(completo, calculoVersao, inicio, fim,
                contratos, registros.stream().map(Linha::comContratoIdentificado).toList(),
                totais, revisao, apuracao);
    }

    public RelatorioFrequenciaConsolidadoDTO(boolean completo, String calculoVersao,
                                             LocalDate inicio, LocalDate fim, List<Long> contratos,
                                             List<Linha> registros, Totais totais) {
        this(completo, calculoVersao, inicio, fim, contratos, registros, totais,
                AvisoRevisaoRelatorioDTO.definitivo());
    }
    public record Linha(
            String chaveAlocacao,
            Long empregadoId,
            String nome,
            Long contratoId,
            String contrato,
            Long lotacaoId,
            String lotacao,
            Long jornadaId,
            String turno,
            Long cargoId,
            String cargo,
            Map<String, Dia> diario,
            Totais totais,
            @JsonIgnore List<String> vinculosDocumento,
            @JsonIgnore String identidadeContratoDocumento
    ) {
        public Linha(String chaveAlocacao, Long empregadoId, String nome, Long contratoId, String contrato,
                     Long lotacaoId, String lotacao, Long jornadaId, String turno, Long cargoId, String cargo,
                     Map<String, Dia> diario, Totais totais) {
            this(chaveAlocacao, empregadoId, nome, contratoId, contrato, lotacaoId, lotacao, jornadaId,
                    turno, cargoId, cargo, diario, totais, List.of(), null);
        }

        public Linha(String chaveAlocacao, Long empregadoId, String nome, Long contratoId, String contrato,
                     Long lotacaoId, String lotacao, Long jornadaId, String turno, Long cargoId, String cargo,
                     Map<String, Dia> diario, Totais totais, List<String> vinculosDocumento) {
            this(chaveAlocacao, empregadoId, nome, contratoId, contrato, lotacaoId, lotacao, jornadaId,
                    turno, cargoId, cargo, diario, totais, vinculosDocumento, null);
        }

        public Linha comContratoIdentificado() {
            if (identidadeContratoDocumento == null) return this;
            return new Linha(chaveAlocacao, empregadoId, nome, contratoId, identidadeContratoDocumento, lotacaoId,
                    lotacao, jornadaId, turno, cargoId, cargo, diario, totais, vinculosDocumento,
                    identidadeContratoDocumento);
        }

        public Linha comDocumento(List<String> vinculos, String identidadeContrato) {
            return new Linha(chaveAlocacao, empregadoId, nome, contratoId, contrato, lotacaoId, lotacao,
                    jornadaId, turno, cargoId, cargo, diario, totais, List.copyOf(vinculos), identidadeContrato);
        }
    }

    public record Dia(
            LocalDate data,
            boolean diaTrabalho,
            int minutosPrevistos,
            boolean lancado,
            String status,
            String entrada1,
            String saida1,
            String entrada2,
            String saida2,
            int minutosFisicos,
            int minutosNoturnosReais,
            int minutosNoturnosReduzidos,
            int minutosAdicionais,
            int minutosPagaveis,
            String calculoVersao,
            boolean ocorrenciaSobreposta,
            @JsonInclude(JsonInclude.Include.NON_NULL) Boolean folgaRemuneradaAprovada
    ) {
        public Dia(LocalDate data, boolean diaTrabalho, int minutosPrevistos, boolean lancado, String status,
                   String entrada1, String saida1, String entrada2, String saida2, int minutosFisicos,
                   int minutosNoturnosReais, int minutosNoturnosReduzidos, int minutosAdicionais,
                   int minutosPagaveis, String calculoVersao, boolean ocorrenciaSobreposta) {
            this(data, diaTrabalho, minutosPrevistos, lancado, status, entrada1, saida1, entrada2, saida2,
                    minutosFisicos, minutosNoturnosReais, minutosNoturnosReduzidos, minutosAdicionais,
                    minutosPagaveis, calculoVersao, ocorrenciaSobreposta, null);
        }
    }

    public record Totais(
            int diasTrabalhaveis,
            int diasLancados,
            int presencas,
            int presencasParciais,
            int faltas,
            int atestados,
            int descansos,
            int semLancamento,
            int minutosPrevistos,
            int minutosFisicos,
            int minutosNoturnosReais,
            int minutosNoturnosReduzidos,
            int minutosAdicionais,
            int minutosPagaveis
    ) {}
}
