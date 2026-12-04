/** Contrato somente agregado. IDs de pessoas/contratos e linhas nominais não pertencem a esta resposta. */
export interface IndicadoresExecutivos {
  readonly diasPrevistos: number;
  readonly diasComLancamento: number;
  readonly pendencias: number;
  readonly presencas: number;
  readonly presencasParciais: number;
  readonly ausencias: number;
  readonly minutosFisicos: number;
  readonly minutosPagaveis: number;
  /** Percentual em pontos de 0 a 100; null indica ausência de denominador comprovado. */
  readonly cobertura: number | null;
  readonly absenteismo: number | null;
}
export interface RecorteExecutivo {
  readonly competencia: string;
  readonly dataCorte?: string;
  readonly uf?: string;
}
export interface PainelExecutivoDTO {
  readonly periodo: {
    readonly inicio: string;
    readonly fim: string;
    readonly dataCorte: string;
    readonly periodoParcial: boolean;
  };
  readonly uf: string | null;
  readonly geradoEm: string;
  readonly provisorio: boolean;
  readonly total: IndicadoresExecutivos;
  readonly estados: ReadonlyArray<{ readonly uf: string | null; readonly indicadores: IndicadoresExecutivos }>;
  readonly evolucao: ReadonlyArray<{ readonly data: string; readonly indicadores: IndicadoresExecutivos }>;
}
