import {
  podeAcessarVisaoExecutiva, podeAcessarPainelGerencial, podeAcessarRelatorios,
  podeAcessarRelatoriosAdministrativos, podeEmitirRelatoriosAdministrativos,
  podeGerenciarCalendario, podeGerenciarCadastrosNacionais, podeGerenciarCargos,
  podeGerenciarContratos, podeGerenciarEstruturaOrganizacional, podeGerenciarLotacoesETurnos,
  podeGerenciarTiposContratacao, podeVisualizarCalendario, podeVisualizarCatalogosReferencia,
  podeVisualizarContratos, podeVisualizarEstruturaOrganizacional, podeVisualizarLotacoesETurnos,
  podeVisualizarPessoasVinculos, podeVisualizarTiposContratacao,
} from '../../core/security/roles';
import { passo, type RegraCapituloManual } from './tipos';

export const indicadores: readonly RegraCapituloManual[] = [
  {
    id: 'painel-executivo', grupo: 'Indicadores e relatórios', titulo: 'Painel Executivo',
    resumo: 'Entenda o retrato mensal nacional e compare estados e dias do mesmo recorte.',
    termos: ['presidência', 'dashboard', 'cobertura', 'absenteísmo', 'data de corte'],
    tela: { rota: '/painel-executivo', rotulo: 'Painel Executivo' }, permitir: podeAcessarVisaoExecutiva,
    secoes: [
      {
        id: 'selecionar-recorte', titulo: 'Escolher a competência e o corte',
        passos: [
          passo('Abra Painel Executivo', 'O acesso da Presidência serve para acompanhar totais. Não exibe contratos ou registros de pessoas.'),
          passo('Aplique os filtros', 'Escolha a Competência e, se quiser, restrinja ao Estado (UF) ou informe uma Data de corte dentro da competência. Deixe o corte em branco para usar o último dia civil completo de Brasília.'),
          passo('Confira a data usada', 'Leia o intervalo solicitado e o corte efetivo indicado no resultado. O dia em andamento e os dias futuros não entram.'),
        ],
      },
      {
        id: 'ler-indicadores', titulo: 'Ler os totais nacionais',
        passos: [
          passo('Leia as duas taxas em conjunto', 'Cobertura é a parcela dos dias previstos que tem lançamento válido. Absenteísmo é o total de faltas e atestados dividido pelos dias previstos no corte.'),
          passo('Observe as pendências', 'Falta de lançamento não vira ausência. A apuração é provisória se ainda houver dias do mês por transcorrer ou lacunas de lançamento. Sem dia previsto, não há taxa.'),
          passo('Compare os estados e a evolução', 'Confira se está em Brasil ou no estado selecionado e compare apenas o período aparente. A linha sem UF comprovada entra somente no total nacional.'),
        ],
      },
    ],
  },
  {
    id: 'relatorio-executivo', grupo: 'Indicadores e relatórios', titulo: 'Relatório Consolidado',
    resumo: 'Consulte e baixe o recorte agregado do painel, sem emissão administrativa.',
    termos: ['exportação', 'PDF', 'XLSX', 'presidência'],
    tela: { rota: '/relatorio-executivo', rotulo: 'Relatório Consolidado' }, permitir: podeAcessarVisaoExecutiva,
    secoes: [
      {
        id: 'baixar-consolidado', titulo: 'Baixar o relatório consolidado',
        passos: [
          passo('Abra Relatório Consolidado', 'Confira a competência, a data de corte e a abrangência. O relatório usa a mesma apuração do painel.'),
          passo('Confira as linhas', 'Leia o total e os resumos por estado e por dia. Quando houver lacunas, confira o número de pendências e a cobertura.'),
          passo('Escolha PDF ou XLSX', 'O arquivo usa os totais e filtros da consulta exibida. Baixar uma cópia não registra uma emissão formal.'),
        ],
      },
    ],
  },
  {
    id: 'painel-gerencial', grupo: 'Indicadores e relatórios', titulo: 'Painel gerencial',
    resumo: 'Acompanhe o desempenho, o efetivo e as variações no recorte que você escolheu.',
    termos: ['dashboard', 'indicadores', 'comparativo', 'cobertura'],
    tela: { rota: '/painel', rotulo: 'Painel gerencial' }, permitir: podeAcessarPainelGerencial,
    secoes: [
      {
        id: 'visao-periodo', titulo: 'Definir a visão e o período',
        passos: [
          passo('Escolha o assunto', 'Desempenho abre primeiro. Use Resumo, Contratos, Operação ou Tudo para mudar a visão.'),
          passo('Ajuste o recorte', 'Escolha Diário, Semanal, Mensal, Trimestral ou Anual, informe a Referência e use os filtros de contrato, prestador e unidade disponíveis. Marque Comparar período anterior quando fizer sentido.'),
          passo('Interprete e exporte', 'Confira o intervalo apresentado, se é parcial e qual foi a base da comparação. Só depois use Exportar XLSX ou PDF para levar o recorte exibido.'),
        ],
        aviso: 'Antes de comparar dois totais, confira se abrangem as mesmas unidades, contratos e tipos de período.',
      },
      {
        id: 'registros-de-origem', titulo: 'Conferir os registros de origem',
        passos: [
          passo('Abra um detalhe disponível', 'Em Desempenho, escolha o indicador ou detalhe apresentado. Se Registros de origem estiver disponível, confira o recorte e, se oferecido, abra o módulo de origem.'),
        ],
      },
    ],
  },
  {
    id: 'relatorios-gerenciais', grupo: 'Indicadores e relatórios', titulo: 'Relatórios gerenciais',
    resumo: 'Gere consultas de frequência, absenteísmo e efetivo e confira o recorte antes de exportar.',
    termos: ['exportação', 'pdf', 'excel', 'xlsx'], permitir: podeAcessarRelatorios,
    secoes: [
      {
        id: 'frequencia-mensal', titulo: 'Gerar a frequência mensal', tela: { rota: '/relatorio-mensal', rotulo: 'Frequência mensal' },
        passos: [
          passo('Informe o período', 'Selecione início e fim, refine por contrato, lotação ou turno e use Gerar relatório.'),
          passo('Confira a apuração', 'Leia os totais e a legenda da tabela. Confira a advertência quando o recorte estiver sujeito a revisão. Após conferir, selecione XLSX ou PDF.'),
        ],
      },
      {
        id: 'absenteismo', titulo: 'Calcular o absenteísmo', tela: { rota: '/relatorio-absenteismo', rotulo: 'Absenteísmo' },
        passos: [
          passo('Escolha a competência', 'Selecione o mês e os filtros disponíveis. Clique em Calcular antes de interpretar a taxa ou pedir o arquivo.'),
          passo('Leia o resultado com o contexto', 'Confira o corte usado, a taxa, a cobertura e a meta. No mês em andamento só entram os dias completos de Brasília; pendência não vira falta. Se mudar o recorte, calcule novamente antes de exportar.'),
        ],
      },
      {
        id: 'visao-consolidada', titulo: 'Conferir a visão consolidada', tela: { rota: '/relatorios', rotulo: 'Visão consolidada' },
        passos: [
          passo('Consulte o efetivo', 'Confira a data de referência e use os filtros disponíveis. Leia Resultado filtrado e Dimensionamento contratual separadamente.'),
          passo('Baixe o arquivo do recorte', 'Use as opções de exportação da tela e aguarde a confirmação quando o arquivo estiver em preparação. Na planilha ou no PDF, confira o período e os filtros.'),
        ],
      },
    ],
  },
  {
    id: 'emissoes-administrativas', grupo: 'Indicadores e relatórios', titulo: 'Emissões administrativas',
    resumo: 'Consulte prévias e o histórico das versões administrativas no seu recorte.',
    tela: { rota: '/relatorios-administrativos', rotulo: 'Emissões administrativas' }, permitir: podeAcessarRelatoriosAdministrativos,
    secoes: [
      {
        id: 'consultar-previa',
        conferencia: 'A prévia mostra o recorte escolhido. Ela não cria uma versão no Histórico de emissões.',
        titulo: 'Consultar uma prévia',
        passos: [
          passo('Defina a consulta', 'Selecione o Relatório, o Formato, Início e Fim. Use filtros adicionais quando a tela oferecer opções para o seu escopo.'),
          passo('Gere e confira', 'Clique em Gerar prévia. Revise os totais, o recorte e os avisos apresentados.'),
        ],
      },
      {
        id: 'historico', titulo: 'Ler o histórico no recorte',
        passos: [
          passo('Consulte a lista', 'Em Histórico de emissões, use Estado e Atualizar para conferir a situação, a versão e a data de geração.'),
          passo('Escolha um instante', 'Em Conhecida até, use os mesmos filtros e informe o instante que deseja reconstruir. A resposta é a versão conhecida naquele instante para aquele recorte, quando existir.'),
        ],
      },
      {
        id: 'emitir-versao', titulo: 'Emitir uma versão formal', permitir: podeEmitirRelatoriosAdministrativos,
        passos: [
          passo('Valide a prévia', 'Revise os dados, os avisos de revisão e o formato. Use Emitir versão formal e verifique a nova versão no histórico.'),
          passo('Abra ou compare a emissão', 'Use Abrir para ler a versão registrada e Comparar para ver diferenças em relação ao recorte vigente. Para obter arquivos PDF ou XLSX, use os relatórios operacionais; aqui o formato integra os metadados da versão.'),
        ],
      },
    ],
  },
];

export const cadastros: readonly RegraCapituloManual[] = [
  {
    id: 'contratos-efetivo', grupo: 'Cadastros', titulo: 'Contratos e efetivo',
    resumo: 'Consulte vigência, efetivo e composição no seu escopo.',
    tela: { rota: '/contratos', rotulo: 'Contratos e efetivo' }, permitir: podeVisualizarContratos,
    secoes: [
      {
        id: 'consultar-contrato', titulo: 'Consultar um contrato',
        passos: [
          passo('Encontre o registro', 'Use a pesquisa e os filtros do módulo. Confira número, ano, Gestão Local e empresa antes de abrir o ciclo de vida.'),
          passo('Leia a vigência e o efetivo', 'Em Abrir ciclo de vida, confira estado negocial, situação temporal, habilitação administrativa e os detalhes disponíveis da composição do efetivo.'),
          passo('Revise a data de referência', 'Ao consultar posição no tempo, informe a data do fato. Não use a situação de hoje como prova automática do que valia no passado.'),
        ],
      },
      {
        id: 'publicar',
        conferencia: 'Consulte o estado no ciclo de vida do contrato. Salvar o rascunho ou gerar a prévia não o publica.',
        titulo: 'Cadastrar e publicar um contrato', permitir: podeGerenciarContratos,
        passos: [
          passo('Prepare o rascunho', 'Use Novo contrato e confira a Gestão Local. Preencha identificação, empresa, tipo, vigência e efetivo previsto. Salve o rascunho.'),
          passo('Confira a composição', 'Abra o ciclo de vida e confira a composição por Lotação, Turno e Cargo; os quantitativos devem fechar com o efetivo previsto.'),
          passo('Informe os dados da publicação', 'Se o rascunho estiver pronto e o ato estiver autorizado, use Publicar. Informe a Data da publicação e preencha Referência SEI com a referência ao documento ou processo que fundamenta o ato. A Justificativa é opcional.'),
          passo('Revise os impactos', 'Use Gerar prévia. Leia a Prévia de impactos e marque “Confirmo os impactos apresentados para esta intenção.” só se estiver de acordo. Se alterar os dados, gere uma nova prévia.'),
          passo('Confirme a publicação', 'Selecione Continuar e confirmar senha. Na janela Confirmar evento contratual, informe sua própria senha se solicitada e confirme. Se a Proteção Avançada estiver ativa e o segundo fator já tiver sido validado nesta sessão, a janela pode pedir apenas a confirmação.'),
        ],
        aviso: 'Depois da publicação, use as ações formais disponíveis para aquele contrato. O formulário de rascunho não altera um contrato publicado.',
      },
      {
        id: 'aditar-remanejar', titulo: 'Distinguir aditamento e remanejamento', permitir: podeGerenciarContratos,
        passos: [
          passo('Escolha o ato correto', 'No ciclo de vida, use Aditamentos para um ato de alteração formal. Em uma prorrogação, diferencie a data efetiva da nova data final.'),
          passo('Confira os limites do remanejamento', 'Use Remanejamentos para redistribuir quantitativos entre composições existentes. A soma das variações deve ser zero; isso não movimenta os vínculos das pessoas automaticamente.'),
          passo('Revise antes de confirmar', 'Use a prévia da operação disponível, inclua as referências e a justificativa solicitadas e confira a trilha após a confirmação.'),
        ],
      },
    ],
  },
  {
    id: 'empresas-contratadas', grupo: 'Cadastros', titulo: 'Empresas contratadas',
    resumo: 'Cadastre a empresa responsável e vincule-a a um contrato que ainda esteja em rascunho.',
    termos: ['cnpj', 'fornecedor'], tela: { rota: '/empresas-contratadas', rotulo: 'Empresas contratadas' },
    permitir: podeGerenciarContratos,
    secoes: [
      {
        id: 'cadastro-vinculo', titulo: 'Conferir cadastro e vínculo',
        passos: [
          passo('Confira se a empresa já existe', 'Use a lista e confira o CNPJ. Para empresa já cadastrada, use Vincular quando o vínculo estiver habilitado.'),
          passo('Cadastre quando necessário', 'Preencha razão social, CNPJ e e-mail. Selecione um contrato em rascunho quando couber, use Cadastrar e vincular e confirme quando solicitado.'),
          passo('Verifique as duas etapas', 'Confirme que a empresa apareceu e depois confira o vínculo em Contratos e efetivo. Se o cadastro foi gravado sem o vínculo, use a empresa já registrada em vez de cadastrá-la outra vez.'),
        ],
      },
    ],
  },
  {
    id: 'historico-provas', grupo: 'Cadastros', titulo: 'Histórico e provas',
    resumo: 'Separe a data em que o fato vale da data em que a informação ficou conhecida.',
    tela: { rota: '/historico', rotulo: 'Histórico e provas' },
    permitir: (usuario) => podeVisualizarContratos(usuario) || podeVisualizarPessoasVinculos(usuario) || podeVisualizarCatalogosReferencia(usuario),
    secoes: [
      {
        id: 'posicao-do-contrato', titulo: 'Consultar a posição de um contrato', permitir: podeVisualizarContratos,
        passos: [
          passo('Informe o recorte', 'Na aba Contrato, informe o ID, a Data efetiva consultada e o limite Conhecido até. Este último usa data, hora e fuso, por exemplo 2026-01-02T12:00:00-03:00.'),
          passo('Compare as partes do resultado', 'Use Consultar histórico. Separe a posição reconstruída no recorte da cadeia mostrada com o conhecimento atual. Um campo sem prova não é o mesmo que zero ou que não se aplica.'),
        ],
      },
      {
        id: 'disponibilidade', titulo: 'Consultar disponibilidade de catálogo', permitir: podeVisualizarCatalogosReferencia,
        passos: [
          passo('Identifique o item', 'Na aba Catálogo, escolha o tipo e o ID dentro do seu escopo. Use a data efetiva e o limite de conhecimento para conferir a disponibilidade naquele recorte.'),
        ],
      },
      {
        id: 'nome-motivo', titulo: 'Consultar nome ou motivo histórico', permitir: podeVisualizarPessoasVinculos,
        passos: [
          passo('Use os identificadores exibidos pelo sistema', 'Em Nome, informe os IDs da pessoa e do vínculo. Em Motivo, informe o ID do motivo de término e o ID do contrato. Consulte com o recorte adequado e leia o estado de comprovação.'),
        ],
      },
      {
        id: 'incorporar-fonte', titulo: 'Incorporar fonte de contrato com autorização específica', permitir: podeGerenciarContratos,
        passos: [
          passo('Confira a concessão e a fonte', 'Use o fluxo Incorporar uma fonte histórica somente para contrato com concessão vigente e documentação conferida. Preencha os campos de fonte, autorização e motivo conforme o ato.'),
          passo('Revise a prévia e o recibo', 'Carregue as versões atuais quando a tela pedir, gere a prévia e verifique os impactos antes de confirmar. Após a confirmação, consulte novamente e confira a fonte vinculada.'),
        ],
        aviso: 'O número do processo no SEI ajuda a localizar a fonte. Não substitui a conferência do documento ou a autorização do ato.',
      },
    ],
  },
  {
    id: 'feriados-folgas', grupo: 'Cadastros', titulo: 'Feriados e folgas',
    resumo: 'Verifique quais eventos do calendário valem para o período e a unidade.',
    tela: { rota: '/calendario-folgas', rotulo: 'Feriados e folgas' }, permitir: podeVisualizarCalendario,
    secoes: [
      {
        id: 'consultar-calendario', titulo: 'Consultar o calendário',
        passos: [passo('Selecione o intervalo', 'Preencha Data inicial e Data final e clique em Atualizar período. Em cada evento, confira data, abrangência e se ele está ativo.')],
      },
      {
        id: 'cadastrar-evento', titulo: 'Cadastrar evento no escopo local', permitir: podeGerenciarCalendario,
        passos: [
          passo('Defina quem é afetado', 'Use Cadastrar evento. Informe data, tipo e abrangência. Quando aplicável, selecione o município ou a lotação afetada.'),
          passo('Confirme o calendário atualizado', 'Salve e atualize o mesmo período. Confirme a abrangência efetiva antes de usar o evento na conferência da escala.'),
        ],
      },
    ],
  },
  {
    id: 'lotacoes-turnos', grupo: 'Cadastros', titulo: 'Lotações e turnos',
    resumo: 'Identifique onde o trabalho ocorre e qual jornada foi definida para o turno.',
    permitir: podeVisualizarLotacoesETurnos,
    secoes: [
      {
        id: 'consultar-lotacao', titulo: 'Consultar a lotação', tela: { rota: '/lotacoes', rotulo: 'Lotações' },
        passos: [passo('Encontre a unidade', 'Escolha o estado quando houver o seletor e use a pesquisa. Confira a Gestão Local, o município e a situação da lotação.')],
      },
      {
        id: 'consultar-turno', titulo: 'Consultar o turno', tela: { rota: '/turnos', rotulo: 'Turnos de trabalho' },
        passos: [passo('Confira a rotina', 'Busque pelo nome ou ID. No resultado, compare os dias e horários da rotina com a escala que deseja conferir.')],
      },
      {
        id: 'manter-operacao', titulo: 'Manter a operação da Gestão Local', permitir: podeGerenciarLotacoesETurnos,
        passos: [
          passo('Cadastre a lotação', 'Use Nova lotação e confira o nome, o município e as opções vinculadas à Gestão Local antes de salvar.'),
          passo('Cadastre o turno', 'Use Novo Turno, defina a rotina e confira as faixas de horário de cada dia antes de Cadastrar Escala. Não inative uma referência sem verificar o impacto nos vínculos.'),
        ],
      },
    ],
  },
  {
    id: 'estrutura-organizacional', grupo: 'Cadastros', titulo: 'Estrutura organizacional',
    resumo: 'Identifique o gestor estadual e as Gestões Locais apresentadas para o seu perfil.',
    tela: { rota: '/estrutura-organizacional', rotulo: 'Estrutura organizacional' }, permitir: podeVisualizarEstruturaOrganizacional,
    secoes: [
      {
        id: 'consultar-estrutura', titulo: 'Consultar a estrutura',
        passos: [passo('Localize a área responsável', 'Na grade por região, confira a UF. Na tabela de Gestões Locais, pesquise o nome ou código e verifique o gestor estadual associado e o status.')],
      },
      {
        id: 'manter-estrutura', titulo: 'Manter a estrutura organizacional', permitir: podeGerenciarEstruturaOrganizacional,
        passos: [
          passo('Cadastre ou revise a Gestão Local', 'Em Nova Gestão Local ou no cadastro existente, confira nome, código e gestor estadual. Confirme com sua própria senha se solicitado.'),
          passo('Leia a confirmação de impacto', 'Antes de inativar um gestor estadual, confira os efeitos nas Gestões Locais e nas contas vinculadas. Reativação não devolve automaticamente o acesso de toda a hierarquia.'),
        ],
      },
    ],
  },
  {
    id: 'catalogos-operacionais', grupo: 'Cadastros', titulo: 'Catálogos operacionais',
    resumo: 'Confira as referências usadas em contratos e vínculos.',
    permitir: (usuario) => podeVisualizarCatalogosReferencia(usuario) || podeVisualizarTiposContratacao(usuario),
    secoes: [
      {
        id: 'consultar-cargos', titulo: 'Consultar cargos e CBO', tela: { rota: '/cargos', rotulo: 'Cargos e CBO' }, permitir: podeVisualizarCatalogosReferencia,
        passos: [passo('Confira os qualificadores', 'Localize o cargo e compare nome, CBO, Gestão Local e situação. Um cargo inativo pode continuar no histórico.')],
      },
      {
        id: 'tipos-contratacao', titulo: 'Consultar tipos de contratação', tela: { rota: '/tipos-contratacao', rotulo: 'Tipos de contratação' }, permitir: podeVisualizarTiposContratacao,
        passos: [passo('Verifique as exigências do tipo', 'Confira a descrição, a situação e se o tipo exige matrícula no vínculo. Use a Gestão Local exibida para distinguir itens de mesmo nome.')],
      },
      {
        id: 'status-empregado', titulo: 'Consultar status de empregado', tela: { rota: '/status-empregados', rotulo: 'Status de empregado' }, permitir: podeVisualizarCatalogosReferencia,
        passos: [passo('Identifique a situação cadastrada', 'Confira a descrição no catálogo. O status de empregado não substitui a vigência do vínculo na data consultada.')],
      },
      {
        id: 'manter-cargos', titulo: 'Manter cargos da sua Gestão Local', permitir: podeGerenciarCargos,
        passos: [passo('Use o cadastro do cargo', 'Em Cargos e CBO, clique em Novo ou abra um item para edição. Confirme descrição e situação antes de Salvar. A inativação preserva a referência histórica.')],
      },
      {
        id: 'manter-tipos', titulo: 'Manter tipos da sua Gestão Local', permitir: podeGerenciarTiposContratacao,
        passos: [passo('Confira a regra de matrícula', 'Em Tipos de contratação, confira a exigência de matrícula e a situação do item antes de Salvar.')],
      },
      {
        id: 'manter-status', titulo: 'Manter o catálogo nacional de status', permitir: podeGerenciarCadastrosNacionais,
        passos: [passo('Respeite os status estruturais', 'Em Status de empregado, altere apenas o item autorizado. As situações estruturais protegidas não podem ser renomeadas nem excluídas.')],
      },
    ],
  },
];
