import type { PropsWithChildren } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../src/contracts/auth';
import type { PerfilAcesso } from '../src/contracts/java';
import Aplicacao from '../src/Aplicacao';
import { CONFIG } from '../src/core/config';
import { api } from '../src/core/http';
import { autoridadeDoPerfil } from '../src/core/security/roles';

// Exercita o roteador, a barra lateral e o manual reais sem iniciar o backend.
interface SessaoDeTeste {
  user: AuthenticatedUser | null;
  loading: boolean;
  loggingOut: boolean;
  geracaoSessao: number;
  encerrarSessao: () => void;
  atualizarInformacoesSessao: () => Promise<void>;
  concluirSaida: () => void;
}

const { auth } = vi.hoisted(() => {
  const auth: SessaoDeTeste = {
    user: null, loading: false, loggingOut: false, geracaoSessao: 1,
    encerrarSessao: () => {}, atualizarInformacoesSessao: async () => {}, concluirSaida: () => {},
  };
  return { auth };
});
vi.mock('../src/modules/auth/context', () => ({ ProvedorAutenticacao: ({ children }: PropsWithChildren) => children, useAutenticacao: () => auth }));
vi.mock('../src/services/system/ServicoSistema.ts', () => ({ ServicoSistema: { carregarRuntimeConfig: async () => ({}), medirLatencia: async () => 0 } }));
vi.mock('../src/hooks/usePulsoAtividade', () => ({ usePulsoAtividade: () => {} }));
vi.mock('../src/Leiaute/Cabecalho/index.tsx', () => ({ default: () => null }));
vi.mock('../src/core/ui/HomologacaoModal.tsx', () => ({ default: () => null }));
vi.mock('../src/core/ui/LembreteSegundoFator', () => ({ LembreteSegundoFator: () => null }));
vi.mock('../src/core/ModalConexao', () => ({ ModalConexao: () => null }));
vi.mock('../src/modules/rh/pages/PaginaFrequencia/index.tsx', () => ({ PaginaFrequencia: () => <h1>Destino frequência</h1> }));
vi.mock('../src/modules/painel/pages/index.tsx', () => ({ Painel: () => <h1>Destino painel</h1> }));
vi.mock('../src/modules/auth/pages/Login/index.tsx', () => ({ Login: () => <h1>Entrada no SGT</h1> }));

function usuario(perfil: PerfilAcesso): AuthenticatedUser {
  return {
    perfil, autoridade: autoridadeDoPerfil(perfil) ?? '', username: 'conta-sintetica',
    vinculosGestao: [], lotacao: null, forceChangePassword: false, isRetroactiveUnlocked: false,
    twoFactorEnabled: true, twoFactorVerified: true,
  };
}

function ControlesDaRota() {
  const localizacao = useLocation();
  const navegar = useNavigate();
  return <><output aria-label="Rota atual">{localizacao.pathname}{localizacao.hash}</output><button type="button" onClick={() => navegar(-1)}>Voltar no histórico do navegador</button></>;
}

function abrir(rota = '/manual') {
  return render(<MemoryRouter initialEntries={[rota]}><ControlesDaRota /><Aplicacao /></MemoryRouter>);
}

beforeEach(() => {
  auth.user = usuario('OPERACIONAL');
  auth.geracaoSessao += 1;
  sessionStorage.setItem(`${CONFIG.APP_NAME.toLowerCase()}_intro_shown`, 'true');
  HTMLElement.prototype.scrollTo = () => {};
  simularCatalogoDeMidias([]);
});
const adaptadorOriginal = api.defaults.adapter;
afterEach(() => { cleanup(); api.defaults.adapter = adaptadorOriginal; sessionStorage.clear(); });

const sumario = () => screen.findByRole('navigation', { name: 'Sumário do manual' });

it('abre a rota do manual pelo menu da sessão autenticada', async () => {
  abrir('/frequencia');
  const menu = await screen.findByRole('navigation', { name: 'Navegação principal' });
  fireEvent.click(within(menu).getByRole('button', { name: 'Manual de uso' }));
  expect(await screen.findByRole('heading', { name: 'Manual de uso', level: 1 })).toHaveFocus();
  expect(screen.getByLabelText('Rota atual')).toHaveTextContent('/manual');
});

it('oferece atalhos da abertura que levam o foco à busca e ao capítulo em leitura', async () => {
  abrir();
  const manual = await screen.findByRole('region', { name: 'Manual de uso' });
  const irParaBusca = within(manual).getByRole('button', { name: 'Ir para a busca' });
  const irParaCapitulo = within(manual).getByRole('button', { name: 'Ir ao capítulo em leitura' });
  fireEvent.click(irParaBusca);
  expect(screen.getByRole('searchbox', { name: 'Buscar no manual' })).toHaveFocus();
  fireEvent.click(irParaCapitulo);
  expect(screen.getByRole('heading', { name: 'Frequência diária', level: 2 })).toHaveFocus();
  expect(screen.getByLabelText('Rota atual')).toHaveTextContent(/^\/manual$/);
});

interface MatrizManual {
  perfil: PerfilAcesso;
  visiveis: readonly string[];
  ausentes: readonly string[];
}

const matriz: readonly MatrizManual[] = [
  { perfil: 'OPERACIONAL', visiveis: ['Frequência diária', 'Exceções e adicionais', 'Ocorrências', 'Contratos e efetivo'], ausentes: ['Painel gerencial', 'Pessoas e vínculos', 'Relatórios gerenciais', 'Usuários e acessos', 'Permissões excepcionais'] },
  { perfil: 'GESTOR_LOCAL', visiveis: ['Frequência diária', 'Painel gerencial', 'Pessoas e vínculos', 'Empresas contratadas', 'Pendências administrativas', 'Relatórios gerenciais', 'Usuários e acessos'], ausentes: ['Configurações do sistema', 'Logs de auditoria'] },
  { perfil: 'GESTOR_ESTADUAL', visiveis: ['Painel gerencial', 'Frequência diária', 'Pessoas e vínculos', 'Relatórios gerenciais', 'Permissões excepcionais'], ausentes: ['Empresas contratadas', 'Configurações do sistema', 'Logs de auditoria'] },
  { perfil: 'GESTOR_NACIONAL', visiveis: ['Painel gerencial', 'Frequência diária', 'Relatórios gerenciais', 'Usuários e acessos', 'Permissões excepcionais'], ausentes: ['Empresas contratadas', 'Configurações do sistema', 'Logs de auditoria'] },
  { perfil: 'PRESIDENTE', visiveis: ['Painel gerencial', 'Pessoas e vínculos', 'Ocorrências', 'Emissões administrativas', 'Contratos e efetivo', 'Permissões excepcionais'], ausentes: ['Frequência diária', 'Exceções e adicionais', 'Relatórios gerenciais', 'Pendências administrativas', 'Usuários e acessos', 'Logs de auditoria'] },
  { perfil: 'ADMINISTRADOR', visiveis: ['Painel gerencial', 'Frequência diária', 'Relatórios gerenciais', 'Configurações do sistema', 'Logs de auditoria', 'Usuários e acessos'], ausentes: ['Empresas contratadas'] },
];

it.each(matriz)('mostra apenas capítulos pertinentes ao perfil $perfil', async ({ perfil, visiveis, ausentes }) => {
  auth.user = usuario(perfil);
  abrir();
  const indice = within(await sumario());
  expect(indice.getByRole('link', { name: 'Meu perfil e segurança' })).toBeInTheDocument();
  for (const nome of visiveis) expect(indice.getByRole('link', { name: nome })).toBeInTheDocument();
  for (const nome of ausentes) expect(indice.queryByRole('link', { name: nome })).not.toBeInTheDocument();
});

it('não abre uma seção vedada por URL nem encontra seu conteúdo pela pesquisa', async () => {
  abrir('/manual#configuracoes-sistema');
  await sumario();
  expect(screen.getByText('Este capítulo não está disponível para seu perfil.')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Abrir Configurações do sistema' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar no manual' }), { target: { value: 'Configurações do sistema' } });
  expect(screen.getByText('Nenhum capítulo encontrado.')).toBeInTheDocument();
  expect(screen.queryByText('Configurações do sistema', { exact: true })).not.toBeInTheDocument();
});

it('localiza conteúdo autorizado sem acentos e recupera o sumário ao limpar a busca', async () => {
  abrir();
  const indice = within(await sumario());
  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar no manual' }), { target: { value: 'frequencia diaria' } });
  expect(indice.getByRole('link', { name: 'Frequência diária' })).toBeInTheDocument();
  expect(indice.queryByRole('link', { name: 'Meu perfil e segurança' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Limpar busca' }));
  expect(indice.getByRole('link', { name: 'Meu perfil e segurança' })).toBeInTheDocument();
});

it('mantém o capítulo no endereço, move o foco e retorna ao topo do manual', async () => {
  abrir('/manual#contratos-efetivo');
  await screen.findByRole('heading', { name: 'Contratos e efetivo', level: 2 });
  fireEvent.click(within(await sumario()).getByRole('link', { name: 'Frequência diária' }));
  expect(screen.getByLabelText('Rota atual')).toHaveTextContent('/manual#frequencia-diaria');
  expect(screen.getByRole('heading', { name: 'Frequência diária', level: 2 })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Voltar ao topo do manual' }));
  expect(screen.getByRole('heading', { name: 'Manual de uso', level: 1 })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Voltar no histórico do navegador' }));
  expect(screen.getByRole('heading', { name: 'Contratos e efetivo', level: 2 })).toHaveFocus();
});

it('voltar ao topo rola até o início do manual, acima do título', async () => {
  abrir('/manual#frequencia-diaria');
  const inicio = await screen.findByRole('region', { name: 'Manual de uso' });
  const rolarAteInicio = vi.fn();
  Object.defineProperty(inicio, 'scrollIntoView', { value: rolarAteInicio });
  fireEvent.click(screen.getByRole('button', { name: 'Voltar ao topo do manual' }));
  expect(rolarAteInicio).toHaveBeenCalledWith({ block: 'start' });
});

it('o atalho do capítulo abre a rota real correspondente', async () => {
  abrir('/manual#frequencia-diaria');
  fireEvent.click(await screen.findByRole('link', { name: 'Abrir Frequência diária' }));
  expect(screen.getByLabelText('Rota atual')).toHaveTextContent('/frequencia');
  expect(screen.queryByRole('navigation', { name: 'Sumário do manual' })).not.toBeInTheDocument();
});

it('Presidente recebe a prévia administrativa sem instruções de emissão formal', async () => {
  auth.user = usuario('PRESIDENTE');
  abrir('/manual#emissoes-administrativas');
  expect(await screen.findByRole('heading', { name: 'Consultar uma prévia' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Emitir uma versão formal' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar no manual' }), { target: { value: 'emitir uma versao formal' } });
  expect(screen.getByText('Nenhum capítulo encontrado.')).toBeInTheDocument();
});

it('Gestor local recebe instruções de emissão formal no mesmo capítulo', async () => {
  auth.user = usuario('GESTOR_LOCAL');
  abrir('/manual#emissoes-administrativas');
  expect(await screen.findByRole('heading', { name: 'Emitir uma versão formal' })).toBeInTheDocument();
});

interface FrequenciaPorPerfil {
  perfil: PerfilAcesso;
  presente: readonly string[];
  ausente: readonly string[];
}

const frequenciaPorPerfil: readonly FrequenciaPorPerfil[] = [
  { perfil: 'OPERACIONAL', presente: ['Registrar e corrigir dentro do prazo', 'Solicitar revisão de um registro'], ausente: ['Retificar ou decidir um pedido de revisão'] },
  { perfil: 'GESTOR_LOCAL', presente: ['Retificar ou decidir um pedido de revisão'], ausente: ['Solicitar revisão de um registro'] },
  { perfil: 'ADMINISTRADOR', presente: ['Consultar a grade do dia'], ausente: ['Registrar e corrigir dentro do prazo', 'Solicitar revisão de um registro', 'Retificar ou decidir um pedido de revisão'] },
];

it.each(frequenciaPorPerfil)('documenta a frequência com a escrita real de $perfil', async ({ perfil, presente, ausente }) => {
  auth.user = usuario(perfil);
  abrir('/manual#frequencia-diaria');
  await sumario();
  for (const nome of presente) expect(screen.getByRole('heading', { name: nome })).toBeInTheDocument();
  for (const nome of ausente) expect(screen.queryByRole('heading', { name: nome })).not.toBeInTheDocument();
});

it('Presidente recebe a consulta de ocorrência por ID e não a busca geral nem a escrita', async () => {
  auth.user = usuario('PRESIDENTE');
  abrir('/manual#ocorrencias');
  expect(await screen.findByRole('heading', { name: 'Consultar uma ocorrência por ID' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Buscar pelo colaborador' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Registrar uma ocorrência' })).not.toBeInTheDocument();
});

it('não conserva capítulos da conta anterior depois de trocar a sessão', async () => {
  auth.user = usuario('ADMINISTRADOR');
  const arvore = <MemoryRouter initialEntries={['/manual#logs-auditoria']}><Aplicacao /></MemoryRouter>;
  const vista = render(arvore);
  expect(await screen.findByRole('heading', { name: 'Logs de auditoria', level: 2 })).toBeInTheDocument();
  auth.user = usuario('OPERACIONAL');
  auth.geracaoSessao += 1;
  vista.rerender(<MemoryRouter initialEntries={['/manual#logs-auditoria']}><Aplicacao /></MemoryRouter>);
  expect(await screen.findByText('Este capítulo não está disponível para seu perfil.')).toBeInTheDocument();
  expect(screen.queryByText('Logs de auditoria', { exact: true })).not.toBeInTheDocument();
});

it('não monta o manual ao abrir o endereço sem autenticação', async () => {
  auth.user = null;
  abrir('/manual#logs-auditoria');
  expect(await screen.findByRole('heading', { name: 'Entrada no SGT' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Sumário do manual' })).not.toBeInTheDocument();
});

it('não exibe orientação administrativa para uma sessão com perfil e autoridade divergentes', async () => {
  auth.user = { ...usuario('OPERACIONAL'), autoridade: 'PERFIL_ADMINISTRADOR' };
  abrir('/manual#logs-auditoria');
  expect(await screen.findByRole('heading', { name: 'Acesso não autorizado' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Manual de uso' })).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Sumário do manual' })).not.toBeInTheDocument();
});

interface CasoAtalhoPorPerfil {
  readonly perfil: PerfilAcesso;
  readonly tarefa: string;
  readonly destino: string;
  readonly tituloDaSecao: string;
}

const tarefasPorPerfil: readonly CasoAtalhoPorPerfil[] = [
  { perfil: 'OPERACIONAL', tarefa: 'Solicitar revisão', destino: 'frequencia-diaria/solicitar-revisao', tituloDaSecao: 'Solicitar revisão de um registro' },
  { perfil: 'GESTOR_LOCAL', tarefa: 'Publicar um contrato', destino: 'contratos-efetivo/publicar', tituloDaSecao: 'Cadastrar e publicar um contrato' },
  { perfil: 'GESTOR_ESTADUAL', tarefa: 'Gerenciar gestores locais', destino: 'usuarios-acessos/gestores-locais', tituloDaSecao: 'Gerenciar gestores locais' },
  { perfil: 'GESTOR_NACIONAL', tarefa: 'Gerenciar gestores estaduais', destino: 'usuarios-acessos/gestores-estaduais', tituloDaSecao: 'Gerenciar gestores estaduais' },
  { perfil: 'PRESIDENTE', tarefa: 'Comparar totais nacionais', destino: 'painel-gerencial/totais-nacionais', tituloDaSecao: 'Ler os totais nacionais' },
  { perfil: 'ADMINISTRADOR', tarefa: 'Conferir um parâmetro', destino: 'configuracoes-sistema/conferir-parametro', tituloDaSecao: 'Conferir um parâmetro administrativo' },
];

it.each(tarefasPorPerfil)('leva $perfil da entrada por tarefa aos passos corretos com foco e endereço copiável', async (caso) => {
  auth.user = usuario(caso.perfil);
  abrir();
  await sumario();
  const tarefas = within(screen.getByRole('navigation', { name: 'Tarefas do seu perfil' }));
  expect(tarefas.getAllByRole('link')).toHaveLength(3);
  fireEvent.click(tarefas.getByRole('link', { name: caso.tarefa }));
  expect(screen.getByLabelText('Rota atual')).toHaveTextContent(`/manual#${caso.destino}`);
  expect(screen.getByRole('heading', { name: caso.tituloDaSecao, level: 3 })).toHaveFocus();
});

it('a busca mostra a tarefa encontrada sem interromper a leitura, e mantém termo, foco de retorno e histórico', async () => {
  abrir('/manual#contratos-efetivo');
  const indice = within(await sumario());
  const campo = indice.getByRole('searchbox', { name: 'Buscar no manual' });
  campo.focus();
  fireEvent.change(campo, { target: { value: 'solicitar revisao' } });
  expect(screen.getByRole('article', { name: 'Contratos e efetivo' })).toBeInTheDocument();
  expect(campo).toHaveFocus();
  fireEvent.click(indice.getByRole('link', { name: 'Solicitar revisão de um registro' }));
  expect(screen.getByRole('heading', { name: 'Solicitar revisão de um registro', level: 3 })).toHaveFocus();
  expect(campo).toHaveValue('solicitar revisao');
  fireEvent.click(screen.getByRole('button', { name: 'Voltar à busca' }));
  expect(campo).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Voltar no histórico do navegador' }));
  expect(screen.getByRole('heading', { name: 'Contratos e efetivo', level: 2 })).toHaveFocus();
  expect(campo).toHaveValue('solicitar revisao');
});

it('a busca vazia de resultados mantém o capítulo aberto e permite recomeçar sem perder o foco', async () => {
  abrir('/manual#contratos-efetivo');
  const indice = within(await sumario());
  const campo = indice.getByRole('searchbox');
  fireEvent.change(campo, { target: { value: 'nenhumresultado987' } });
  expect(indice.getByText('Nenhum capítulo encontrado.')).toBeInTheDocument();
  expect(screen.getByRole('article', { name: 'Contratos e efetivo' })).toBeInTheDocument();
  fireEvent.click(indice.getByRole('button', { name: 'Limpar busca' }));
  expect(campo).toHaveValue('');
  expect(campo).toHaveFocus();
  expect(indice.getByRole('link', { name: 'Contratos e efetivo' })).toHaveAttribute('aria-current', 'location');
});

it('o índice do capítulo salta à tarefa autorizada e marca sua posição sem trocar de capítulo', async () => {
  abrir('/manual#frequencia-diaria');
  await sumario();
  const indice = within(screen.getByRole('navigation', { name: 'Neste capítulo' }));
  const fechar = indice.getByRole('link', { name: 'Conferir um fechamento' });
  fireEvent.click(fechar);
  expect(fechar).toHaveAttribute('aria-current', 'location');
  expect(screen.getByRole('heading', { name: 'Conferir um fechamento', level: 3 })).toHaveFocus();
  const lateral = within(await sumario());
  expect(lateral.getByRole('link', { name: 'Frequência diária' })).toHaveAttribute('aria-current', 'location');
});

it('não resolve uma tarefa de escrita negocial por link direto de um perfil que só consulta', async () => {
  auth.user = usuario('PRESIDENTE');
  abrir('/manual#emissoes-administrativas/emitir-versao');
  await sumario();
  expect(screen.getByText('Esta tarefa não está disponível para seu perfil.')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Emitir uma versão formal' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Emitir uma versão formal' })).not.toBeInTheDocument();
});

it('uma troca de conta do mesmo perfil não herda a pesquisa da pessoa anterior', async () => {
  const vista = abrir();
  const campo = within(await sumario()).getByRole('searchbox');
  fireEvent.change(campo, { target: { value: 'solicitar revisao' } });
  auth.user = { ...usuario('OPERACIONAL'), username: 'outra-conta-sintetica' };
  auth.geracaoSessao += 1;
  vista.rerender(<MemoryRouter initialEntries={['/manual']}><ControlesDaRota /><Aplicacao /></MemoryRouter>);
  expect(within(await sumario()).getByRole('searchbox')).toHaveValue('');
});

it('Admin encontra o grupo de sua rotina antes das consultas, mesmo quando a busca oculta a linha atual', async () => {
  auth.user = usuario('ADMINISTRADOR');
  abrir('/manual#configuracoes-sistema');
  const indice = within(await sumario());
  expect(indice.getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('Acessos e segurança');
  const campo = indice.getByRole('searchbox');
  campo.focus();
  fireEvent.change(campo, { target: { value: 'absenteismo' } });
  expect(indice.queryByRole('link', { name: 'Configurações do sistema' })).not.toBeInTheDocument();
  expect(indice.getByLabelText('Capítulo em leitura')).toHaveTextContent('Configurações do sistema');
  fireEvent.keyDown(campo, { key: 'Escape' });
  expect(campo).toHaveFocus();
  expect(campo).toHaveValue('');
  expect(indice.getByRole('link', { name: 'Configurações do sistema' })).toHaveAttribute('aria-current', 'location');
});

it('o passo a passo distingue pedir revisão de alterar a marcação', async () => {
  abrir('/manual#frequencia-diaria/solicitar-revisao');
  await sumario();
  const secao = within(screen.getByRole('region', { name: 'Solicitar revisão de um registro' }));
  expect(secao.getByRole('note', { name: 'Como conferir' })).toHaveTextContent(/não (altera|muda) a marcação/i);
});


it('a tarefa de conferir um parâmetro ensina só a consultar; salvar fica em uma seção separada', async () => {
  auth.user = usuario('ADMINISTRADOR');
  abrir('/manual#configuracoes-sistema/conferir-parametro');
  const consulta = await screen.findByRole('region', { name: 'Conferir um parâmetro administrativo' });
  expect(consulta).toHaveTextContent(/sem salvar/i);
  expect(consulta).not.toHaveTextContent('Salvar configurações');
  const alteracao = screen.getByRole('region', { name: 'Alterar um parâmetro administrativo' });
  expect(alteracao).toHaveTextContent('Salvar configurações');
  expect(within(alteracao).getByRole('note', { name: 'Como conferir' })).toHaveTextContent('Configurações administrativas atualizadas.');
});

it('ensina a publicar o contrato com os rótulos de data, SEI, prévia, impactos e confirmação de sessão', async () => {
  auth.user = usuario('GESTOR_LOCAL');
  abrir('/manual#contratos-efetivo/publicar');
  const publicar = await screen.findByRole('region', { name: 'Cadastrar e publicar um contrato' });
  expect(publicar).toHaveTextContent('Data da publicação');
  expect(publicar).toHaveTextContent('Referência SEI');
  expect(publicar).toHaveTextContent('Gerar prévia');
  expect(publicar).toHaveTextContent('Confirmo os impactos apresentados para esta intenção.');
  expect(publicar).toHaveTextContent('Continuar e confirmar senha');
  expect(publicar).toHaveTextContent(/senha.*se solicitada/i);
});

const perfisSomenteLeitura: readonly PerfilAcesso[] = ['ADMINISTRADOR', 'GESTOR_NACIONAL', 'GESTOR_ESTADUAL'];

it.each(perfisSomenteLeitura)('no acesso de %s não promete grade ou fechamento sem lotação e turno', async (perfil) => {
  auth.user = usuario(perfil);
  abrir('/manual#frequencia-diaria');
  const grade = await screen.findByRole('region', { name: 'Consultar a grade do dia' });
  expect(grade).toHaveTextContent(/sem lotação e turno.*não é carregada/i);
  const alternativa = screen.getByRole('region', { name: 'Consultar a frequência mensal' });
  expect(within(alternativa).getByRole('link', { name: 'Abrir Frequência mensal' })).toHaveAttribute('href', '/relatorio-mensal');
  expect(alternativa).toHaveTextContent(/não (exibe|substitui).*fechamento/i);
  expect(screen.queryByRole('region', { name: 'Registrar e corrigir dentro do prazo' })).not.toBeInTheDocument();
});


function simularCatalogoDeMidias(dados: readonly unknown[]): void {
  api.defaults.adapter = async (config) => {
    const alvo = new URL(config.url ?? '', window.location.origin);
    if (alvo.pathname !== '/api/manual/midias' || alvo.origin !== window.location.origin) {
      throw new Error('Requisição não prevista neste teste: ' + config.url);
    }
    return { config, status: 200, statusText: 'OK', headers: {}, data: { status: 200, data: dados } };
  };
}

const publicacaoOperacional = {
  idJornada: 'frequencia-operacional',
  duracaoMs: 120_000,
  passos: [
    { id: 'p01', inicioMs: 0 },
    { id: 'p02', inicioMs: 13_250 },
    { id: 'p03', inicioMs: 41_000 },
    { id: 'p04', inicioMs: 69_000 },
    { id: 'p05', inicioMs: 97_000 },
  ],
};

interface CasoJornadaDidatica {
  readonly perfil: PerfilAcesso;
  readonly capituloETarefa: string;
  readonly titulo: string;
}

const jornadasDidaticasPorPerfil: readonly CasoJornadaDidatica[] = [
  { perfil: 'OPERACIONAL', capituloETarefa: 'frequencia-diaria/lancar-por-vinculo', titulo: 'Registrar uma presença' },
  { perfil: 'GESTOR_LOCAL', capituloETarefa: 'contratos-efetivo/publicar', titulo: 'Publicar um rascunho de contrato' },
  { perfil: 'GESTOR_ESTADUAL', capituloETarefa: 'frequencia-diaria/grade-do-dia', titulo: 'Consultar a frequência da sua SE' },
  { perfil: 'GESTOR_NACIONAL', capituloETarefa: 'relatorios-gerenciais/frequencia-mensal', titulo: 'Gerar um relatório de frequência' },
  { perfil: 'PRESIDENTE', capituloETarefa: 'emissoes-administrativas/consultar-previa', titulo: 'Gerar uma prévia nacional' },
  { perfil: 'ADMINISTRADOR', capituloETarefa: 'configuracoes-sistema/conferir-parametro', titulo: 'Conferir os parâmetros do SGT' },
  { perfil: 'OPERACIONAL', capituloETarefa: 'frequencia-diaria/solicitar-revisao', titulo: 'Pedir revisão de uma frequência' },
  { perfil: 'GESTOR_LOCAL', capituloETarefa: 'frequencia-diaria/decidir-revisao', titulo: 'Decidir uma revisão de frequência' },
];

it.each(jornadasDidaticasPorPerfil)('$perfil tem uma jornada própria e um roteiro textual utilizável sem mídia', async ({ perfil, capituloETarefa, titulo }) => {
  auth.user = usuario(perfil);
  simularCatalogoDeMidias([]);
  abrir();
  const entrada = within(await screen.findByRole('navigation', { name: 'Jornadas guiadas' }));
  fireEvent.click(entrada.getByRole('link', { name: titulo }));
  expect(screen.getByLabelText('Rota atual')).toHaveTextContent('/manual#' + capituloETarefa);
  const roteiro = within(await screen.findByRole('region', { name: titulo }));
  expect(roteiro.getByText('Antes de começar')).toBeInTheDocument();
  expect(roteiro.getAllByText('Resultado esperado').length).toBeGreaterThanOrEqual(3);
  expect(roteiro.queryByRole('button', { name: 'Assistir ao vídeo' })).not.toBeInTheDocument();
  expect(roteiro.queryAllByRole('img')).toHaveLength(0);
});

it('respeita o perfil mesmo se o catálogo de mídia devolver outra jornada', async () => {
  auth.user = usuario('PRESIDENTE');
  simularCatalogoDeMidias([publicacaoOperacional]);
  abrir('/manual#emissoes-administrativas/consultar-previa');
  await screen.findByRole('region', { name: 'Gerar uma prévia nacional' });
  expect(screen.queryByRole('navigation', { name: 'Jornadas guiadas' })?.textContent).not.toContain('Registrar uma presença');
  expect(screen.queryByRole('button', { name: 'Assistir ao vídeo' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Ampliar captura/ })).not.toBeInTheDocument();
});

it('usa mídia autenticada do mesmo sistema, legendas pt-BR e marcadores reais do vídeo', async () => {
  simularCatalogoDeMidias([{ ...publicacaoOperacional, url: 'https://nao-confiavel.invalid/video.mp4' }]);
  abrir('/manual#frequencia-diaria/lancar-por-vinculo');
  const roteiro = within(await screen.findByRole('region', { name: 'Registrar uma presença' }));
  const link = await roteiro.findByRole('link', { name: 'Ampliar captura do passo 1' });
  expect(link).toHaveAttribute('href', '/api/manual/midias/frequencia-operacional/p01.png');
  expect(roteiro.getByRole('img', { name: /Controle de Frequência/ })).toHaveAttribute('src', link.getAttribute('href'));
  fireEvent.click(roteiro.getByRole('button', { name: 'Assistir ao vídeo' }));
  const video = roteiro.getByLabelText('Vídeo: Registrar uma presença');
  expect(video).toBeInstanceOf(HTMLVideoElement);
  expect(video.getAttribute('src')).toBe('/api/manual/midias/frequencia-operacional/jornada.mp4');
  const track = video.querySelector('track');
  expect(track).toHaveAttribute('kind', 'captions');
  expect(track).toHaveAttribute('srclang', 'pt-BR');
  expect(track).toHaveAttribute('src', '/api/manual/midias/frequencia-operacional/legendas.vtt');
  if (!track) throw new Error('Faixa de legenda indisponível.');
  fireEvent.error(track);
  expect(roteiro.getByText(/Não foi possível carregar as legendas/)).toBeInTheDocument();
  if (!(video instanceof HTMLVideoElement)) throw new Error('O controle nativo de vídeo não abriu.');
  Object.defineProperty(video, 'readyState', { value: 1 });
  Object.defineProperty(video, 'duration', { value: 120 });
  fireEvent.click(roteiro.getByRole('button', { name: /^Passo 3 · 0:41/ }));
  expect(video.currentTime).toBeCloseTo(41);
  fireEvent.error(video);
  expect(roteiro.getByText(/Não foi possível reproduzir o vídeo/)).toBeInTheDocument();
  expect(roteiro.getByText(/o passo a passo continua disponível/i)).toBeInTheDocument();
});

const fronteirasDeLegenda = [
  {
    perfil: 'ADMINISTRADOR', idJornada: 'parametros-consulta-admin', rota: 'configuracoes-sistema/conferir-parametro',
    titulo: 'Conferir os parâmetros do SGT', duracaoMs: 73_840, marcadores: [0, 28_118, 49_722],
    inicioAnterior: 19.644, fimAtual: 32.481, inicioFinal: 63.430,
  },
  {
    perfil: 'OPERACIONAL', idJornada: 'frequencia-operacional', rota: 'frequencia-diaria/lancar-por-vinculo',
    titulo: 'Registrar uma presença', duracaoMs: 136_720, marcadores: [0, 16_966, 44_180, 79_442, 99_822],
    inicioAnterior: 9.427, fimAtual: 20.902, inicioFinal: 127.020,
  },
] as const;

it.each(fronteirasDeLegenda)('salta ao início exato da etapa com só a legenda nova para $perfil', async (caso) => {
  auth.user = usuario(caso.perfil);
  simularCatalogoDeMidias([{
    idJornada: caso.idJornada,
    duracaoMs: caso.duracaoMs,
    passos: caso.marcadores.map((inicioMs, indice) => ({ id: 'p0' + (indice + 1), inicioMs })),
  }]);
  abrir('/manual#' + caso.rota);
  const roteiro = within(await screen.findByRole('region', { name: caso.titulo }));
  fireEvent.click(await roteiro.findByRole('button', { name: 'Assistir ao vídeo' }));
  const video = roteiro.getByLabelText('Vídeo: ' + caso.titulo);
  const faixa = video.querySelector('track');
  if (!(video instanceof HTMLVideoElement) || !faixa) throw new Error('Player nativo indisponível');
  const instante = caso.marcadores[1] / 1000;
  const anterior = { startTime: caso.inicioAnterior, endTime: instante, text: 'Instrução anterior' };
  const atual = { startTime: instante, endTime: caso.fimAtual, text: 'Esta é a instrução desta etapa', line: 8 };
  const ultima = { startTime: caso.inicioFinal, endTime: caso.duracaoMs / 1000, text: 'Instrução final' };
  const cues = [anterior, atual, ultima];
  Object.defineProperty(faixa, 'track', { value: { cues } });
  fireEvent.load(faixa);
  const fimNormalizado = anterior.endTime;
  fireEvent.load(faixa);
  expect(anterior.endTime).toBe(fimNormalizado);
  expect(anterior.startTime).toBe(caso.inicioAnterior);
  expect(anterior.endTime).toBeCloseTo(instante - 0.001, 8);
  expect(atual).toEqual({
    startTime: instante, endTime: caso.fimAtual, text: 'Esta é a instrução desta etapa', line: 8,
  });
  expect(ultima.endTime).toBe(caso.duracaoMs / 1000);

  // O clique pode acontecer mesmo antes dos metadados do MP4.
  const iniciarReproducao = vi.spyOn(video, 'play');
  fireEvent.click(roteiro.getByRole('button', { name: /^Passo 2 ·/ }));
  expect(video.currentTime).toBe(0);
  Object.defineProperty(video, 'readyState', { value: 1 });
  Object.defineProperty(video, 'duration', { value: caso.duracaoMs / 1000 });
  fireEvent.loadedMetadata(video);
  expect(video.currentTime).toBe(instante);
  expect(video).not.toHaveAttribute('autoplay');
  expect(iniciarReproducao).not.toHaveBeenCalled();
  expect(cues.filter((cue) => cue.startTime <= video.currentTime && video.currentTime <= cue.endTime))
    .toEqual([atual]);
});

it('não oferece arquivos se a minutagem recebida não corresponde aos passos da jornada', async () => {
  simularCatalogoDeMidias([{
    ...publicacaoOperacional,
    passos: [{ id: 'p01', inicioMs: 0 }, { id: 'p02', inicioMs: 320 }],
  }]);
  abrir('/manual#frequencia-diaria/lancar-por-vinculo');
  const roteiro = within(await screen.findByRole('region', { name: 'Registrar uma presença' }));
  expect(await roteiro.findByText(/Ainda não há vídeo nem capturas publicados/)).toBeInTheDocument();
  expect(roteiro.queryByRole('button', { name: 'Assistir ao vídeo' })).not.toBeInTheDocument();
  expect(roteiro.queryByRole('link', { name: /Ampliar captura/ })).not.toBeInTheDocument();
});

it('mantém as capturas da solicitação separadas da outra jornada do mesmo perfil', async () => {
  simularCatalogoDeMidias([publicacaoOperacional, {
    idJornada: 'revisao-solicitar-operacional',
    duracaoMs: 100_000,
    passos: [
      { id: 'p01', inicioMs: 0 }, { id: 'p02', inicioMs: 20_000 },
      { id: 'p03', inicioMs: 42_500 }, { id: 'p04', inicioMs: 72_500 },
    ],
  }]);
  abrir('/manual#frequencia-diaria/solicitar-revisao');
  const revisao = within(await screen.findByRole('region', { name: 'Pedir revisão de uma frequência' }));
  expect(await revisao.findByRole('link', { name: 'Ampliar captura do passo 4' }))
    .toHaveAttribute('href', '/api/manual/midias/revisao-solicitar-operacional/p04.png');
  expect(revisao.queryByRole('link', { name: 'Ampliar captura do passo 5' })).not.toBeInTheDocument();
  expect(revisao.getByText(/Aguardando Gestor Local identifica/)).toBeInTheDocument();
  const presenca = within(screen.getByRole('region', { name: 'Registrar uma presença' }));
  expect(await presenca.findByRole('link', { name: 'Ampliar captura do passo 5' }))
    .toHaveAttribute('href', '/api/manual/midias/frequencia-operacional/p05.png');
});
