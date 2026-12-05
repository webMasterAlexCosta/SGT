import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '../src/core/http.ts';
import { PaginaAjustesFrequencia } from '../src/modules/rh/pages/PaginaAjustesFrequencia/index.tsx';

vi.mock('../src/modules/auth/context.tsx', () => ({
  useAutenticacao: () => ({ user: { id: 12, perfil: 'GESTOR_LOCAL', gestaoLocalId: 2 } }),
}));

const originalAdapter = api.defaults.adapter;
afterEach(() => {
  cleanup();
  api.defaults.adapter = originalAdapter;
});

it.each([
  { excecoes: [], adicionais: [{ id: 41, empregadoNome: 'Adicional sintético', minutos: 30, tipo: 'RT' }] },
  { excecoes: [{ id: 42, empregadoNome: 'Exceção sintética', tipo: 'FOLGA_REMUNERADA' }], adicionais: [] },
])('cada aba preserva o acesso à outra quando a sua coleção está vazia', async ({ excecoes, adicionais }) => {
  api.defaults.adapter = async config => {
    const data = config.url.includes('/frequencias-excecoes') ? excecoes
      : config.url.includes('/frequencias-adicionais') ? adicionais
      : config.url.includes('filtros') ? { contratos: [], lotacoes: [], turnos: [] } : [];
    return { config, data, status: 200, statusText: 'OK', headers: {} };
  };
  render(<PaginaAjustesFrequencia />);
  const botaoExcecoes = await screen.findByRole('button', { name: `Exceções (${excecoes.length})` });
  const botaoAdicionais = await screen.findByRole('button', { name: `Adicionais (${adicionais.length})` });
  if (excecoes.length === 0) {
    expect(screen.getByText('Nenhuma exceção no recorte')).toBeTruthy();
    fireEvent.click(botaoAdicionais);
    expect(screen.getByText('Adicional sintético')).toBeTruthy();
    expect(screen.getByText('30')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Editar' })).toBeTruthy();
  } else {
    fireEvent.click(botaoAdicionais);
    expect(screen.getByText('Nenhum adicional no recorte')).toBeTruthy();
  }
  fireEvent.click(botaoExcecoes);
  expect(screen.getByText(excecoes.length ? 'Exceção sintética' : 'Nenhuma exceção no recorte')).toBeTruthy();
});
