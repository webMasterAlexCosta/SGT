import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IndicadoresExecutivos, PainelExecutivoDTO } from '../src/contracts/painel-executivo';
import PaginaPainelExecutivo from '../src/modules/painel/pages/PainelExecutivo';
import * as arquivos from '../src/modules/painel/pages/PainelExecutivo/exportar';
import { criarArquivoXlsx } from '../src/core/export/xlsx';
import { consultarPainelExecutivo } from '../src/services/painel/ServicoPainelExecutivo';
import { sessaoAtual } from '../src/core/security/geracaoSessao';

vi.mock('../src/services/painel/ServicoPainelExecutivo', () => ({ consultarPainelExecutivo: vi.fn() }));
vi.mock('../src/core/security/geracaoSessao', () => ({ obterGeracaoSessao: () => 7, sessaoAtual: vi.fn() }));
const base: IndicadoresExecutivos = {
  diasPrevistos: 8, diasComLancamento: 6, pendencias: 2, presencas: 2, presencasParciais: 1,
  ausencias: 3, minutosFisicos: 735, minutosPagaveis: 750, cobertura: 75, absenteismo: 37.5,
};
const semBase: IndicadoresExecutivos = {
  diasPrevistos: 0, diasComLancamento: 0, pendencias: 0, presencas: 0, presencasParciais: 0,
  ausencias: 0, minutosFisicos: 0, minutosPagaveis: 0, cobertura: null, absenteismo: null,
};
const foto: PainelExecutivoDTO = {
  periodo: { inicio: '2024-02-01', fim: '2024-02-29', dataCorte: '2024-02-05', periodoParcial: true },
  uf: null, geradoEm: '2024-02-06T14:03:02', provisorio: true, total: base,
  estados: [{ uf: 'RJ', indicadores: base }, { uf: null, indicadores: semBase }],
  evolucao: [{ data: '2024-02-01', indicadores: base }, { data: '2024-02-02', indicadores: semBase }],
};
function abrir(rota = '/painel-executivo?competencia=2024-02&dataCorte=2024-02-05') {
  return render(<MemoryRouter initialEntries={[rota]}><Routes>
    <Route path="/painel-executivo" element={<PaginaPainelExecutivo visao="painel" />} />
    <Route path="/relatorio-executivo" element={<PaginaPainelExecutivo visao="relatorio" />} />
  </Routes></MemoryRouter>);
}
beforeEach(() => { vi.mocked(sessaoAtual).mockImplementation(n => n === 7); vi.mocked(consultarPainelExecutivo).mockResolvedValue(foto); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.mocked(consultarPainelExecutivo).mockReset(); vi.mocked(sessaoAtual).mockReset(); });

describe('Presidência: uma consulta agregada, dois pontos de leitura', () => {
  it('mostra quatro indicadores, as bases e um link para o mesmo recorte, sem ações operacionais', async () => {
    abrir();
    const cards = await screen.findByLabelText('Indicadores do recorte');
    expect(cards.querySelectorAll('dt')).toHaveLength(4);
    expect(within(cards).getByText('37,50%')).toBeVisible();
    expect(within(cards).getByText('75,00%')).toBeVisible();
    expect(within(cards).getByText('12h15')).toBeVisible();
    expect(screen.getByText(/duas pessoas previstas/)).toBeVisible();
    expect(screen.getByText(/pendente não é uma falta/)).toBeVisible();
    expect(screen.getByText('Apuração provisória')).toBeVisible();
    expect(screen.getByRole('table', { name: 'Indicadores por estado' })).toHaveTextContent('UF não comprovada');
    expect(screen.getByRole('table', { name: 'Indicadores por estado' })).toHaveTextContent('Sem base');
    expect(screen.queryByRole('button', { name: /contrato|empregado|emitir/i })).not.toBeInTheDocument();
    const mais = screen.getByRole('link', { name: /Ver relatório consolidado/i });
    expect(mais).toHaveAttribute('href', '/relatorio-executivo?competencia=2024-02&dataCorte=2024-02-05');
    fireEvent.click(mais);
    await screen.findByRole('heading', { name: 'Relatório Consolidado' });
    expect(await screen.findByRole('button', { name: 'Baixar PDF' })).toBeEnabled();
    expect(screen.getByRole('table', { name: 'Total do recorte' })).toHaveTextContent('12h30');
    expect(screen.getByRole('link', { name: /Voltar ao painel executivo/ })).toHaveAttribute('href',
      '/painel-executivo?competencia=2024-02&dataCorte=2024-02-05');
  });

  it('aplica mês, corte e UF; desabilita exportações de filtros pendentes e ignora resposta cancelada', async () => {
    let completarSp: (valor: PainelExecutivoDTO) => void = () => { throw new Error('Consulta não iniciada'); };
    vi.mocked(consultarPainelExecutivo).mockResolvedValueOnce(foto)
      .mockImplementationOnce(() => new Promise(resolver => { completarSp = resolver; }))
      .mockResolvedValueOnce({ ...foto, uf: 'MG' });
    abrir('/relatorio-executivo?competencia=2024-02&dataCorte=2024-02-05');
    const baixar = await screen.findByRole('button', { name: 'Baixar XLSX' });
    fireEvent.change(screen.getByLabelText('Abrangência'), { target: { value: 'SP' } });
    expect(baixar).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
    await waitFor(() => expect(consultarPainelExecutivo).toHaveBeenCalledTimes(2));
    const segunda = vi.mocked(consultarPainelExecutivo).mock.calls[1];
    expect(segunda[0]).toEqual({ competencia: '2024-02', dataCorte: '2024-02-05', uf: 'SP' });
    fireEvent.change(screen.getByLabelText('Abrangência'), { target: { value: 'MG' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
    await waitFor(() => expect(segunda[1].aborted).toBe(true));
    await screen.findByRole('button', { name: 'Baixar XLSX' });
    completarSp({ ...foto, uf: 'SP' });
    await waitFor(() => expect(screen.getByRole('table', { name: 'Total do recorte' })).toHaveTextContent('Estado: MG'));
    expect(screen.queryByText('Estado: SP')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Voltar ao painel/ })).toHaveAttribute('href',
      '/painel-executivo?competencia=2024-02&dataCorte=2024-02-05&uf=MG');
    fireEvent.change(screen.getByLabelText('Competência'), { target: { value: '2024-03' } });
    expect(screen.getByLabelText(/Data de corte/)).toHaveValue('');
  });

  it('não amplia uma URL com corte inválido ou mensagem de erro para todo o período', async () => {
    abrir('/painel-executivo?competencia=2024-02&dataCorte=2024-03-01');
    expect(await screen.findByRole('alert')).toHaveTextContent('A data de corte deve pertencer');
    expect(consultarPainelExecutivo).not.toHaveBeenCalled();
    expect(screen.queryByText('0,00%')).not.toBeInTheDocument();
  });

  it('faz download da resposta exibida sem outra chamada e invalida o download se o recorte ou a sessão mudar', async () => {
    let confirma: (() => boolean) | undefined, terminarExportacao: ((ok: boolean) => void) | undefined;
    const baixar = vi.spyOn(arquivos, 'baixarExecutivo').mockImplementation((_f, _s, vigente) => {
      confirma = vigente;
      return new Promise<boolean>(resolver => { terminarExportacao = resolver; });
    });
    abrir('/relatorio-executivo?competencia=2024-02&dataCorte=2024-02-05');
    fireEvent.click(await screen.findByRole('button', { name: 'Baixar PDF' }));
    await waitFor(() => expect(baixar).toHaveBeenCalledTimes(1));
    expect(baixar.mock.calls[0][1]).toBe(foto);
    expect(consultarPainelExecutivo).toHaveBeenCalledTimes(1);
    expect(confirma?.()).toBe(true);
    vi.mocked(sessaoAtual).mockReturnValue(false); expect(confirma?.()).toBe(false);
    vi.mocked(sessaoAtual).mockReturnValue(true);
    fireEvent.change(screen.getByLabelText('Abrangência'), { target: { value: 'RJ' } });
    expect(confirma?.()).toBe(false); terminarExportacao?.(false);
  });

  it('não pinta taxa zero quando a competência ainda não tem nenhum dia completo', async () => {
    vi.mocked(consultarPainelExecutivo).mockResolvedValue({
      ...foto, periodo: { inicio: '2024-02-01', fim: '2024-02-29', dataCorte: '2024-01-31', periodoParcial: true },
      total: semBase, estados: [], evolucao: [],
    });
    abrir('/painel-executivo?competencia=2024-02');
    const cards = await screen.findByLabelText('Indicadores do recorte');
    expect(within(cards).getAllByText('Sem base')).toHaveLength(2);
    expect(within(cards).queryByText('0,00%')).not.toBeInTheDocument();
    expect(screen.getByText(/Nenhum dia completo no período/)).toBeVisible();
  });

  it('os bytes de PDF e XLSX reproduzem o mesmo corte, horas, taxas e falta de base da foto recebida', async () => {
    const documento = await arquivos.criarDocumentoExecutivoPdf(foto);
    const pdf = new TextDecoder('windows-1252').decode(documento.output('arraybuffer'));
    const planilha = arquivos.montarPlanilhaExecutiva(foto);
    const xlsx = new TextDecoder().decode(criarArquivoXlsx(planilha));
    for (const t of ['05/02/2024', 'Brasil', 'Sem base']) { expect(pdf).toContain(t); expect(xlsx).toContain(t); }
    expect(pdf).toContain('37,50%'); expect(pdf).toContain('12h15'); expect(pdf).toContain('12h30');
    expect(xlsx).toContain('<v>0.375</v>'); expect(xlsx).toContain('<v>' + (735 / 1440) + '</v>');
    expect(xlsx).toContain('<v>' + (750 / 1440) + '</v>'); expect(xlsx).toContain('[h]:mm');
    expect(planilha.sheets.map(s => s.name)).toEqual(['Consulta', 'Total do recorte', 'Resumo por estado', 'Evolução diária']);
    for (const arquivo of [pdf, xlsx]) expect(arquivo).not.toMatch(/matricula|nome do empregado|numero do contrato/i);
  });

  it('nega salvamento antes da geração se a condição de sessão/recorte deixou de valer', async () => {
    expect(await arquivos.baixarExecutivo('PDF', foto, () => false)).toBe(false);
    expect(await arquivos.baixarExecutivo('XLSX', foto, () => false)).toBe(false);
  });
});
