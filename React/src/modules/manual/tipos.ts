import type { AuthenticatedUser } from '../../contracts/auth';
import type { PerfilAcesso } from '../../contracts/java';

export type GrupoManual = 'Indicadores e relatórios' | 'Operação' | 'Cadastros' | 'Acessos e segurança';

export type IdCapituloManual =
  | 'painel-gerencial' | 'relatorios-gerenciais' | 'emissoes-administrativas'
  | 'painel-executivo' | 'relatorio-executivo'
  | 'frequencia-diaria' | 'excecoes-adicionais' | 'ocorrencias' | 'pendencias-administrativas' | 'pessoas-vinculos'
  | 'contratos-efetivo' | 'empresas-contratadas' | 'historico-provas' | 'feriados-folgas' | 'lotacoes-turnos'
  | 'estrutura-organizacional' | 'catalogos-operacionais' | 'meu-perfil' | 'usuarios-acessos'
  | 'permissoes-excepcionais' | 'configuracoes-sistema' | 'logs-auditoria';

type RotaTelaManual =
  | '/painel' | '/painel-executivo' | '/relatorio-executivo' | '/frequencia' | '/frequencia-ajustes' | '/ocorrencias' | '/pendencias'
  | '/pessoas' | '/contratos' | '/empresas-contratadas' | '/historico'
  | '/relatorios' | '/relatorio-mensal' | '/relatorio-absenteismo' | '/relatorios-administrativos'
  | '/calendario-folgas' | '/lotacoes' | '/turnos' | '/estrutura-organizacional'
  | '/cargos' | '/tipos-contratacao' | '/status-empregados'
  | '/perfil' | '/gestao-usuarios' | '/permissoes-excepcionais' | '/configuracoes-sistema' | '/logs';

export interface TelaManual {
  readonly rota: RotaTelaManual;
  readonly rotulo: string;
}

export interface PassoManual {
  readonly titulo: string;
  readonly instrucao: string;
}

export interface SecaoManual {
  /** Identificador estável da tarefa, independente de ordem, perfil e redação. */
  readonly id: string;
  readonly jornada?: JornadaDidatica;
  readonly conferencia?: string;
  readonly titulo: string;
  readonly passos: readonly PassoManual[];
  readonly aviso?: string;
  readonly tela?: TelaManual;
}

export interface CapituloManual {
  readonly id: IdCapituloManual;
  readonly grupo: GrupoManual;
  readonly titulo: string;
  readonly resumo: string;
  readonly termos?: readonly string[];
  readonly tela?: TelaManual;
  readonly secoes: readonly SecaoManual[];
}

type PermissaoManual = (usuario: AuthenticatedUser) => boolean;

export type IdJornadaDidatica = 'frequencia-operacional' | 'contrato-publicacao-local'
  | 'frequencia-leitura-estadual' | 'frequencia-mensal-nacional'
  | 'parametros-consulta-admin' | 'revisao-solicitar-operacional' | 'revisao-decidir-local';

export type IdPassoDidatico = 'p01' | 'p02' | 'p03' | 'p04' | 'p05' | 'p06' | 'p07' | 'p08' | 'p09';

export interface CapturaDidatica {
  readonly descricao: string;
}

export interface PassoDidatico {
  readonly id: IdPassoDidatico;
  readonly titulo: string;
  readonly acao: string;
  readonly resultado: string;
  readonly captura: CapturaDidatica;
}

export interface JornadaDidatica {
  readonly id: IdJornadaDidatica;
  readonly perfil: PerfilAcesso;
  readonly idCapitulo: IdCapituloManual;
  readonly idSecao: string;
  readonly titulo: string;
  readonly antes: readonly string[];
  readonly passos: readonly PassoDidatico[];
}

export interface MarcadorMidiaManual {
  readonly id: IdPassoDidatico;
  readonly inicioMs: number;
}

export interface MidiaPublicadaManual {
  readonly idJornada: IdJornadaDidatica;
  readonly duracaoMs: number;
  readonly passos: readonly MarcadorMidiaManual[];
}

export interface RegraSecaoManual extends Omit<SecaoManual, 'jornada'> {
  readonly permitir?: PermissaoManual;
}

export interface RegraCapituloManual extends Omit<CapituloManual, 'secoes'> {
  readonly permitir: PermissaoManual;
  readonly secoes: readonly RegraSecaoManual[];
}

export interface SugestaoManual {
  readonly idCapitulo: IdCapituloManual;
  readonly idSecao: string;
  readonly rotulo: string;
}

export interface ApresentacaoManual {
  readonly introducao: string;
  readonly capituloInicial: IdCapituloManual;
  readonly sugestoes: readonly SugestaoManual[];
}

export interface TarefaSugeridaManual {
  readonly capitulo: CapituloManual;
  readonly secao: SecaoManual;
  readonly rotulo: string;
}

export interface ManualDoPerfil extends Omit<ApresentacaoManual, 'sugestoes'> {
  readonly perfil: PerfilAcesso;
  readonly capitulos: readonly CapituloManual[];
  readonly tarefas: readonly TarefaSugeridaManual[];
  readonly jornadas: readonly JornadaDidatica[];
}

export interface ItemSumarioManual {
  readonly capitulo: CapituloManual;
  readonly tarefaEncontrada?: SecaoManual;
}

export interface GrupoSumarioManual {
  readonly rotulo: GrupoManual;
  readonly itens: readonly ItemSumarioManual[];
}

export interface ResultadoBuscaManual {
  readonly total: number;
  readonly grupos: readonly GrupoSumarioManual[];
}

export function passo(titulo: string, instrucao: string): PassoManual {
  return { titulo, instrucao };
}
