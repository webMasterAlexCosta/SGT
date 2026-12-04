import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../src/contracts/auth';
import type {
  EmpregadoFrequenciaDTO, FechamentoFrequenciaDTO, FrequenciaDTO,
  JornadaDTO, LotacaoDTO, PerfilAcesso,
} from '../src/contracts/java';
import type { RevisaoFrequencia } from '../src/contracts/revisao-frequencia';
import type { Page } from '../src/contracts/shared';
import { api } from '../src/core/http';
import { invalidarGeracaoSessao } from '../src/core/security/geracaoSessao';
import { autoridadeDoPerfil } from '../src/core/security/roles';
import { PaginaFrequencia } from '../src/modules/rh/pages/PaginaFrequencia';
import { useLogicaFrequencia } from '../src/modules/rh/pages/PaginaFrequencia/useLogicaFrequencia';
import { ServicoFrequencia } from '../src/services/rh/ServicoFrequencia';

interface SessaoTeste {
  user: AuthenticatedUser | null;
  atualizarPerfil: () => Promise<void>;
}

const { sessao } = vi.hoisted(() => {
  const sessao: SessaoTeste = { user: null, atualizarPerfil: async () => {} };
  return { sessao };
});

vi.mock('../src/modules/auth/context.tsx', () => ({ useAutenticacao: () => sessao }));

const participante = (perfil: PerfilAcesso): AuthenticatedUser => ({
  id: 83, perfil, autoridade: autoridadeDoPerfil(perfil) ?? '', username: 'fixture-gerencial',
  superintendenciaId: perfil === 'GESTOR_ESTADUAL' || perfil === 'OPERACIONAL' ? 1 : null,
  gestaoLocalId: perfil === 'OPERACIONAL' ? 41 : null,
  vinculosGestao: perfil === 'OPERACIONAL' ? [
    { lotacaoId: 7, jornadaId: 8, lotacaoNome: 'Lotação A', jornadaNome: 'Turno A1' },
    { lotacaoId: 11, jornadaId: 18, lotacaoNome: 'Lotação B', jornadaNome: 'Turno B1' },
  ] : [],
  lotacao: null, forceChangePassword: false, isRetroactiveUnlocked: false, twoFactorEnabled: true, twoFactorVerified: true,
});

function jornada(id: number, descricao: string, gestaoLocalId: number, superintendenciaId: number): JornadaDTO {
  return {
    id, descricao, dias: [], regrasAdicionais: [], gestaoLocalId, gestaoLocalNome: null, superintendenciaId,
    superintendenciaNome: null, uf: superintendenciaId === 1 ? 'RJ' : 'SP', ativo: true, version: 0,
  };
}

const turnoA1 = jornada(8, 'Turno A1', 41, 1);
const turnoA2 = jornada(9, 'Turno A2', 41, 1);
const turnoB1 = jornada(18, 'Turno B1', 41, 1);
const turnoB2 = jornada(19, 'Turno B2', 41, 1);
const turnoDeOutraGestao = jornada(36, 'Turno de outra Gestão Local', 42, 1);
const turnoDeOutraSE = jornada(72, 'Turno de outra SE', 58, 2);

function operadorDoisTurnosNaMesmaLotacao(): AuthenticatedUser {
  return {
    ...participante('OPERACIONAL'),
    vinculosGestao: [
      { lotacaoId: 7, jornadaId: 8, lotacaoNome: 'Lotação A', jornadaNome: 'Turno A1' },
      { lotacaoId: 7, jornadaId: 9, lotacaoNome: 'Lotação A', jornadaNome: 'Turno A2' },
    ],
  };
}

function lotacao(id: number, nome: string, gestaoLocalId: number, superintendenciaId: number, turnos: JornadaDTO[]): LotacaoDTO {
  return {
    id, nome, gestaoLocalId, gestaoLocalNome: null, superintendenciaId, superintendenciaNome: null,
    uf: superintendenciaId === 1 ? 'RJ' : 'SP', municipio: null, ativo: true, version: 0,
    turnos: turnos.map((turno) => ({ id: turno.id, descricao: turno.descricao })),
  };
}

const lotacaoA = lotacao(7, 'Lotação A', 41, 1, [turnoA1, turnoA2, turnoDeOutraGestao, turnoDeOutraSE]);
const lotacaoB = lotacao(11, 'Lotação B', 41, 1, [turnoB1, turnoB2]);
const lotacaoDeOutraSE = lotacao(71, 'Lotação de outra SE', 58, 2, [turnoDeOutraSE]);
const data = '2026-11-18';

interface Chamada {
  rota: string;
  metodo: string;
  lotacaoId: number;
  turnoId: number;
  pagina: number;
}

function numeroParametro(config: InternalAxiosRequestConfig<unknown>, chave: string): number {
  const parametros: unknown = config.params;
  if (typeof parametros !== 'object' || parametros === null) return 0;
  const valor: unknown = Reflect.get(parametros, chave);
  return typeof valor === 'string' || typeof valor === 'number' ? Number(valor) : 0;
}

function pagina<T>(content: T[], number = 0, totalPages = 1, totalElements = content.length): Page<T> {
  return { content, number, size: 5, totalPages, totalElements, first: number === 0, last: number + 1 >= totalPages, sort: null };
}

function resposta<T>(config: InternalAxiosRequestConfig<unknown>, data: T): AxiosResponse<T, unknown> {
  return { config, data, status: 200, statusText: 'OK', headers: {} };
}

function empregado(lotacaoId: number, turnoId: number): EmpregadoFrequenciaDTO {
  return {
    id: 1000 + turnoId, nome: `Colaborador sintético do turno ${turnoId}`, matricula: null, cpf: null,
    lotacaoId, lotacaoNome: null, turnoId, turnoDescricao: null, cargoNome: null,
  };
}

function frequencia(lotacaoId: number, jornadaId: number, bloqueadaPeloBackend: boolean): FrequenciaDTO {
  return {
    id: 2000 + jornadaId, empregado: { id: 1000 + jornadaId, nome: null }, dataReferencia: data, mes: 11, ano: 2026,
    status: 'FALTA', entrada1: null, saida1: null, entrada2: null, saida2: null, horasTrabalhadas: null,
    horarioSaida: null, horasNoturnas: null, observacao: null, prazoEdicao: null, updatedAt: null,
    pessoaId: 200, vinculoContratualId: 201, alocacaoVinculoId: 202, contratoId: 203, lotacaoId, jornadaId, cargoId: null,
    gestaoLocalId: 41, escopoHistoricoEfetivo: null, estadoNegocial: bloqueadaPeloBackend ? 'FECHADA' : 'ABERTA', validadeOperacional: 'VALIDA', estadoAuditoria: 'ORIGINAL',
    bloqueadaEdicaoOperacional: bloqueadaPeloBackend, versaoNegocial: 2, justificativaRetificacao: null, chaveIdempotencia: null,
  };
}

function fechamento(lotacaoId: number, jornadaId: number, status: FechamentoFrequenciaDTO['status'] = 'CONCLUIDO'): FechamentoFrequenciaDTO {
  return {
    id: 3000 + jornadaId, status, dataReferencia: data, lotacaoId, lotacaoNome: null,
    jornadaId, jornadaDescricao: null, contratoIds: [], totalPrevisto: 1, totalProcessado: 1, totalInserido: 1,
    totalAtualizado: 0, totalPreservado: 0, totalAlteracoes: 0, somenteAlteracoes: false,
    percentual: 100, tentativa: 1, cancelamentoSolicitado: false, mensagem: `Fechamento sintético do turno ${jornadaId}`,
    criadoEm: null, iniciadoEm: null, atualizadoEm: null, concluidoEm: null,
  };
}

const revisao: RevisaoFrequencia = {
  frequenciaId: 2008, versao: 2, status: 'PENDENTE',
  solicitadaEm: null, motivo: null, decididaEm: null, decisao: null,
  podeSolicitar: false, podeDecidir: false,
};

const rotaGrade = '/empregados/filtrados-frequencia';
const rotaFechamento = '/frequencias/fechamentos/atual';
let adapterOriginal: typeof api.defaults.adapter;
let chamadas: Chamada[];
let atrasarGradeDoTurnoA1: boolean;
let leiturasAnterioresRetidas: Array<() => void>;
let atrasarFechamentoInicial: boolean;
let liberarFechamentoInicial: (() => void) | undefined;
let atrasarFechamentoTurnoA2: boolean;
let liberarFechamentoTurnoA2: (() => void) | undefined;
let statusFechamentoA1: FechamentoFrequenciaDTO['status'];
let lotacoesHomonimas: boolean;
let frequenciaBloqueadaPeloBackend: boolean;

beforeEach(() => {
  adapterOriginal = api.defaults.adapter;
  chamadas = [];
  atrasarGradeDoTurnoA1 = false;
  leiturasAnterioresRetidas = [];
  atrasarFechamentoInicial = false;
  liberarFechamentoInicial = undefined;
  atrasarFechamentoTurnoA2 = false;
  liberarFechamentoTurnoA2 = undefined;
  statusFechamentoA1 = 'CONCLUIDO';
  lotacoesHomonimas = false;
  frequenciaBloqueadaPeloBackend = true;
  localStorage.setItem('sgt_frequencia_virtualizacao', 'false');
  api.defaults.adapter = async (config) => {
    const rota = config.url ?? '';
    const metodo = (config.method ?? 'get').toLowerCase();
    const lotacaoId = numeroParametro(config, 'lotacaoId');
    const turnoId = numeroParametro(config, 'turnoId') || numeroParametro(config, 'jornadaId');
    const numeroPagina = numeroParametro(config, 'page');
    chamadas.push({ rota, metodo, lotacaoId, turnoId, pagina: numeroPagina });
    if (metodo !== 'get') throw new Error('A fixture de leitura não aceita mutações.');
    const consultaGlobal = sessao.user?.perfil === 'ADMINISTRADOR' || sessao.user?.perfil === 'GESTOR_NACIONAL';
    const operacional = sessao.user?.perfil === 'OPERACIONAL';
    if (rota === '/lotacoes' && operacional) return resposta(config, pagina([lotacaoA, lotacaoB]));
    if (rota === '/lotacoes') {
      const loteRio: LotacaoDTO = lotacoesHomonimas
        ? { ...lotacaoA, nome: 'Lotação Compartilhada', gestaoLocalNome: 'Gestão Rio' } : lotacaoA;
      const loteSaoPaulo: LotacaoDTO = lotacoesHomonimas
        ? { ...lotacaoDeOutraSE, nome: 'Lotação Compartilhada', gestaoLocalNome: 'Gestão São Paulo' } : lotacaoDeOutraSE;
      return resposta(config, pagina(numeroPagina === 0 ? [loteRio] : consultaGlobal
        ? [lotacaoB, loteSaoPaulo] : [lotacaoB], numeroPagina, 2, consultaGlobal ? 3 : 2));
    }
    if (rota === '/jornadas') {
      return resposta(config, consultaGlobal ? [turnoA1, turnoA2, turnoB1, turnoB2, turnoDeOutraGestao, turnoDeOutraSE]
        : [turnoA1, turnoA2, turnoB1, turnoB2, turnoDeOutraGestao]);
    }
    if (rota === rotaGrade) {
      const grade = resposta(config, pagina([empregado(lotacaoId, turnoId)]));
      if (atrasarGradeDoTurnoA1 && turnoId === 8) {
        return new Promise<AxiosResponse<Page<EmpregadoFrequenciaDTO>, unknown>>((resolver) => {
          leiturasAnterioresRetidas.push(() => resolver(grade));
        });
      }
      return grade;
    }
    if (rota === '/frequencias') return resposta(config, pagina([frequencia(lotacaoId, turnoId, frequenciaBloqueadaPeloBackend)]));
    if (rota === '/frequencias/fechamentos/3008') return resposta(config, fechamento(7, 8, statusFechamentoA1));
    if (rota === rotaFechamento) {
      const resultado = resposta(config, fechamento(lotacaoId, turnoId, turnoId === 8 ? statusFechamentoA1 : 'CONCLUIDO'));
      if (atrasarFechamentoTurnoA2 && turnoId === 9) {
        return new Promise<AxiosResponse<FechamentoFrequenciaDTO, unknown>>((resolver) => {
          liberarFechamentoTurnoA2 = () => resolver(resultado);
        });
      }
      if (atrasarFechamentoInicial) {
        atrasarFechamentoInicial = false;
        return new Promise<AxiosResponse<FechamentoFrequenciaDTO, unknown>>((resolver) => {
          liberarFechamentoInicial = () => resolver(resultado);
        });
      }
      return resultado;
    }
    if (rota === '/frequencias/2008/revisao') return resposta(config, revisao);
    if (['/ocorrencias', '/frequencias-excecoes', '/frequencias-adicionais'].includes(rota)) return resposta(config, pagina([]));
    if (rota === '/contratos' || rota === '/calendario-eventos') return resposta(config, []);
    throw new Error(`Consulta fora do cenário: ${rota}`);
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  api.defaults.adapter = adapterOriginal;
  localStorage.removeItem('sgt_frequencia_virtualizacao');
  invalidarGeracaoSessao();
});

const leitores: readonly PerfilAcesso[] = ['ADMINISTRADOR', 'GESTOR_NACIONAL', 'GESTOR_ESTADUAL'];

it.each(leitores)('%s consulta grade e fechamento no escopo sem controles de escrita', async (perfil) => {
  sessao.user = participante(perfil);
  atrasarFechamentoInicial = true;
  const tela = render(<PaginaFrequencia />);
  const lotacoes = await screen.findByRole('combobox', { name: 'Lotação' });
  await within(lotacoes).findByRole('option', { name: 'Lotação B' });
  expect(Boolean(within(lotacoes).queryByRole('option', { name: 'Lotação de outra SE' }))).toBe(perfil !== 'GESTOR_ESTADUAL');
  expect(chamadas.filter((item) => item.rota === '/lotacoes').map((item) => item.pagina)).toEqual([0, 1]);

  fireEvent.change(lotacoes, { target: { value: '7' } });
  const turnos = screen.getByRole('combobox', { name: 'Turno' });
  expect(within(turnos).getByRole('option', { name: 'Turno A2' })).toBeInTheDocument();
  expect(within(turnos).queryByRole('option', { name: 'Turno de outra SE' })).not.toBeInTheDocument();
  expect(within(turnos).queryByRole('option', { name: 'Turno de outra Gestão Local' })).not.toBeInTheDocument();
  expect(chamadas.filter((item) => item.rota === rotaGrade || item.rota === rotaFechamento)).toEqual([]);
  fireEvent.change(turnos, { target: { value: '8' } });

  await waitFor(() => {
    expect(liberarFechamentoInicial).toBeDefined();
    expect(chamadas.filter((item) => item.rota === rotaGrade)).toHaveLength(1);
    expect(screen.getByText('Colaborador sintético do turno 8', { exact: true })).toBeInTheDocument();
  });
  // O fechamento terminal pede uma segunda leitura oficial do mesmo par.
  await act(async () => { liberarFechamentoInicial?.(); });
  await waitFor(() => {
    expect(chamadas.filter((item) => item.rota === rotaGrade)).toHaveLength(2);
    expect(screen.queryByText('Sincronizando a escala...')).not.toBeInTheDocument();
    expect(screen.getByText('Colaborador sintético do turno 8', { exact: true })).toBeInTheDocument();
    expect(screen.getByText('Fechamento sintético do turno 8', { exact: true })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Turno' })).toHaveValue('8');
    expect(screen.getByRole('button', { name: 'Conferência do registro 2008' })).toBeInTheDocument();
  });
  expect(chamadas.filter((item) => item.rota === rotaGrade || item.rota === rotaFechamento)).toEqual(expect.arrayContaining([
    expect.objectContaining({ rota: rotaGrade, lotacaoId: 7, turnoId: 8 }),
    expect.objectContaining({ rota: rotaFechamento, lotacaoId: 7, turnoId: 8 }),
  ]));
  expect(screen.queryByRole('button', { name: /Salvar alterações|Lançar por vínculo|Iniciar fechamento|Reprocessar|Solicitar cancelamento/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'FALTA' })).not.toBeInTheDocument();
  expect(tela.container.querySelector('textarea, form')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Conferência do registro 2008' }));
  const dialogo = await screen.findByRole('dialog', { name: 'Conferência de frequência' });
  await waitFor(() => expect(within(dialogo).getByText(/Aguardando Gestor Local/)).toBeInTheDocument());
  expect(dialogo.querySelector('textarea, form')).toBeNull();
  expect(chamadas.filter((item) => item.metodo !== 'get')).toEqual([]);
});

it('descarta o turno antigo e sua resposta atrasada quando o Estadual muda de lotação', async () => {
  sessao.user = participante('GESTOR_ESTADUAL');
  atrasarGradeDoTurnoA1 = true;
  render(<PaginaFrequencia />);
  const lotacoes = await screen.findByRole('combobox', { name: 'Lotação' });
  await within(lotacoes).findByRole('option', { name: 'Lotação B' });
  const turnos = screen.getByRole('combobox', { name: 'Turno' });
  fireEvent.change(lotacoes, { target: { value: '7' } });
  fireEvent.change(turnos, { target: { value: '8' } });
  await waitFor(() => expect(leiturasAnterioresRetidas.length).toBeGreaterThan(0));
  fireEvent.change(lotacoes, { target: { value: '11' } });
  expect(turnos).toHaveValue('');
  expect(within(turnos).queryByRole('option', { name: 'Turno A1' })).not.toBeInTheDocument();
  expect(within(turnos).getByRole('option', { name: 'Turno B2' })).toBeInTheDocument();
  fireEvent.change(turnos, { target: { value: '19' } });
  await waitFor(() => expect(screen.getByText('Colaborador sintético do turno 19', { exact: true })).toBeInTheDocument());
  await act(async () => { leiturasAnterioresRetidas.forEach((liberar) => liberar()); });
  expect(screen.queryByText('Colaborador sintético do turno 8', { exact: true })).not.toBeInTheDocument();
  expect(screen.getByText('Colaborador sintético do turno 19', { exact: true })).toBeInTheDocument();
  const pares = chamadas.filter((item) => item.rota === rotaGrade || item.rota === rotaFechamento);
  expect(pares.every((item) => item.lotacaoId === 7 && item.turnoId === 8
    || item.lotacaoId === 11 && item.turnoId === 19)).toBe(true);
  expect(pares.some((item) => item.rota === rotaFechamento && item.lotacaoId === 11 && item.turnoId === 19)).toBe(true);
  expect(chamadas.filter((item) => item.metodo !== 'get')).toEqual([]);
});

it('mantém o Operacional restrito aos pares da própria sessão, sem trocar pela lista geral', async () => {
  sessao.user = participante('OPERACIONAL');
  render(<PaginaFrequencia />);
  const lotacoes = await screen.findByRole('combobox', { name: 'Lotação' });
  fireEvent.change(lotacoes, { target: { value: '7' } });
  const turnos = screen.getByRole('combobox', { name: 'Turno' });
  expect(within(turnos).getByRole('option', { name: 'Turno A1' })).toBeInTheDocument();
  expect(within(turnos).queryByRole('option', { name: 'Turno A2' })).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('Colaborador sintético do turno 8', { exact: true })).toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Lançar por vínculo' })).toBeInTheDocument();
});

it('descarta catálogos e resultados globais ao trocar para outra sessão estadual', async () => {
  sessao.user = participante('GESTOR_NACIONAL');
  const tela = render(<PaginaFrequencia />);
  const lotacoes = await screen.findByRole('combobox', { name: 'Lotação' });
  await within(lotacoes).findByRole('option', { name: 'Lotação de outra SE' });
  fireEvent.change(lotacoes, { target: { value: '71' } });
  await waitFor(() => {
    expect(screen.getByText('Colaborador sintético do turno 72')).toBeInTheDocument();
    expect(screen.getByText('Fechamento sintético do turno 72')).toBeInTheDocument();
  });

  const chamadasSessaoGlobal = chamadas.length;
  act(() => {
    sessao.user = participante('GESTOR_ESTADUAL');
    invalidarGeracaoSessao();
    tela.rerender(<PaginaFrequencia />);
  });
  expect(screen.queryByRole('option', { name: 'Lotação de outra SE' })).not.toBeInTheDocument();
  expect(screen.queryByText('Colaborador sintético do turno 72')).not.toBeInTheDocument();
  expect(screen.queryByText('Fechamento sintético do turno 72')).not.toBeInTheDocument();

  await screen.findByRole('option', { name: 'Lotação B' });
  expect(screen.getByRole('combobox', { name: 'Lotação' })).toHaveValue('');
  expect(screen.getByRole('combobox', { name: 'Turno' })).toHaveValue('');
  expect(chamadas.slice(chamadasSessaoGlobal).filter((item) => item.rota === rotaGrade || item.rota === rotaFechamento)).toEqual([]);
});

it('não habilita seletores nem consulta diária para o Presidente', () => {
  sessao.user = participante('PRESIDENTE');
  render(<PaginaFrequencia />);
  expect(screen.queryByRole('combobox', { name: 'Lotação' })).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Turno' })).not.toBeInTheDocument();
  expect(chamadas).toEqual([]);
});

interface AcaoFechamentoTeste {
  status: FechamentoFrequenciaDTO['status'];
  rotulo: string;
}

const acoesFechamentoAntesDaTroca: readonly AcaoFechamentoTeste[] = [
  { status: 'PROCESSANDO', rotulo: 'Solicitar cancelamento' },
  { status: 'ERRO', rotulo: 'Reprocessar' },
];

it.each(acoesFechamentoAntesDaTroca)('oculta $rotulo e o fechamento do turno anterior até terminar a consulta do novo turno', async ({ status, rotulo }) => {
  sessao.user = operadorDoisTurnosNaMesmaLotacao();
  statusFechamentoA1 = status;
  atrasarFechamentoTurnoA2 = true;
  render(<PaginaFrequencia />);
  const painel = within(screen.getByRole('region', { name: 'Fechamento do escopo' }));
  const turno = screen.getByRole('combobox', { name: 'Turno' });
  await within(turno).findByRole('option', { name: 'Turno A2' });
  fireEvent.change(turno, { target: { value: '8' } });
  await waitFor(() => expect(painel.getByRole('button', { name: rotulo })).toBeEnabled());
  expect(painel.getByText('#3008')).toBeInTheDocument();

  fireEvent.change(turno, { target: { value: '9' } });
  await waitFor(() => expect(liberarFechamentoTurnoA2).toBeDefined());
  const duranteAConsulta = {
    botaoAntigo: painel.queryByRole('button', { name: rotulo }),
    fechamentoAntigo: painel.queryByText('#3008'),
    emConsulta: painel.queryByText('Consultando o fechamento…'),
  };
  await act(async () => { liberarFechamentoTurnoA2?.(); });
  await waitFor(() => expect(painel.getByText('#3009')).toBeInTheDocument());
  expect(duranteAConsulta.botaoAntigo).toBeNull();
  expect(duranteAConsulta.fechamentoAntigo).toBeNull();
  expect(duranteAConsulta.emConsulta).not.toBeNull();
  expect(painel.queryByText('#3008')).not.toBeInTheDocument();
  expect(chamadas.filter((item) => item.metodo !== 'get')).toEqual([]);
});

it('rejeita callback de cancelamento capturado no turno anterior mesmo com outra consulta em voo', async () => {
  sessao.user = operadorDoisTurnosNaMesmaLotacao();
  statusFechamentoA1 = 'PROCESSANDO';
  atrasarFechamentoTurnoA2 = true;
  const cancelarNoTransporte = vi.spyOn(ServicoFrequencia, 'cancelarFechamento')
    .mockResolvedValue(fechamento(7, 8, 'PROCESSANDO'));
  const { result } = renderHook(() => useLogicaFrequencia());
  await waitFor(() => expect(result.current.filtros.listaTurnosVisiveisAoUsuario).toHaveLength(2));
  act(() => result.current.acoes.setTurnoSelecionadoPeloUsuario('8'));
  await waitFor(() => expect(result.current.estado.fechamentoFrequencia?.id).toBe(3008));
  const cancelarDoTurnoAnterior = result.current.acoes.solicitarCancelamentoDoFechamento;

  act(() => result.current.acoes.setTurnoSelecionadoPeloUsuario('9'));
  await waitFor(() => expect(liberarFechamentoTurnoA2).toBeDefined());
  await act(async () => { await cancelarDoTurnoAnterior(); });
  await act(async () => { liberarFechamentoTurnoA2?.(); });
  expect(cancelarNoTransporte).not.toHaveBeenCalled();
  expect(chamadas.filter((item) => item.metodo !== 'get')).toEqual([]);
  await waitFor(() => expect(result.current.estado.fechamentoFrequencia?.id).toBe(3009));
});

it('não carrega o erro do fechamento anterior para outro turno válido', async () => {
  sessao.user = operadorDoisTurnosNaMesmaLotacao();
  atrasarFechamentoTurnoA2 = true;
  const buscarFechamentoAtual = ServicoFrequencia.buscarFechamentoAtual;
  vi.spyOn(ServicoFrequencia, 'buscarFechamentoAtual').mockImplementation((params, opcoes) => (
    params.jornadaId === 8 ? Promise.reject(new Error('Fechamento do turno A1 indisponível')) : buscarFechamentoAtual(params, opcoes)
  ));
  render(<PaginaFrequencia />);
  const painel = within(screen.getByRole('region', { name: 'Fechamento do escopo' }));
  const turno = screen.getByRole('combobox', { name: 'Turno' });
  await within(turno).findByRole('option', { name: 'Turno A2' });
  fireEvent.change(turno, { target: { value: '8' } });
  await painel.findByRole('alert');
  fireEvent.change(turno, { target: { value: '9' } });
  await waitFor(() => expect(liberarFechamentoTurnoA2).toBeDefined());
  const erroDuranteAConsulta = painel.queryByRole('alert');
  await act(async () => { liberarFechamentoTurnoA2?.(); });
  await waitFor(() => expect(painel.getByText('#3009')).toBeInTheDocument());
  expect(erroDuranteAConsulta).toBeNull();
});

it('considera data vazia um recorte incompleto e bloqueia as setas sem enviar consultas', async () => {
  sessao.user = operadorDoisTurnosNaMesmaLotacao();
  statusFechamentoA1 = 'PROCESSANDO';
  render(<PaginaFrequencia />);
  const painel = within(screen.getByRole('region', { name: 'Fechamento do escopo' }));
  const turno = screen.getByRole('combobox', { name: 'Turno' });
  await within(turno).findByRole('option', { name: 'Turno A1' });
  fireEvent.change(turno, { target: { value: '8' } });
  await painel.findByText('#3008');
  const antes = chamadas.length;
  fireEvent.change(screen.getByLabelText('Data de referência da frequência'), { target: { value: '' } });
  expect(painel.queryByText('#3008')).not.toBeInTheDocument();
  expect(painel.getByRole('button', { name: 'Atualizar' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Ir para o dia anterior' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Ir para o próximo dia' })).toBeDisabled();
  expect(chamadas.slice(antes).filter((item) => item.rota === rotaGrade || item.rota === rotaFechamento)).toEqual([]);
});

it('não consulta uma data de calendário inexistente nem deixa a navegação lançar RangeError', async () => {
  sessao.user = operadorDoisTurnosNaMesmaLotacao();
  const { result } = renderHook(() => useLogicaFrequencia());
  await waitFor(() => expect(result.current.filtros.listaTurnosVisiveisAoUsuario).toHaveLength(2));
  act(() => result.current.acoes.setDataReferenciaAtiva('2026-02-30'));
  act(() => result.current.acoes.setTurnoSelecionadoPeloUsuario('8'));
  expect(result.current.estado.statusDaDataValidada.valid).toBe(false);
  expect(() => act(() => result.current.acoes.aoAcionarMudarDataPeloCabecalho(1))).not.toThrow();
  expect(chamadas.filter((item) => item.rota === rotaGrade || item.rota === rotaFechamento)).toEqual([]);
});

it('distingue lotações homônimas no seletor de um Gestor Nacional pelo nome da Gestão e UF', async () => {
  sessao.user = participante('GESTOR_NACIONAL');
  lotacoesHomonimas = true;
  render(<PaginaFrequencia />);
  const lotacoes = within(screen.getByRole('combobox', { name: 'Lotação' }));
  await lotacoes.findByRole('option', { name: 'Lotação B' });
  expect(lotacoes.getByRole('option', { name: 'Lotação Compartilhada (Gestão Rio, RJ)' })).toHaveValue('7');
  expect(lotacoes.getByRole('option', { name: 'Lotação Compartilhada (Gestão São Paulo, SP)' })).toHaveValue('71');
});

it('diz Somente leitura quando o próprio perfil, e não o backend, impede a edição', async () => {
  sessao.user = participante('GESTOR_NACIONAL');
  statusFechamentoA1 = 'PROCESSANDO';
  frequenciaBloqueadaPeloBackend = false;
  render(<PaginaFrequencia />);
  const lotacoes = screen.getByRole('combobox', { name: 'Lotação' });
  await within(lotacoes).findByRole('option', { name: 'Lotação A' });
  fireEvent.change(lotacoes, { target: { value: '7' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Turno' }), { target: { value: '8' } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Conferência do registro 2008' })).toBeInTheDocument());
  expect(screen.queryByText('Bloqueado', { exact: true })).not.toBeInTheDocument();
  expect(screen.getAllByText('Somente leitura', { exact: true })).toHaveLength(2);
});

it('o tour de lançamento aponta para SALVAR ALTERAÇÕES e orienta conferir o resultado na grade', async () => {
  sessao.user = participante('OPERACIONAL');
  const scrollAnterior = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: () => {} });
  try {
    render(<PaginaFrequencia />);
    fireEvent.click(screen.getByRole('button', { name: 'Dicas da tela' }));
    await screen.findByRole('heading', { name: /Data de Lançamento/ });
    for (let etapa = 0; etapa < 3; etapa += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Avançar' }));
    }
    expect(screen.getByText(/SALVAR ALTERAÇÕES.*confira.*grade/i)).toBeInTheDocument();
    expect(screen.queryByText(/Salvar Tudo/i)).not.toBeInTheDocument();
    expect(chamadas.filter((item) => item.metodo !== 'get')).toEqual([]);
  } finally {
    if (scrollAnterior) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scrollAnterior);
    else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});
