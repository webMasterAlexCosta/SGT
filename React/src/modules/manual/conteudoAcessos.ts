import {
  eAdministradorTecnico, eGestaoLocal, eGestorEstadual, eGestorNacional,
  podeAcessarAuditoria, podeAcessarPermissoesExcepcionais, podeGerenciarConfiguracoesSistema,
  podeGerenciarPermissoesExcepcionais, podeGerenciarUsuarios, podeVisualizarUsosPermissaoExcepcional,
} from '../../core/security/roles';
import { passo, type RegraCapituloManual } from './tipos';

export const acessos: readonly RegraCapituloManual[] = [
  {
    id: 'meu-perfil', grupo: 'Acessos e segurança', titulo: 'Meu perfil e segurança',
    resumo: 'Confira seu acesso e proteja sua sessão no SGT.',
    termos: ['login', 'senha', '2FA', 'sessão', 'autenticação'],
    tela: { rota: '/perfil', rotulo: 'Meu perfil' }, permitir: () => true,
    secoes: [
      {
        id: 'perfil-sessao', titulo: 'Conferir seu perfil e sua sessão',
        passos: [
          passo('Veja o acesso atribuído', 'No menu Meu perfil, confira o perfil e o vínculo funcional exibidos. Se sua área ou turno estiver incorreto, peça a revisão ao responsável pelo acesso.'),
          passo('Mantenha o acesso protegido', 'Use Alterar Senha para atualizar sua própria senha. No cartão Segurança e Sessão Ativa, confira os dados da sessão e as instruções do segundo fator.'),
          passo('Saia ao terminar', 'Use Sair ao deixar o computador. Se a sessão expirar durante um preenchimento, entre novamente e confira o estado do registro antes de reenviar.'),
        ],
        aviso: 'Nunca compartilhe senha, código de autenticação ou dados pessoais para pedir ajuda. Informe a tela, a mensagem e o horário do problema.',
      },
    ],
  },
  {
    id: 'usuarios-acessos', grupo: 'Acessos e segurança', titulo: 'Usuários e acessos',
    resumo: 'Gerencie as contas do seu nível de responsabilidade e confira o escopo ao salvar.',
    tela: { rota: '/gestao-usuarios', rotulo: 'Usuários e acessos' }, permitir: podeGerenciarUsuarios,
    secoes: [
      {
        id: 'identificar-conta', titulo: 'Identificar a conta e seu estado',
        passos: [
          passo('Encontre o usuário', 'Use os filtros da lista para confirmar identidade, perfil, situação e escopo. Para criar uma conta, use Novo usuário e escolha um dos perfis disponíveis.'),
          passo('Confira o efeito da alteração', 'Depois de salvar, confira o perfil, a situação e o escopo na lista. Antes de desativar uma conta, leia o aviso de impacto: as sessões da conta serão encerradas.'),
        ],
      },
      {
        id: 'contas-tecnicas', titulo: 'Gerenciar contas técnicas e organizacionais', permitir: eAdministradorTecnico,
        passos: [passo('Defina o menor acesso adequado', 'Selecione o perfil autorizado e informe gestor estadual, Gestão Local e escopos de lotação e turno quando exigidos. Use a redefinição de senha somente para a conta correta.')],
      },
      {
        id: 'gestores-estaduais',
        conferencia: 'Na lista de contas, confira o perfil Gestor estadual e a SE vinculada antes de encerrar.',
        titulo: 'Gerenciar gestores estaduais', permitir: eGestorNacional,
        passos: [passo('Confirme o gestor estadual', 'Neste perfil você gerencia contas de Gestor estadual. Confira a SE vinculada antes de salvar ou alterar a ativação.')],
      },
      {
        id: 'gestores-locais',
        conferencia: 'Na lista de contas, confira o perfil Gestor local e a Gestão Local vinculada antes de encerrar.',
        titulo: 'Gerenciar gestores locais', permitir: eGestorEstadual,
        passos: [passo('Confirme a Gestão Local', 'Neste perfil você gerencia contas de Gestor local da sua SE. Selecione a Gestão Local responsável antes de confirmar a criação ou edição.')],
      },
      {
        id: 'usuarios-operacionais', titulo: 'Gerenciar usuários operacionais', permitir: eGestaoLocal,
        passos: [passo('Atribua os escopos de trabalho', 'Neste perfil você gerencia contas operacionais da sua Gestão Local. Adicione cada combinação autorizada de Lotação e Turno e confira a lista antes de clicar em Criar usuário ou Salvar alterações.')],
      },
    ],
  },
  {
    id: 'permissoes-excepcionais', grupo: 'Acessos e segurança', titulo: 'Permissões excepcionais',
    resumo: 'Confira a validade, o escopo e a finalidade de uma concessão.',
    tela: { rota: '/permissoes-excepcionais', rotulo: 'Permissões excepcionais' }, permitir: podeAcessarPermissoesExcepcionais,
    secoes: [
      {
        id: 'consultar-concessoes', titulo: 'Consultar suas concessões', permitir: (usuario) => !eAdministradorTecnico(usuario),
        passos: [passo('Confira a concessão recebida', 'Use Atualizar e verifique o alvo, a finalidade, a validade e o estado das permissões de que sua conta é beneficiária. Outra conta ou outro registro não herda a concessão.')],
      },
      {
        id: 'cadastrar-revogar', titulo: 'Cadastrar ou revogar uma concessão', permitir: podeGerenciarPermissoesExcepcionais,
        passos: [
          passo('Delimite a autorização', 'Use Nova permissão. Indique beneficiário, tipo, alvo, finalidade, justificativa, autorização e vencimento. Confira os dados e confirme quando o sistema solicitar.'),
          passo('Revogue quando deixar de se aplicar', 'Identifique a concessão ativa, use Revogar e registre o motivo. Confira o novo estado na lista.'),
        ],
      },
      {
        id: 'conferir-uso', titulo: 'Conferir o uso auditado', permitir: podeVisualizarUsosPermissaoExcepcional,
        passos: [passo('Abra a trilha', 'Na concessão, use Usos auditados e confira quando e para qual finalidade ela foi aplicada.')],
      },
    ],
  },
  {
    id: 'configuracoes-sistema', grupo: 'Acessos e segurança', titulo: 'Configurações do sistema',
    resumo: 'Consulte os valores atuais. Altere um parâmetro administrativo apenas quando houver uma mudança prevista.',
    tela: { rota: '/configuracoes-sistema', rotulo: 'Configurações do sistema' }, permitir: podeGerenciarConfiguracoesSistema,
    secoes: [
      {
        id: 'conferir-parametro', titulo: 'Conferir um parâmetro administrativo',
        passos: [
          passo('Leia o valor atual', 'Em Configurações do sistema, localize o parâmetro pelo nome. Leia a descrição e confira o campo Valor sem editá-lo.'),
          passo('Encerre a consulta', 'Se você veio apenas conferir o valor, saia da tela sem salvar.'),
        ],
      },
      {
        id: 'alterar-parametro', titulo: 'Alterar um parâmetro administrativo',
        passos: [
          passo('Confirme a mudança planejada', 'Confira o nome do parâmetro, a descrição e o valor atual. Os parâmetros que o serviço não autoriza editar ficam fora do formulário.'),
          passo('Grave somente a mudança intencional', 'Altere apenas o valor previsto, confira os demais campos e selecione Salvar configurações.'),
        ],
        conferencia: 'Aguarde a mensagem “Configurações administrativas atualizadas.” Depois, reabra a tela e confira o valor salvo.',
      },
    ],
  },
  {
    id: 'logs-auditoria', grupo: 'Acessos e segurança', titulo: 'Logs de auditoria',
    resumo: 'Encontre o registro de uma operação para conferir sua trilha.',
    tela: { rota: '/logs', rotulo: 'Logs de auditoria' }, permitir: podeAcessarAuditoria,
    secoes: [
      {
        id: 'localizar-operacao', titulo: 'Localizar uma operação',
        passos: [
          passo('Restrinja a pesquisa', 'Use filtros como Ação ou Usuário e confira data, entidade e ID de referência. Use Atualizar para consultar novamente.'),
          passo('Confira o registro correspondente', 'Abra Detalhes do log e compare o Request ID com a referência do atendimento técnico, quando houver. Trate os detalhes do log como conteúdo de acesso restrito.'),
        ],
      },
    ],
  },
];
