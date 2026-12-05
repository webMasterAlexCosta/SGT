package com.example.siggtrat.utilitario;

public final class UtilitarioPercentual {
    private UtilitarioPercentual() {}

    /** Denominador zero representa ausência de base. */
    public static Double percentual(long numerador, long denominador) {
        return denominador <= 0 ? null : Math.round(numerador * 10000D / denominador) / 100D;
    }
}
