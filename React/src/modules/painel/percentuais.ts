import { celulaXlsx, type SpreadsheetStyle } from "../../core/export/xlsx";

export const TEXTO_SEM_BASE = "Sem base";

export function textoPercentual(valor: number | null | undefined, casasDecimais = 2, minimoDecimais = 0) {
  return valor == null ? TEXTO_SEM_BASE : `${valor.toLocaleString("pt-BR", {
    minimumFractionDigits: minimoDecimais,
    maximumFractionDigits: casasDecimais,
  })}%`;
}

export const textoPercentualEfetivoNaTela = (valor: number | null | undefined) => textoPercentual(valor, 2, 1);

export function celulaTaxaPercentual(valor: number | null | undefined, texto: SpreadsheetStyle, taxa: SpreadsheetStyle) {
  return valor == null ? celulaXlsx(TEXTO_SEM_BASE, texto) : celulaXlsx(valor / 100, taxa);
}
