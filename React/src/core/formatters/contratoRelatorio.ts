import type { ContractOptionView } from "../../contracts/opcoes-apresentacao";

export function rotuloContratoRelatorio(contrato: ContractOptionView): string {
  const numero = contrato.numeroContrato || contrato.numero;
  const exercicio = contrato.anoContrato ?? contrato.ano;
  const identificacao = contrato.identificacaoTemporal || (numero && exercicio != null ? [numero, exercicio].join("/") : numero);
  return [identificacao, contrato.descricao || contrato.nome].filter(Boolean).join(" · ")
    || String(contrato.id ?? "Contrato");
}

export function contratosComSelecao(opcoes: ContractOptionView[], selecionados: readonly (number | string)[]): ContractOptionView[] {
  const idsVisiveis = new Set(opcoes.map(contrato => String(contrato.id)));
  const indisponiveis = selecionados.filter(id => !idsVisiveis.has(String(id))).map(id => ({
    id: Number(id), numeroContrato: null, descricao: null, ativo: null, quantidadeColaboradores: null,
    identificacaoTemporal: "Contrato #" + id + " (identificação indisponível no recorte)",
  }));
  return [...opcoes, ...indisponiveis];
}

export function periodoDoCatalogo(inicio: string, fim: string) {
  const dias = (Date.parse(fim) - Date.parse(inicio)) / 86400000;
  return dias >= 0 && dias < 366 ? { inicio, fim } : null;
}
