import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { fixtureVisoes } from './fixtures/painel-visoes';
import { Painel } from '../src/modules/painel/pages/index.tsx';
import { linhasVisao } from '../src/modules/painel/components/PainelGerencial/exportacao';

vi.mock('../src/modules/painel/pages/index.ts', () => ({ usePainel: () => ({
  dados: { referencia: '2026-11-11', geradoEm: '2026-11-12T08:00:00Z', periodo: { inicio: '2026-11-11', fim: '2026-11-11', dias: 1 }, escopo: { nome: 'Laboratório' } },
  atividades: [], rankingLotacoes: [], rankingCarregando: false,
  referencia: '2026-11-11', periodoDias: 1, hoje: '2026-11-12', carregando: false,
  erro: '', processamento: {}, perfil: {},
  acoes: { setReferencia: vi.fn(), setPeriodoDias: vi.fn(), recarregar: vi.fn(), navegar: vi.fn(), carregarRanking: vi.fn() },
}) }));
vi.mock('../src/modules/painel/components/PainelDesempenho', () => ({ default: () => <h1>Desempenho operacional</h1> }));
vi.mock('../src/modules/painel/components/IndicadorEfetivo/index.tsx', () => ({ IndicadorEfetivo: () => <div>Efetivo operacional</div> }));
vi.mock('../src/modules/painel/components/PainelGerencial/useVisoes', () => ({ hojeCivil: () => '2026-11-12', useVisoes: () => ({ dados: fixtureVisoes(), filtros: { granularidade: 'DIARIO', referencia: '2026-11-10', comparar: true, paginaUnidades: 0 }, opcoes: fixtureVisoes().analitico.filtros, carregando: false, erro: null, alterar: vi.fn(), limpar: vi.fn(), recarregar: vi.fn() }) }));
afterEach(cleanup);

describe('visões vigentes do painel', () => {
  it('oferece somente as visões ativas e mantém o acesso ao desempenho', async () => {
    render(<Painel onNavigate={vi.fn()} />);
    const nav = screen.getByRole('navigation', { name: 'Modo de visualização do painel' });
    expect(within(nav).getAllByRole('button').map(b => b.textContent)).toEqual(['Desempenho', 'Resumo', 'Contratos', 'Operação', 'Tudo']);
    expect(await screen.findByRole('heading', { name: 'Desempenho operacional' })).toBeTruthy();
    fireEvent.click(within(nav).getByRole('button', { name: 'Resumo', exact: true }));
    expect(await screen.findByRole('heading', { name: 'Resumo gerencial', exact: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Diário', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/governança/i)).toBeNull();
  });

  it('em Tudo preserva totais do recorte e identifica cada página de 23 unidades', () => {
    const dados = fixtureVisoes('MENSAL');
    const analitico = dados.analitico;
    const totais = { ...analitico.resumoPeriodo, registros: 21, presencas: 14, ausencias: 7 };
    const unidades = Array.from({ length: 23 }, (_, indice) => ({
      ...analitico.unidades[0], id: indice + 1, nome: `Unidade sintética ${indice + 1}`, totais,
    }));
    for (const [pagina, detalhe] of [unidades.slice(0, 20), unidades.slice(20)].entries()) {
      const linhas = linhasVisao({ ...dados, analitico: {
        ...analitico, paginaUnidades: pagina, tamanhoPagina: 20, totalUnidades: 23,
        unidades: detalhe, resumoPeriodo: totais,
      } }, 'tudo');
      expect(linhas.find(linha => linha[0] === 'Abrangência dos dados')?.[1])
        .toContain(`página ${pagina + 1} de 2 (${detalhe.length} de 23 unidades)`);
      expect(linhas.find(linha => linha[0] === 'Registros')?.[1]).toBe(21);
      expect(linhas.find(linha => linha[0] === 'Presenças')?.[1]).toBe(14);
      expect(linhas.find(linha => linha[0] === 'Ausências')?.[1]).toBe(7);
      expect(linhas.filter(linha => String(linha[0]).startsWith('Unidade sintética ')).map(linha => linha[0]))
        .toEqual(detalhe.map(unidade => unidade.nome));
    }
  });

  it('mantém integridade, comparações e auditoria em suas visões operacionais', async () => {
    render(<Painel onNavigate={vi.fn()} />);
    const nav = screen.getByRole('navigation', { name: 'Modo de visualização do painel' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Contratos', exact: true }));
    expect(await screen.findByRole('heading', { name: 'Contratos e dimensionamento', exact: true })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Saúde contratual', exact: true })).toBeTruthy();
    fireEvent.click(within(nav).getByRole('button', { name: 'Operação', exact: true }));
    expect(screen.getByRole('heading', { name: 'Operação e frequência', exact: true })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Confiabilidade e integridade', exact: true })).toBeTruthy();
    expect(screen.getByText('Atividade recente no escopo autenticado')).toBeTruthy();
    expect(screen.queryByText(/checklist de governança/i)).toBeNull();
  });
});
