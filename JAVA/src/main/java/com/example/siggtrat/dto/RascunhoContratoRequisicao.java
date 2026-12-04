package com.example.siggtrat.dto;

import com.fasterxml.jackson.annotation.JsonValue;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;

import java.io.IOException;
import java.time.DayOfWeek;
import java.time.LocalDate;

/**
 * Campos editáveis de um rascunho. No PUT, versaoEsperada é a revisão inteira
 * recebida em ContratoDTO.version, inclusive 0. O par de jornada ausente ou nulo é
 * mantido; para apagá-lo, envie removerJornadaReduzida=true sem novos valores.
 */
public record RascunhoContratoRequisicao(
        String numeroContrato,
        Integer anoContrato,
        String descricao,
        String tipo,
        LocalDate dataInicio,
        LocalDate dataFim,
        Boolean ativo,
        Long gestaoLocalId,
        Long tipoContratacaoId,
        Long fornecedorId,
        String cnpjEmpresa,
        String razaoSocialEmpresa,
        String nomeFantasiaEmpresa,
        Integer efetivoPrevisto,
        @JsonDeserialize(using = RegraMatriculaJson.class) RegraMatricula matriculaVinculoObrigatoria,
        DayOfWeek diaSemanaReduzido,
        Integer horasDiaReduzido,
        Boolean removerJornadaReduzida,
        @JsonDeserialize(using = VersaoEsperadaJson.class) Long versaoEsperada
) {
    public static final class VersaoEsperadaJson extends JsonDeserializer<Long> {
        @Override
        public Long deserialize(JsonParser parser, DeserializationContext contexto) throws IOException {
            if (!parser.hasToken(JsonToken.VALUE_NUMBER_INT)) {
                return contexto.reportInputMismatch(Long.class, "A versão esperada deve ser um inteiro JSON.");
            }
            return parser.getLongValue();
        }
    }

    /** A chave ausente não muda a regra; null expresso volta a herdar do tipo. */
    public enum RegraMatricula {
        HERDAR(null),
        EXIGIR(true),
        NAO_EXIGIR(false);

        private final Boolean override;

        RegraMatricula(Boolean override) { this.override = override; }

        @JsonValue public Boolean valorSobreposto() { return override; }
    }

    public static final class RegraMatriculaJson extends JsonDeserializer<RegraMatricula> {
        @Override
        public RegraMatricula deserialize(JsonParser parser, DeserializationContext contexto) throws IOException {
            return switch (parser.currentToken()) {
                case VALUE_TRUE -> RegraMatricula.EXIGIR;
                case VALUE_FALSE -> RegraMatricula.NAO_EXIGIR;
                default -> contexto.reportInputMismatch(RegraMatricula.class,
                        "A regra de matrícula aceita true, false ou null.");
            };
        }

        @Override
        public RegraMatricula getNullValue(DeserializationContext contexto) { return RegraMatricula.HERDAR; }

        @Override
        public RegraMatricula getAbsentValue(DeserializationContext contexto) { return null; }
    }
}
