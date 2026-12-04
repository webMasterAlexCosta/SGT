import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { AxiosError } from 'axios';
import { prepararContratoRascunho } from '@sgt/services/admin/ServicoDominioContrato.js';
import { PaginaContratos } from '@sgt/modules/admin/pages/PaginaContratos/index.jsx';
import { api } from '@sgt/core/http.js';
import { configurarBuscadorTokenCsrf, resetarCoordenadorCsrfParaTestes } from '@sgt/core/http/coordenadorCsrf.js';
import { resetarSolicitadorConfirmacaoSenhaParaTestes } from '@sgt/core/http/coordenadorConfirmacaoSenha.js';
import { invalidarGeracaoSessao } from '@sgt/core/security/geracaoSessao.js';
import { redefinirIndicadorRedirecionamento } from '@sgt/core/events.js';

// UI, builder, serviço, confirmação e interceptores reais; só o transporte e a
// identidade sintética são controlados. O endpoint real é verificado à parte.
vi.mock('@sgt/modules/auth/context.jsx', () => ({
  useAutenticacao: () => ({ user: { id: 991, authorities: ['PERFIL_GESTOR_LOCAL'], gestaoLocalId: 1 } }),
}));

const contract = {
  id: 11, numeroContrato: 'C25-SINTETICO', anoContrato: 2026,
  descricao: 'Descrição anterior', tipoContratacaoId: 7, tipoContratacaoDescricao: 'Tipo C25',
  fornecedorId: 901, cnpjEmpresa: '11222333000144', razaoSocialEmpresa: 'Empresa C25 sintética',
  nomeFantasiaEmpresa: '', dataInicio: '2026-11-01', dataFim: '2027-11-01',
  efetivoPrevisto: 10, gestaoLocalId: 1, gestaoLocalNome: 'Gestão C25',
  estadoNegocial: 'RASCUNHO', situacaoTemporal: 'RASCUNHO', habilitacaoAdministrativa: 'ATIVO', ativo: true,
  version: 0,
};
const ok = (config, data) => ({ config, data, status: 200, statusText: 'OK', headers: {} });
let originalAdapter, writes, contratoListagem, conflitoNaEdicao;

const confirmarRascunho = async (formulario, botao, titulo) => {
  fireEvent.click(within(formulario).getByRole('button', { name: botao }));
  const confirmacao = await screen.findByRole('dialog', { name: titulo });
  fireEvent.change(within(confirmacao).getByLabelText('Senha de Acesso'), { target: { value: 'x'.repeat(8) } });
  fireEvent.click(within(confirmacao).getByRole('button', { name: 'Confirmar', exact: true }));
};
const confirmarAlteracao = (formulario) => confirmarRascunho(formulario, 'Salvar rascunho', 'Confirmar alteração do rascunho');

beforeEach(() => {
  originalAdapter = api.defaults.adapter;
  writes = [];
  contratoListagem = { ...contract };
  conflitoNaEdicao = false;
  invalidarGeracaoSessao();
  resetarCoordenadorCsrfParaTestes();
  resetarSolicitadorConfirmacaoSenhaParaTestes();
  redefinirIndicadorRedirecionamento();
  api.defaults.adapter = async config => {
    const method = config.method.toUpperCase();
    if (config.url === '/autenticacao/csrf') return ok(config, { headerName: 'X-XSRF-TOKEN', parameterName: '_csrf', token: 'synthetic-c25' });
    if (method === 'GET' && config.url === '/contratos') return ok(config, [{ ...contratoListagem }]);
    if (method === 'GET' && config.url === '/gestoes-locais') return ok(config, [{ id: 1, nome: 'Gestão C25', ativo: true }]);
    if (method === 'GET' && config.url === '/tipos-contratacao') return ok(config, [{ id: 7, descricao: 'Tipo C25', ativo: true, matriculaVinculoObrigatoria: true }]);
    if (method === 'POST' && config.url === '/contratos') {
      const data = JSON.parse(config.data);
      writes.push({ method, url: config.url, data });
      return { ...ok(config, { ...contract, ...data, id: 12, version: 0 }), status: 201, statusText: 'Created' };
    }
    if (method === 'PUT' && config.url === '/contratos/11') {
      const data = JSON.parse(config.data);
      writes.push({ method, url: config.url, data });
      if (conflitoNaEdicao) {
        conflitoNaEdicao = false;
        contratoListagem = { ...contract, version: 1, descricao: 'Revisão de outra sessão' };
        throw new AxiosError('Rascunho desatualizado', 'ERR_BAD_REQUEST', config, undefined, {
          ...ok(config, { code: 'CONTRACT_DRAFT_VERSION_CONFLICT', message: 'O rascunho mudou.' }), status: 409,
        });
      }
      contratoListagem = { ...contratoListagem, ...data, version: contratoListagem.version + 1 };
      return ok(config, contratoListagem);
    }
    throw new Error(`Unexpected request ${method} ${config.url}`);
  };
  configurarBuscadorTokenCsrf(async ({ geracaoSessao }) => api.request({ method: 'GET', url: '/autenticacao/csrf', retries: 0, silentError: true, skipAuthLogout: true, __csrfBootstrap: true, __geracaoSessao: geracaoSessao }));
});

afterEach(() => {
  cleanup();
  api.defaults.adapter = originalAdapter;
  resetarCoordenadorCsrfParaTestes();
  resetarSolicitadorConfirmacaoSenhaParaTestes();
  vi.restoreAllMocks();
});

describe('C25: edição de rascunho conserva a associação canônica', () => {
  it.each([
    ['herda a exigência do Tipo sem escolha', null, null],
    ['exige matrícula por escolha explícita', 'EXIGIR', true],
    ['dispensa matrícula por escolha explícita', 'NAO_EXIGIR', false],
  ])('novo rascunho %s', async (_cenario, escolha, esperado) => {
    render(<PaginaContratos />);
    fireEvent.click(await screen.findByRole('button', { name: 'Novo contrato', exact: true }));
    const form = screen.getByRole('dialog', { name: 'Novo rascunho' });
    await within(form).findByRole('option', { name: 'Tipo C25', exact: true });
    fireEvent.change(within(form).getByRole('combobox', { name: 'Tipo de contratação' }), { target: { value: '7' } });
    const regra = within(form).getByRole('combobox', { name: /Matrícula no vínculo/ });
    if (escolha) fireEvent.change(regra, { target: { value: escolha } });
    await confirmarRascunho(form, 'Criar rascunho', 'Confirmar criação do rascunho');
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ method: 'POST', url: '/contratos', data: {
      tipoContratacaoId: 7, matriculaVinculoObrigatoria: esperado,
    } });
    expect(writes[0].data).not.toHaveProperty('versaoEsperada');
    await waitFor(() => expect(form).not.toBeInTheDocument());
  });

  it.each([901, '901'])('serializa o fornecedor recebido %s ao alterar somente a descrição', fornecedorId => {
    const payload = prepararContratoRascunho({ ...contract, fornecedorId, descricao: 'Descrição atualizada' }, 1);
    expect(payload).toMatchObject({ id: 11, fornecedorId: 901, descricao: 'Descrição atualizada', cnpjEmpresa: contract.cnpjEmpresa });
  });

  it('rascunho sem fornecedor não inventa uma associação a partir do CNPJ', () => {
    const payload = prepararContratoRascunho({ ...contract, id: undefined, fornecedorId: null }, 1);
    expect(payload.fornecedorId ?? null).toBeNull();
    expect(payload.cnpjEmpresa).toBe(contract.cnpjEmpresa);
    expect(payload).not.toHaveProperty('versaoEsperada');
  });

  it('preserva a intenção explícita de remover o fornecedor com null', () => {
    const payload = prepararContratoRascunho({ ...contract, fornecedorId: null }, 1);
    expect(payload.fornecedorId).toBeNull();
  });

  it('editar a descrição pela página e confirmar a senha envia o mesmo fornecedor no PUT', async () => {
    render(<PaginaContratos />);
    const editButtons = await screen.findAllByRole('button', { name: 'Editar rascunho C25-SINTETICO' });
    fireEvent.click(editButtons[0]);
    const form = screen.getByRole('dialog', { name: 'Editar rascunho' });
    fireEvent.change(within(form).getByRole('textbox', { name: /^Descrição/ }), { target: { value: 'Descrição atualizada' } });
    await confirmarAlteracao(form);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ method: 'PUT', url: '/contratos/11', data: {
      fornecedorId: 901, cnpjEmpresa: contract.cnpjEmpresa, descricao: 'Descrição atualizada', versaoEsperada: 0,
    } });
  });

  it('expõe o conflito no formulário, mantém a digitação, e só usa a revisão nova ao reabrir', async () => {
    conflitoNaEdicao = true;
    render(<PaginaContratos />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Editar rascunho C25-SINTETICO' }))[0]);
    const form = screen.getByRole('dialog', { name: 'Editar rascunho' });
    const descricao = within(form).getByRole('textbox', { name: /^Descrição/ });
    fireEvent.change(descricao, { target: { value: 'Meu texto ainda não gravado' } });

    await confirmarAlteracao(form);
    expect(await within(form).findByRole('alert')).toHaveTextContent(/versão mais recente/i);
    expect(descricao).toHaveValue('Meu texto ainda não gravado');
    expect(screen.queryByRole('dialog', { name: 'Confirmar alteração do rascunho' })).not.toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Salvar rascunho' })).toBeDisabled();
    expect(writes).toHaveLength(1);
    expect(writes[0].data).toMatchObject({ versaoEsperada: 0, descricao: 'Meu texto ainda não gravado' });

    fireEvent.click(within(form).getByRole('button', { name: 'Cancelar', exact: true }));
    expect(form).not.toBeInTheDocument();
    await screen.findAllByText('Revisão de outra sessão');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Editar rascunho C25-SINTETICO' }))[0]);
    const reaberto = screen.getByRole('dialog', { name: 'Editar rascunho' });
    const descricaoAtual = within(reaberto).getByRole('textbox', { name: /^Descrição/ });
    expect(descricaoAtual).toHaveValue('Revisão de outra sessão');
    expect(within(reaberto).queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.change(descricaoAtual, { target: { value: 'Meu texto depois de conferir a revisão' } });
    await confirmarAlteracao(reaberto);
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1].data).toMatchObject({ versaoEsperada: 1, descricao: 'Meu texto depois de conferir a revisão' });
  });

  it('não confunde herança da matrícula com a dispensa explícita ao editar a descrição', async () => {
    contratoListagem = { ...contract, matriculaVinculoObrigatoria: null };
    render(<PaginaContratos />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Editar rascunho C25-SINTETICO' }))[0]);
    const form = screen.getByRole('dialog', { name: 'Editar rascunho' });
    fireEvent.change(within(form).getByRole('textbox', { name: /^Descrição/ }), { target: { value: 'Sem mudar a regra de matrícula' } });
    await confirmarAlteracao(form);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].data).toHaveProperty('matriculaVinculoObrigatoria', null);
    await waitFor(() => expect(form).not.toBeInTheDocument());

    fireEvent.click((await screen.findAllByRole('button', { name: 'Editar rascunho C25-SINTETICO' }))[0]);
    const reaberto = screen.getByRole('dialog', { name: 'Editar rascunho' });
    const regra = within(reaberto).getByRole('combobox', { name: /Matrícula no vínculo/ });
    expect(regra).toHaveValue('HERDAR');
    fireEvent.change(regra, { target: { value: 'NAO_EXIGIR' } });
    await confirmarAlteracao(reaberto);
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1].data).toHaveProperty('matriculaVinculoObrigatoria', false);
  });
});
