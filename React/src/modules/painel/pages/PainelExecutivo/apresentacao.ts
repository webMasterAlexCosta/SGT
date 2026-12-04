import type { IndicadoresExecutivos, PainelExecutivoDTO } from '../../../../contracts/painel-executivo';

export const estadosBrasil = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ').sort();
const percentual = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export const dataBr = (iso: string): string => {
  const [ano, mes, dia] = iso.slice(0, 10).split('-');
  return dia && mes && ano ? [dia, mes, ano].join('/') : 'Indisponível';
};
export const dataHoraBr = (valor: string): string => [dataBr(valor), valor.slice(11, 19)].filter(Boolean).join(' ');
export const ufBr = (uf: string | null): string => uf ?? 'UF não comprovada';
export const escopo = (uf: string | null): string => uf ? 'Estado: ' + uf : 'Brasil';
export const formatoPercentual = (n: number | null): string => n === null ? 'Sem base' : percentual.format(n) + '%';
export const formatoHoras = (minutos: number): string => Math.trunc(minutos / 60) + 'h' + String(minutos % 60).padStart(2, '0');
export const periodoEfetivo = (dados: PainelExecutivoDTO): string =>
  dados.periodo.dataCorte < dados.periodo.inicio ? 'Nenhum dia completo no período' :
    dataBr(dados.periodo.inicio) + ' a ' + dataBr(dados.periodo.dataCorte);
export const notaUnidade = 'Dias previstos são pessoa × dia: duas pessoas previstas no mesmo dia contam dois. Presenças e ausências são registros, não pessoas únicas.';
export const notaAbsenteismo = 'Absenteísmo = (faltas + atestados) ÷ dias de trabalho previstos até o corte. Sem dias previstos, a taxa não se aplica.';
export const notaCobertura = 'Cobertura = dias previstos com lançamento válido ÷ dias previstos. Um lançamento pendente não é uma falta.';
export const notaCorte = 'A apuração não inclui o dia em andamento em Brasília. Dados provisórios podem mudar após novos lançamentos.';
type ColunaExecutiva = { campo: keyof IndicadoresExecutivos; rotulo: string; formato: 'inteiro' | 'percentual' | 'horas' };
export const colunas: readonly ColunaExecutiva[] = [
  { campo: 'diasPrevistos', rotulo: 'Dias previstos', formato: 'inteiro' },
  { campo: 'diasComLancamento', rotulo: 'Com lançamento', formato: 'inteiro' },
  { campo: 'pendencias', rotulo: 'Pendentes', formato: 'inteiro' },
  { campo: 'presencas', rotulo: 'Presenças integrais', formato: 'inteiro' },
  { campo: 'presencasParciais', rotulo: 'Presenças parciais', formato: 'inteiro' },
  { campo: 'ausencias', rotulo: 'Ausências', formato: 'inteiro' },
  { campo: 'minutosFisicos', rotulo: 'Horas físicas', formato: 'horas' },
  { campo: 'minutosPagaveis', rotulo: 'Horas pagáveis', formato: 'horas' },
  { campo: 'cobertura', rotulo: 'Cobertura', formato: 'percentual' },
  { campo: 'absenteismo', rotulo: 'Absenteísmo', formato: 'percentual' },
];
export const mostrarMedida = (valor: number | null, formato: ColunaExecutiva['formato']): string =>
  valor === null ? 'Sem base' : formato === 'percentual' ? formatoPercentual(valor)
    : formato === 'horas' ? formatoHoras(valor) : inteiro.format(valor);

export interface LinhaExecutiva { rotulo: string; valores: IndicadoresExecutivos; }
export interface SecaoExecutiva { titulo: string; linhas: LinhaExecutiva[]; }
export const secoesDoRelatorio = (dados: PainelExecutivoDTO): SecaoExecutiva[] => [
  { titulo: 'Total do recorte', linhas: [{ rotulo: escopo(dados.uf), valores: dados.total }] },
  { titulo: 'Resumo por estado', linhas: dados.estados.map(l => ({ rotulo: ufBr(l.uf), valores: l.indicadores })) },
  { titulo: 'Evolução diária', linhas: dados.evolucao.map(l => ({ rotulo: dataBr(l.data), valores: l.indicadores })) },
];
export const contextoRelatorio = (dados: PainelExecutivoDTO): Array<[string, string]> => [
  ['Abrangência', escopo(dados.uf)],
  ['Período solicitado', dataBr(dados.periodo.inicio) + ' a ' + dataBr(dados.periodo.fim)],
  ['Período apurado', periodoEfetivo(dados)],
  ['Data de corte', dataBr(dados.periodo.dataCorte) + ' (inclusive, horário de Brasília)'],
  ['Situação da apuração', dados.provisorio ? 'Provisória' : 'Período completo, sem pendências de lançamento'],
  ['Consulta gerada em', dataHoraBr(dados.geradoEm) + ' (Brasília)'],
];
