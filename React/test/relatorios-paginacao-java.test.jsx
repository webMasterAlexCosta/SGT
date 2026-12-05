// Reprodução dos limites do Java congelado: mínimo 25/máximo 500 e paginação
// por colaborador, com várias linhas temporais possíveis para a mesma pessoa.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const { requisitar, iniciarExportacao } = vi.hoisted(() => ({ requisitar: vi.fn(), iniciarExportacao: vi.fn() }));
vi.mock('../src/core/http.ts', () => ({ requisitar, extrairLista: value => Array.isArray(value) ? value : value?.content || [] }));
vi.mock('../src/core/events.ts', () => ({ notificar: vi.fn() }));
vi.mock('../src/core/exportacao/context.tsx', () => ({ useExportacaoRelatorio: () => ({ iniciarExportacao }) }));
vi.mock('recharts', () => Object.fromEntries(['PieChart', 'Pie', 'Cell', 'BarChart', 'Bar', 'XAxis', 'YAxis', 'CartesianGrid', 'Tooltip', 'Legend', 'ResponsiveContainer', 'LabelList'].map(name => [name, () => null])));

import { PaginaRelatorioFrequencia } from '../src/modules/rh/pages/PaginaRelatorioFrequencia/index.tsx';
import { PaginaRelatorioAbsenteismo } from '../src/modules/rh/pages/PaginaRelatorioAbsenteismo/index.tsx';

let totalColaboradores;
let contextosDoPrimeiro;
let nomeAusente;
let periodoAbs;
let coberturaAbs;
let periodoFrequencia;
let contratosHomonimos;
let diarioFrequencia;
let resumoAbsenteismo;
const paginarComoJava = params => {
  const tamanho = Math.min(Math.max(Number(params.size ?? 100), 25), 500);
  const totalPaginas = Math.ceil(totalColaboradores / tamanho);
  const pagina = totalPaginas ? Math.min(Math.max(0, Number(params.page || 0)), totalPaginas - 1) : 0;
  const ids = Array.from({ length: totalColaboradores }, (_, index) => index + 1).slice(pagina * tamanho, (pagina + 1) * tamanho);
  return { ids, pagina, tamanho, totalColaboradores, totalPaginas, primeira: pagina === 0, ultima: !totalPaginas || pagina + 1 >= totalPaginas };
};
const linhasPrincipais = () => [...screen.getAllByRole('table')[0].tBodies[0].children];

beforeEach(() => {
  totalColaboradores = 31;
  contextosDoPrimeiro = 1;
  nomeAusente = false;
  periodoAbs = null;
  coberturaAbs = null;
  periodoFrequencia = null;
  contratosHomonimos = false;
  diarioFrequencia = {};
  resumoAbsenteismo = null;
  iniciarExportacao.mockReset().mockResolvedValue({ id: 'job-sintetico' });
  requisitar.mockReset().mockImplementation(async ({ url, params = {} }) => {
    if (url === '/relatorios/filtros') return {
      contratos: [
        { id: 1, numeroContrato: contratosHomonimos ? 'LAB-IGUAL' : 'ATIVO-01', anoContrato: 2026, descricao: contratosHomonimos ? 'Serviço comum' : 'Contrato ativo', ativo: true },
        { id: 2, numeroContrato: contratosHomonimos ? 'LAB-IGUAL' : 'HISTORICO-02', anoContrato: 2027, descricao: contratosHomonimos ? 'Serviço comum' : 'Contrato histórico autorizado', ativo: false },
      ], lotacoes: [], turnos: [],
    };
    if (url === '/relatorios/frequencia-consolidada/paginada') {
      const { ids, ...pagina } = paginarComoJava(params);
      if (periodoFrequencia?.semDiasConcluidos) return {
        ...pagina, completo: true, inicio: params.inicio, fim: params.fim,
        periodo: periodoFrequencia, registros: [], totalColaboradores: 0, totalPaginas: 0, ultima: true,
      };
      return {
        ...pagina, completo: true, inicio: params.inicio, fim: periodoFrequencia?.dataCorte ?? params.fim,
        periodo: periodoFrequencia,
        registros: ids.flatMap(id => Array.from({ length: id === 1 ? contextosDoPrimeiro : 1 }, (_, context) => ({
          empregadoId: id, chaveAlocacao: `${id}-contexto-${context}`, nome: nomeAusente ? null : `Pessoa ${id}`,
          cargo: `Cargo ${id}`, lotacao: id === 1 && contextosDoPrimeiro > 1 ? `Lotação histórica ${context + 1}` : `Lotação ${id}`,
          contrato: `Contrato do contexto ${context + 1}`, turno: 'Diurno', diario: diarioFrequencia, totais: {},
        }))),
      };
    }
    if (url === '/relatorios/absenteismo/paginado') {
      const { ids, ...pagina } = paginarComoJava(params);
      return { ...pagina, periodo: periodoAbs, registros: ids.flatMap(id => Array.from({ length: id === 1 ? contextosDoPrimeiro : 1 }, (_, contexto) => ({
        empregadoId: id, nome: nomeAusente ? null : `Pessoa ${id}`,
        cargo: id === 1 && contextosDoPrimeiro > 1 ? `Cargo histórico ${contexto + 1}` : `Cargo ${id}`,
        lotacao: 'Lotação', turno: 'Diurno', diasTrabalhaveis: id === 1 && contexto > 0 ? 0 : 20,
        faltas: 0, atestados: 0, dsrPerdido: 0, taxaIndividual: 0, disrupcao: 0,
      }))) };
    }
    if (url === '/relatorios/absenteismo/resumo') return { totalColaboradores, diasTrabalhaveis: totalColaboradores * 20, taxaGeral: 0, maioresTaxas: [], periodo: periodoAbs, cobertura: coberturaAbs, ...resumoAbsenteismo };
    throw new Error(`Consulta não prevista pela reprodução: ${url}`);
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Filtros históricos autorizados pelo Java', () => {
  it('oferece o contrato inativo no relatório mensal e o envia como filtro', async () => {
    render(<PaginaRelatorioFrequencia />);
    await waitFor(() => expect(requisitar).toHaveBeenCalledWith(expect.objectContaining({ url: '/relatorios/filtros' })));
    fireEvent.click(screen.getByRole('button', { name: /Todos os contratos/i }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /Contrato histórico autorizado/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Relatório' }));
    await screen.findByText('Pessoa 1');
    expect(requisitar).toHaveBeenCalledWith(expect.objectContaining({ url: '/relatorios/frequencia-consolidada/paginada', params: expect.objectContaining({ contratoIds: ['2'] }) }));
  });

  it('distingue exercícios com número e descrição iguais e mantém a seleção fechada', async () => {
    contratosHomonimos = true;
    render(<PaginaRelatorioFrequencia />);
    fireEvent.click(screen.getByRole('button', { name: /Todos os contratos/ }));
    const ativo = await screen.findByRole('checkbox', { name: 'LAB-IGUAL/2026 · Serviço comum' });
    const antigo = screen.getByRole('checkbox', { name: 'LAB-IGUAL/2027 · Serviço comum' });
    fireEvent.click(ativo);
    fireEvent.click(antigo);
    const seletor = screen.getByRole('button', { name: 'LAB-IGUAL/2026 · Serviço comum, LAB-IGUAL/2027 · Serviço comum' });
    fireEvent.click(seletor);
    expect(seletor).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Relatório' }));
    await screen.findByText('Pessoa 1');
    expect(requisitar).toHaveBeenCalledWith(expect.objectContaining({
      url: '/relatorios/frequencia-consolidada/paginada', params: expect.objectContaining({ contratoIds: ['1', '2'] }),
    }));
    fireEvent.click(screen.getByRole('button', { name: /XLSX/ }));
    expect(iniciarExportacao).toHaveBeenCalledWith(expect.objectContaining({
      formato: 'XLSX', parametros: expect.objectContaining({ contratoIds: ['1', '2'] }),
    }));
  });

  it('mantém os IDs quando o absenteísmo consulta dois exercícios do mesmo número', async () => {
    contratosHomonimos = true;
    render(<PaginaRelatorioAbsenteismo />);
    const maisAntigo = await screen.findByRole('option', { name: 'LAB-IGUAL/2026 · Serviço comum' });
    const maisRecente = screen.getByRole('option', { name: 'LAB-IGUAL/2027 · Serviço comum' });
    expect(maisAntigo).toHaveValue('1');
    expect(maisRecente).toHaveValue('2');
    const seletor = screen.getByLabelText('Contrato', { exact: true });
    for (const id of ['1', '2']) {
      fireEvent.change(seletor, { target: { value: id } });
      fireEvent.click(screen.getByRole('button', { name: 'CALCULAR' }));
      await screen.findByText('Pessoa 1');
      expect(seletor).toHaveValue(id);
      expect(requisitar).toHaveBeenCalledWith(expect.objectContaining({
        url: '/relatorios/absenteismo/paginado', params: expect.objectContaining({ contratoId: id }),
      }));
      fireEvent.click(screen.getByRole('button', { name: /Excel/ }));
      expect(iniciarExportacao).toHaveBeenCalledWith(expect.objectContaining({
        formato: 'XLSX', parametros: expect.objectContaining({ contratoId: id }),
      }));
    }
  });

  it('consulta o catálogo da competência de absenteísmo e mantém a mesma seleção por ID', async () => {
    vi.setSystemTime(new Date('2026-01-08T16:00:00Z'));
    const previa = requisitar.getMockImplementation();
    const janeiro = '731/2024 (01/01/2026 a 04/01/2026) | 842/2026 (05/01/2026 a 07/01/2026)';
    requisitar.mockImplementation(config => {
      if (config.url !== '/relatorios/filtros') return previa(config);
      return Promise.resolve({
        contratos: [{ id: 1, identificacaoTemporal: config.params.inicio === '2026-01-01' ? janeiro : '731/2024' }],
        lotacoes: [], turnos: [],
      });
    });
    render(<PaginaRelatorioAbsenteismo />);
    const seletor = screen.getByLabelText('Contrato', { exact: true });
    await screen.findByRole('option', { name: janeiro });
    fireEvent.change(seletor, { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Ano da competência'), { target: { value: '2025' } });
    fireEvent.change(screen.getByLabelText('Competência', { exact: true }), { target: { value: '12' } });
    expect(await screen.findByRole('option', { name: '731/2024', selected: true })).toHaveValue('1');
    await waitFor(() => expect(requisitar).toHaveBeenCalledWith(expect.objectContaining({
      url: '/relatorios/filtros', params: { inicio: '2025-12-01', fim: '2025-12-31' },
    })));
    expect(requisitar).toHaveBeenCalledWith(expect.objectContaining({
      url: '/relatorios/filtros', params: { inicio: '2026-01-01', fim: '2026-01-31' },
    }));
  });

  it('oferece o contrato inativo no absenteísmo e o envia como filtro', async () => {
    render(<PaginaRelatorioAbsenteismo />);
    await screen.findByRole('option', { name: /HISTORICO-02/ });
    fireEvent.change(screen.getByLabelText('Contrato', { exact: true }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'CALCULAR' }));
    await screen.findByText('Pessoa 1');
    expect(requisitar).toHaveBeenCalledWith(expect.objectContaining({ url: '/relatorios/absenteismo/paginado', params: expect.objectContaining({ contratoId: '2' }) }));
  });
});

describe('Corte oficial em Brasília', () => {
  it('usa ontem como padrão e fixa o corte do servidor nas páginas e nos downloads', async () => {
    vi.setSystemTime(new Date('2026-12-05T02:59:59Z'));
    periodoFrequencia = { inicio: '2026-12-01', fim: '2026-12-31', dataCorte: '2026-12-03', semDiasConcluidos: false, periodoParcial: true };
    diarioFrequencia = { '2026-12-02': { status: 'SEM_LANCAMENTO' }, '2026-12-03': { status: 'FALTA' } };
    render(<PaginaRelatorioFrequencia />);
    expect(screen.getByLabelText('Fim')).toHaveValue('2026-12-03');
    fireEvent.change(screen.getByLabelText('Fim'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Relatório' }));
    await screen.findByText('Pessoa 1');
    expect(screen.getByRole('status')).toHaveTextContent('Apuração oficial até 03/12/2026 (Brasília).');
    expect(screen.getByRole('status')).toHaveTextContent('Período parcial solicitado de 01/12/2026 a 31/12/2026.');
    const linha = within(linhasPrincipais()[0]);
    expect(linha.getByTitle('Sem alocação na data')).toHaveTextContent('NA');
    expect(linha.getByTitle('Pendente de lançamento')).toHaveTextContent('SL');
    expect(linha.getByTitle('Falta Injustificada')).toHaveTextContent('F');
    expect(screen.getByText('Sem alocação na data')).toBeVisible();
    expect(screen.getByText('Pendente de lançamento')).toBeVisible();
    const consultas = () => requisitar.mock.calls.filter(([r]) => r.url.endsWith('/paginada'));
    expect(consultas().at(-1)[0].params).not.toHaveProperty('dataCorte');
    const colunas = screen.getAllByRole('columnheader');
    expect(colunas.some(coluna => coluna.textContent.includes('04'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
    await screen.findByText('Pessoa 6');
    const esperado = { inicio: '2026-12-01', fim: '2026-12-31', dataCorte: '2026-12-03' };
    expect(consultas().at(-1)[0].params).toMatchObject(esperado);
    for (const [formato, botao] of [['PDF', /PDF/i], ['XLSX', /XLSX/i]]) {
      fireEvent.click(screen.getByRole('button', { name: botao }));
      expect(iniciarExportacao).toHaveBeenCalledWith(expect.objectContaining({
        formato, parametros: expect.objectContaining(esperado),
      }));
    }
  });

  it('abre no mês corrente sem intervalo invertido em 1º de janeiro', async () => {
    vi.setSystemTime(new Date('2026-01-01T04:12:00Z'));
    periodoFrequencia = { inicio: '2026-01-01', fim: '2026-01-01', dataCorte: null, semDiasConcluidos: true, periodoParcial: true };
    render(<PaginaRelatorioFrequencia />);
    expect(screen.getByLabelText('Início')).toHaveValue('2026-01-01');
    expect(screen.getByLabelText('Fim')).toHaveValue('2026-01-01');
    expect(screen.getByRole('status')).toHaveTextContent('Sem base');
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Relatório' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gerar Relatório' })).toBeEnabled());
    expect(screen.getByRole('status')).toHaveTextContent('nenhum dia concluído');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(iniciarExportacao).not.toHaveBeenCalled();
  });
});

describe('Taxa geral de absenteísmo', () => {
  it.each([
    { dias: 0, taxa: null, valor: '—', mensagem: /Sem dias previstos/ },
    { dias: 0, taxa: 0, valor: '—', mensagem: /Sem dias previstos/ },
    { dias: 1, taxa: 0, valor: '0%', mensagem: /dentro da meta/ },
    { dias: 1, taxa: null, valor: '—', mensagem: /Taxa indisponível/ },
  ])('trata a taxa $taxa com $dias dias previstos', async ({ dias, taxa, valor, mensagem }) => {
    resumoAbsenteismo = { diasTrabalhaveis: dias, taxaGeral: taxa };
    render(<PaginaRelatorioAbsenteismo />);
    fireEvent.click(screen.getByRole('button', { name: 'CALCULAR' }));
    const titulo = await screen.findByText('Taxa de Absenteísmo', { exact: true });
    const cartao = within(titulo.parentElement.parentElement);
    expect(await cartao.findByText(mensagem)).toBeVisible();
    expect(cartao.getByRole('heading', { name: valor })).toBeVisible();
  });
});

describe('Páginas visuais de cinco sobre os blocos Java de vinte e cinco', () => {
  for (const kind of ['frequencia', 'absenteismo']) {
    it(`${kind}: navega pelos 31 colaboradores sem perder a cauda ou repetir IDs`, async () => {
      render(kind === 'frequencia' ? <PaginaRelatorioFrequencia /> : <PaginaRelatorioAbsenteismo />);
      fireEvent.click(screen.getByRole('button', { name: kind === 'frequencia' ? 'Gerar Relatório' : 'CALCULAR' }));
      await screen.findByText('Pessoa 1');
      expect(screen.getByLabelText(/por página/)).toHaveValue('5');
      const vistos = [];
      for (let pagina = 0; pagina < 7; pagina += 1) {
        const primeiraPessoa = pagina * 5 + 1;
        await screen.findByText(`Pessoa ${primeiraPessoa}`);
        const rows = linhasPrincipais();
        expect(rows).toHaveLength(pagina === 6 ? 1 : 5);
        const ids = rows.map(row => Number(row.textContent.match(/Pessoa (\d+)/)[1]));
        expect(ids).toEqual(Array.from({ length: pagina === 6 ? 1 : 5 }, (_, index) => primeiraPessoa + index));
        vistos.push(...ids);
        if (pagina < 6) fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
      }
      expect(vistos).toEqual(Array.from({ length: 31 }, (_, index) => index + 1));
      expect(screen.getByRole('button', { name: /Próxima/ })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: /Anterior/ }));
      await screen.findByText('Pessoa 26');
      expect(linhasPrincipais()).toHaveLength(5);
      const requests = requisitar.mock.calls.map(([request]) => request).filter(request => request.url.endsWith(kind === 'frequencia' ? '/frequencia-consolidada/paginada' : '/absenteismo/paginado'));
      expect(requests.some(request => request.params.page === 1 && request.params.size === 25)).toBe(true);
      expect(requests.every(request => request.params.size === 25)).toBe(true);
    });
  }

  it('mudar o tamanho visual volta à primeira página e conserva o total oficial', async () => {
    render(<PaginaRelatorioFrequencia />);
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Relatório' }));
    await screen.findByText('Pessoa 1');
    expect(linhasPrincipais()).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
    await screen.findByText('Pessoa 6');
    fireEvent.change(screen.getByLabelText(/por página/), { target: { value: '25' } });
    await screen.findByText('Pessoa 1');
    expect(linhasPrincipais()).toHaveLength(25);
    expect(screen.getByRole('button', { name: /Anterior/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
    await screen.findByText('Pessoa 31');
    expect(linhasPrincipais()).toHaveLength(6);
    expect(screen.getByRole('button', { name: /Próxima/ })).toBeDisabled();
  });

  it('mantém cinco linhas principais e todos os contextos temporais do colaborador nos detalhes', async () => {
    totalColaboradores = 6;
    contextosDoPrimeiro = 6;
    render(<PaginaRelatorioFrequencia />);
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Relatório' }));
    await screen.findByText('Pessoa 5');
    expect(linhasPrincipais()).toHaveLength(5);
    const details = linhasPrincipais()[0].querySelector('details');
    expect(details).toBeInTheDocument();
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')).toHaveTextContent('6 contextos históricos');
    fireEvent.click(details.querySelector('summary'));
    await waitFor(() => expect(details.open).toBe(true));
    for (let context = 1; context <= 6; context += 1) expect(screen.getByText(`Lotação histórica ${context}`)).toBeVisible();
    expect(screen.getByText(/colaborador\(es\) encontrados/)).toHaveTextContent('6');
    fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
    await screen.findByText('Pessoa 6');
    expect(linhasPrincipais()).toHaveLength(1);
    expect(screen.queryByText('Lotação histórica 6')).not.toBeInTheDocument();
  });

  it.each([1, 2])('explica nome ausente sem inventar identidade em %s contexto(s)', async contextos => {
    totalColaboradores = 1;
    contextosDoPrimeiro = contextos;
    nomeAusente = true;
    render(<PaginaRelatorioFrequencia />);
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Relatório' }));
    await screen.findAllByText('Nome não informado no relatório');
    if (contextos > 1) {
      const detalhes = screen.getByRole('table', { name: 'Relatório de frequência por colaborador' }).querySelector('details');
      fireEvent.click(detalhes.querySelector('summary'));
      await waitFor(() => expect(detalhes.open).toBe(true));
      expect(screen.getByRole('table', { name: 'Contextos históricos — nome não informado no relatório' })).toBeInTheDocument();
    }
    expect(screen.queryByText('Pessoa 1')).not.toBeInTheDocument();
  });

  it('absenteísmo: explica cobertura provisória e preserva o mesmo corte, cada alocação e a ausência de base', async () => {
    totalColaboradores = 6;
    contextosDoPrimeiro = 2;
    periodoAbs = { inicio: '2026-12-01', fim: '2026-12-31', dataCorte: '2026-12-03', periodoParcial: true };
    coberturaAbs = { diasPrevistos: 7, diasComLancamento: 6, diasPendentes: 1, percentual: 85.71, provisorio: true };
    render(<PaginaRelatorioAbsenteismo />);
    fireEvent.click(screen.getByRole('button', { name: 'CALCULAR' }));
    await screen.findByRole('heading', { name: 'Apuração provisória' });
    await screen.findByText('6 de 7 dias previstos');
    expect(screen.getByText(/1 sem lançamento/)).toHaveTextContent('Dia sem lançamento não conta como falta.');
    expect(screen.getByText('Cargo histórico 1')).toBeVisible();
    const semBase = screen.getByText('Cargo histórico 2').closest('tr');
    expect(semBase).toHaveTextContent('Sem base');
    expect(linhasPrincipais()).toHaveLength(6);
    expect(requisitar).toHaveBeenCalledWith(expect.objectContaining({ url: '/relatorios/absenteismo/resumo', params: expect.objectContaining({ dataCorte: periodoAbs.dataCorte }) }));
    fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
    await screen.findByText('Pessoa 6');
    expect(linhasPrincipais()).toHaveLength(1);
    const paginas = requisitar.mock.calls.map(([pedido]) => pedido).filter(pedido => pedido.url === '/relatorios/absenteismo/paginado');
    expect(paginas[0].params).not.toHaveProperty('dataCorte');
    expect(paginas.at(-1).params.dataCorte).toBe(periodoAbs.dataCorte);
    for (const [formato, titulo] of [['PDF', 'Exportar relatório de absenteísmo em PDF'], ['XLSX', 'Exportar relatório de absenteísmo em Excel (.xlsx)']]) {
      fireEvent.click(screen.getByTitle(titulo));
      await waitFor(() => expect(iniciarExportacao).toHaveBeenCalledWith(expect.objectContaining({
        tipo: 'absenteismo', formato, totalEstimado: 6, parametros: expect.objectContaining({ dataCorte: periodoAbs.dataCorte }),
      })));
    }
  });

  it('a exportação mensal conserva os filtros completos, sem page/size do recorte visual', async () => {
    render(<PaginaRelatorioFrequencia />);
    fireEvent.click(screen.getByRole('button', { name: 'Gerar Relatório' }));
    await screen.findByText('Pessoa 1');
    fireEvent.click(screen.getByTitle('Exportar dados em formato de planilha Excel (.xlsx)'));
    await waitFor(() => expect(iniciarExportacao).toHaveBeenCalled());
    const [request] = iniciarExportacao.mock.calls[0];
    expect(request).toEqual(expect.objectContaining({ tipo: 'frequencia', formato: 'XLSX', totalEstimado: 31 }));
    expect(request.parametros).not.toHaveProperty('page');
    expect(request.parametros).not.toHaveProperty('size');
  });
});
