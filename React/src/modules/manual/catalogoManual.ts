import type { AuthenticatedUser } from '../../contracts/auth';
import type { PerfilAcesso } from '../../contracts/java';
import { perfilDoManual } from './acessoManual';
import { acessos } from './conteudoAcessos';
import { cadastros, indicadores } from './conteudoGestao';
import { operacao } from './conteudoOperacao';
import { roteirosManual } from './roteirosManual';
import type {
  ApresentacaoManual, CapituloManual, GrupoManual, GrupoSumarioManual, IdCapituloManual, ItemSumarioManual,
  ManualDoPerfil, RegraCapituloManual, ResultadoBuscaManual, SecaoManual, SugestaoManual, TarefaSugeridaManual,
} from './tipos';

const sugestao = (idCapitulo: IdCapituloManual, idSecao: string, rotulo: string): SugestaoManual =>
  ({ idCapitulo, idSecao, rotulo });

const apresentacoes: Readonly<Record<PerfilAcesso, ApresentacaoManual>> = {
  OPERACIONAL: {
    introducao: 'Confira a escala, registre a frequência e consulte ocorrências nas lotações e turnos da sua conta.',
    capituloInicial: 'frequencia-diaria',
    sugestoes: [
      sugestao('frequencia-diaria', 'lancar-por-vinculo', 'Registrar frequência'),
      sugestao('frequencia-diaria', 'solicitar-revisao', 'Solicitar revisão'),
      sugestao('ocorrencias', 'consultar-por-id', 'Consultar uma ocorrência'),
    ],
  },
  GESTOR_LOCAL: {
    introducao: 'Organize contratos e vínculos, acompanhe a frequência e gerencie os acessos operacionais da sua Gestão Local.',
    capituloInicial: 'contratos-efetivo',
    sugestoes: [
      sugestao('contratos-efetivo', 'publicar', 'Publicar um contrato'),
      sugestao('pessoas-vinculos', 'cadastrar-vinculo', 'Cadastrar um vínculo'),
      sugestao('frequencia-diaria', 'decidir-revisao', 'Decidir uma revisão'),
    ],
  },
  GESTOR_ESTADUAL: {
    introducao: 'Consulte indicadores e relatórios da sua Superintendência Estadual e gerencie as contas dos gestores locais.',
    capituloInicial: 'painel-gerencial',
    sugestoes: [
      sugestao('painel-gerencial', 'visao-periodo', 'Comparar períodos'),
      sugestao('relatorios-gerenciais', 'absenteismo', 'Calcular o absenteísmo'),
      sugestao('usuarios-acessos', 'gestores-locais', 'Gerenciar gestores locais'),
    ],
  },
  GESTOR_NACIONAL: {
    introducao: 'Compare indicadores nacionais, consulte relatórios e gerencie as contas dos gestores estaduais.',
    capituloInicial: 'painel-gerencial',
    sugestoes: [
      sugestao('painel-gerencial', 'visao-periodo', 'Comparar períodos'),
      sugestao('relatorios-gerenciais', 'frequencia-mensal', 'Gerar a frequência mensal'),
      sugestao('usuarios-acessos', 'gestores-estaduais', 'Gerenciar gestores estaduais'),
    ],
  },
  PRESIDENTE: {
    introducao: 'Acompanhe indicadores nacionais, compare as unidades federativas e baixe o relatório consolidado, sem dados individuais.',
    capituloInicial: 'painel-executivo',
    sugestoes: [
      sugestao('painel-executivo', 'selecionar-recorte', 'Escolher a competência e o corte'),
      sugestao('painel-executivo', 'ler-indicadores', 'Ler os totais nacionais'),
      sugestao('relatorio-executivo', 'baixar-consolidado', 'Baixar o relatório consolidado'),
    ],
  },
  ADMINISTRADOR: {
    introducao: 'Administre acessos, parâmetros e auditoria. A administração técnica não autoriza alterar registros de contratos ou frequência.',
    capituloInicial: 'usuarios-acessos',
    sugestoes: [
      sugestao('usuarios-acessos', 'contas-tecnicas', 'Gerenciar contas'),
      sugestao('configuracoes-sistema', 'conferir-parametro', 'Conferir um parâmetro'),
      sugestao('logs-auditoria', 'localizar-operacao', 'Consultar logs'),
    ],
  },
};

const grupos: readonly GrupoManual[] = ['Indicadores e relatórios', 'Operação', 'Cadastros', 'Acessos e segurança'];
const catalogo: readonly RegraCapituloManual[] = [...indicadores, ...operacao, ...cadastros, ...acessos];

export function manualDoUsuario(usuario: AuthenticatedUser): ManualDoPerfil | null {
  const perfil = perfilDoManual(usuario);
  if (!perfil) return null;

  // A autorização da operação continua no Java. Seções são filtradas ANTES
  // de montar busca, índice e atalhos. Sugestões não concedem permissão.
  const capitulos = catalogo.flatMap<CapituloManual>(({ permitir, secoes, ...capitulo }) => {
    if (!permitir(usuario)) return [];
    const liberadas = secoes.flatMap<SecaoManual>(({ permitir: mostrar, ...secao }) => {
      if (mostrar && !mostrar(usuario)) return [];
      const jornada = roteirosManual.find((item) =>
        item.perfil === perfil && item.idCapitulo === capitulo.id && item.idSecao === secao.id);
      return [{ ...secao, jornada }];
    });
    return liberadas.length ? [{ ...capitulo, secoes: liberadas }] : [];
  });
  const { introducao, capituloInicial, sugestoes } = apresentacoes[perfil];
  const tarefas = sugestoes.flatMap<TarefaSugeridaManual>(({ idCapitulo, idSecao, rotulo }) => {
    const capitulo = capitulos.find((item) => item.id === idCapitulo);
    const secao = capitulo?.secoes.find((item) => item.id === idSecao);
    return capitulo && secao ? [{ capitulo, secao, rotulo }] : [];
  });
  const idsDeJornadas = new Set(capitulos.flatMap((item) => item.secoes.flatMap(({ jornada }) => jornada ? [jornada.id] : [])));
  const jornadas = roteirosManual.filter(({ id }) => idsDeJornadas.has(id));
  return { perfil, introducao, capituloInicial, capitulos, tarefas, jornadas };
}

interface SecaoIndexadaManual {
  readonly secao: SecaoManual;
  readonly titulo: string;
  readonly texto: string;
}

interface EntradaBuscaManual {
  readonly capitulo: CapituloManual;
  readonly secoes: readonly SecaoIndexadaManual[];
  readonly texto: string;
}

const normalizar = (texto: string): string => texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');

export function indexarManual(capitulos: readonly CapituloManual[]): readonly EntradaBuscaManual[] {
  return capitulos.map((capitulo) => {
    const secoes = capitulo.secoes.map<SecaoIndexadaManual>((secao) => ({
      secao, titulo: normalizar(secao.titulo),
      texto: normalizar([secao.titulo, secao.aviso, secao.conferencia, secao.tela?.rotulo, secao.jornada?.titulo,
        ...(secao.jornada?.passos.flatMap((passo) => [passo.titulo, passo.acao, passo.resultado]) ?? []),
        ...secao.passos.flatMap((item) => [item.titulo, item.instrucao])].join(' ')),
    }));
    return { capitulo, secoes, texto: normalizar([capitulo.titulo, capitulo.resumo, capitulo.tela?.rotulo,
      ...(capitulo.termos ?? []), ...secoes.map((item) => item.texto)].join(' ')) };
  });
}

export function buscarNoManual(
  indice: readonly EntradaBuscaManual[], busca: string, grupoInicial?: GrupoManual,
): ResultadoBuscaManual {
  const termos = normalizar(busca).trim().split(/\s+/).filter(Boolean);
  const corresponde = (texto: string): boolean => termos.every((termo) => texto.includes(termo));
  const itens = indice.flatMap<ItemSumarioManual>(({ capitulo, texto, secoes }) => {
    if (!corresponde(texto)) return [];
    // O sumário continua compacto; indica a tarefa de título correspondente antes
    // de recorrer ao corpo de uma instrução. Todas as tarefas ficam no artigo.
    const tarefa = termos.length ? (secoes.find((item) => corresponde(item.titulo))
      ?? secoes.find((item) => corresponde(item.texto))) : undefined;
    return [{ capitulo, tarefaEncontrada: tarefa?.secao }];
  });
  const ordem = grupoInicial ? [grupoInicial, ...grupos.filter((grupo) => grupo !== grupoInicial)] : grupos;
  return { total: itens.length, grupos: ordem.flatMap<GrupoSumarioManual>((rotulo) => {
    const correspondentes = itens.filter(({ capitulo }) => capitulo.grupo === rotulo);
    return correspondentes.length ? [{ rotulo, itens: correspondentes }] : [];
  }) };
}
