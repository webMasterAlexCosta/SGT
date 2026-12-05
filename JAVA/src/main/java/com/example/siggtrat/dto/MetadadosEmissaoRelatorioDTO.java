package com.example.siggtrat.dto;

import com.example.siggtrat.dominio.relatorio.*;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record MetadadosEmissaoRelatorioDTO(
        Long id,
        TipoRelatorioAdministrativo tipo,
        FormatoEmissaoRelatorio formato,
        int versao,
        NaturezaEmissaoRelatorio natureza,
        EstadoEmissaoRelatorio estado,
        String situacao,
        LocalDate inicio,
        LocalDate fim,
        Instant geradoEm,
        Long usuarioId,
        String usuario,
        String perfil,
        boolean sujeitoARevisao,
        long quantidadePendencias,
        String aviso,
        String hashConteudo,
        long tamanhoConteudoBytes,
        Long emissaoAnteriorId,
        Instant superadaEm,
        CausaSuperacaoRelatorio causaSuperacao,
        String motivoSuperacao,
        Instant fonteConhecidaAte,
        @JsonInclude(JsonInclude.Include.NON_NULL) PeriodoFrequenciaDTO periodo,
        @JsonInclude(JsonInclude.Include.NON_NULL) FiltroContratos filtroContratos
) {
    public record FiltroContratos(List<Long> ids,
            @JsonInclude(JsonInclude.Include.NON_NULL) String identificacao) { }
}
