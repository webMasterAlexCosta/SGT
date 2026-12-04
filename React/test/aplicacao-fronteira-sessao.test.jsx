// Roteador e fronteira reais. Página e painel sintéticos retêm o dado carregado
// na montagem para detectar reutilização indevida do estado entre contextos.
import React, { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import Aplicacao from '../src/Aplicacao.tsx';
const { auth } = vi.hoisted(() => ({ auth: { user: null, geracaoSessao: 1, loading: false, loggingOut: false, encerrarSessao: () => {}, atualizarInformacoesSessao: () => Promise.resolve(), concluirSaida: () => {} } }));
vi.mock('../src/modules/auth/context', () => ({ ProvedorAutenticacao: ({ children }) => children, useAutenticacao: () => auth }));
vi.mock('../src/services/system/ServicoSistema.ts', () => ({ ServicoSistema: { carregarRuntimeConfig: () => Promise.resolve({}) } }));
vi.mock('../src/hooks/usePulsoAtividade', () => ({ usePulsoAtividade: () => {} }));
vi.mock('../src/Leiaute/BarraLateral/index.tsx', () => ({ default: () => null }));
vi.mock('../src/Leiaute/Cabecalho/index.tsx', () => ({ default: () => null }));
vi.mock('../src/Leiaute/Rodape/index.tsx', () => ({ default: () => null }));
vi.mock('../src/core/ui/HomologacaoModal.tsx', () => ({ default: () => null }));
vi.mock('../src/core/ui/LembreteSegundoFator', () => ({ LembreteSegundoFator: () => null }));
vi.mock('../src/modules/AtualizacaoModulo/index.tsx', () => ({ default: () => null }));
vi.mock('../src/core/ModalConexao', () => ({ ModalConexao: () => null }));
vi.mock('../src/core/ui/Aviso', () => ({ ConteinerAvisos: () => null }));
vi.mock('../src/core/security/ProvedorConfirmacaoSenhaHttp.tsx', () => ({ ProvedorConfirmacaoSenhaHttp: ({ children }) => children }));
vi.mock('../src/core/exportacao/context', () => ({ ProvedorExportacaoRelatorio: ({ children }) => {
  const [dados] = useState(() => auth.user ? `${auth.user.id}:${auth.user.gestaoLocalId}` : 'sem-sessao');
  return <><output data-testid="tarefas-carregadas">{dados}</output>{children}</>;
} }));
vi.mock('../src/modules/perfil/pages/PaginaPerfil/index.tsx', () => ({ PaginaPerfil: () => {
  const [dados] = useState(() => `${auth.user.id}:${auth.user.gestaoLocalId}`);
  return <output data-testid="dados-carregados">{dados}</output>;
} }));
vi.mock('../src/modules/auth/pages/Login/index.tsx', () => ({ Login: () => <h1>Login sintético</h1> }));
const arvore = (rota = '/perfil') => <MemoryRouter initialEntries={[rota]}><Aplicacao /></MemoryRouter>;
beforeEach(() => { HTMLElement.prototype.scrollTo = () => {}; auth.user = { id: 901, username: 'a-sintetico', perfil: 'GESTOR_LOCAL', autoridade: 'PERFIL_GESTOR_LOCAL', gestaoLocalId: 1 }; auth.geracaoSessao = 1; auth.loggingOut = false; });
afterEach(cleanup);
it.each(['identidade', 'escopo'])('descarta os dados da rota e as exportações quando muda %s', async tipo => {
  const view = render(arvore()); expect((await screen.findByTestId('dados-carregados')).textContent).toBe('901:1');
  auth.user = { ...auth.user, id: tipo === 'identidade' ? 902 : 901, gestaoLocalId: 2 }; auth.geracaoSessao += 1;
  view.rerender(arvore());
  expect(screen.getByTestId('dados-carregados').textContent).toBe(`${auth.user.id}:2`);
  expect(screen.getByTestId('tarefas-carregadas').textContent).toBe(`${auth.user.id}:2`);
});
it('logout desmonta os dados de página e o painel global de exportação imediatamente', async () => {
  const view = render(arvore()); await screen.findByTestId('dados-carregados');
  auth.user = null; auth.loggingOut = true; auth.geracaoSessao += 1; view.rerender(arvore());
  await screen.findByText('Login sintético');
  expect(screen.queryByTestId('dados-carregados')).toBeNull(); expect(screen.queryByTestId('tarefas-carregadas')).toBeNull();
});
const presidente = { id: 903, username: 'presidente-sintetico', perfil: 'PRESIDENTE', autoridade: 'PERFIL_PRESIDENTE' };
vi.mock('../src/modules/painel/pages/PainelExecutivo/index.tsx', () => ({
  default: ({ visao }) => <h1>{visao === 'painel' ? 'Painel Executivo' : 'Relatório Consolidado'}</h1>,
}));
it.each(['/contratos', '/pessoas', '/ocorrencias', '/relatorios-administrativos', '/relatorio-absenteismo'])('Presidência não monta a rota operacional %s', async (rota) => {
  auth.user = presidente;
  render(arvore(rota));
  expect(await screen.findByRole('heading', { name: 'Acesso não autorizado' })).toBeInTheDocument();
  expect(screen.queryByRole('form', { name: 'Consultar ocorrência por ID' })).not.toBeInTheDocument();
});
it.each([['/', 'Painel Executivo'], ['/painel', 'Painel Executivo'], ['/relatorio-executivo', 'Relatório Consolidado']])(
  'Presidência abre somente a visão executiva em %s', async (rota, titulo) => {
    auth.user = presidente;
    render(arvore(rota));
    expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument();
  });
it('Gestor Local não recebe a tela reservada à Presidência', async () => {
  render(arvore('/relatorio-executivo'));
  expect(await screen.findByRole('heading', { name: 'Acesso não autorizado' })).toBeInTheDocument();
});
