package com.example.siggtrat.dto;

/** Interseção de dias previstos e registros válidos; ausência de base não é 0% nem 100%. */
public record CoberturaAbsenteismoDTO(long diasPrevistos, long diasComLancamento, long diasPendentes,
                                      Double percentual, boolean provisorio) {}
