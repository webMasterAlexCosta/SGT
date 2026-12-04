import {
  eGestaoLocal, ePresidente, eUsuarioOperacional, podeAcessarFrequenciaDiaria, podeAcessarRelatorios,
  podeAcessarOcorrencias, podeAcessarPendenciasAdministrativas, podeGerenciarAjustesFrequencia,
  podeGerenciarOcorrencias, podeGerenciarPessoasVinculos, podeVisualizarFrequencia,
  podeVisualizarPessoasVinculos,
} from '../../core/security/roles';
import { passo, type RegraCapituloManual } from './tipos';

export const operacao: readonly RegraCapituloManual[] = [
  {
    id: 'frequencia-diaria', grupo: 'Operação', titulo: 'Frequência diária',
    resumo: 'Confira a escala do dia no recorte disponível para a sua conta.',
    termos: ['presença', 'falta', 'escala', 'plantão', 'registro diário'],
    tela: { rota: '/frequencia', rotulo: 'Frequência diária' }, permitir: podeVisualizarFrequencia,
    secoes: [
      {
        id: 'grade-do-dia', titulo: 'Consultar a grade do dia',
        passos: [
          passo('Escolha a data', 'Em Controle de Frequência, informe o dia de referência. Para plantão noturno, use a data em que o turno começou.'),
          passo('Defina o recorte disponível', 'Quando as opções estiverem disponíveis, selecione Lotação e Turno. Sem lotação e turno selecionados, a grade não é carregada. Com o recorte definido, filtre por contrato ou busque pelo colaborador se precisar.'),
          passo('Leia o resultado', 'Com a grade carregada, confira o vínculo e a alocação. Se o colaborador não aparecer, reveja os filtros e se há contrato, vínculo e alocação válidos para a data.'),
        ],
        aviso: 'Ausência na grade não significa falta. Na linha de um registro já gravado, use Conferência no modo Somente leitura; quem pode lançar vê Conferência / correção. A janela mostra o estado da revisão e as ações permitidas.',
      },
      {
        id: 'registrar-corrigir',
        conferencia: 'Na mesma data, lotação e turno, a linha deve mostrar a situação salva. Uma falha de envio não confirma a gravação.',
        titulo: 'Registrar e corrigir dentro do prazo', permitir: eUsuarioOperacional,
        passos: [
          passo('Marque a situação quando a linha permitir', 'Na linha correta, use Presença, Falta ou Parcial somente se o controle estiver habilitado. Para Parcial, preencha os campos solicitados. Se a associação do vínculo estiver indisponível, use Lançar por vínculo quando disponível, valide o vínculo e a alocação e confirme nesse fluxo.'),
          passo('Grave e confira', 'Use Salvar alterações e aguarde a confirmação. Se a conexão falhar, consulte a grade antes de enviar de novo.'),
          passo('Acompanhe o prazo de edição', 'O lançamento inicial conta desde a data do plantão, que é o primeiro dia civil. A edição tem prazo próprio, contado desde o primeiro lançamento, e uma edição não reinicia a contagem.'),
        ],
        aviso: 'Os dois prazos são configuráveis. Use o prazo indicado na tela para o registro, quando exibido. O SGT não aceita frequência futura.',
      },
      {
        id: 'lancar-por-vinculo', titulo: 'Usar o lançamento por vínculo', permitir: podeAcessarFrequenciaDiaria,
        passos: [
          passo('Identifique o vínculo', 'Com data, lotação e turno preenchidos, escolha Lançar por vínculo. Se houver mais de um contrato no recorte, selecione o contrato na listagem.'),
          passo('Grave o lançamento', 'Confira vínculo e alocação na data, selecione o status, preencha os campos exigidos e use Confirmar lançamento. Confira a linha recarregada na grade.'),
        ],
      },
      {
        id: 'solicitar-revisao',
        conferencia: 'A situação do pedido aparece em Conferência / correção. Pedir revisão não altera a marcação.',
        titulo: 'Solicitar revisão de um registro', permitir: eUsuarioOperacional,
        passos: [
          passo('Abra o registro salvo', 'Na linha, selecione Conferência / correção. Se o sistema oferecer Solicitar revisão, descreva o motivo e envie.'),
          passo('Acompanhe a decisão', 'Para acompanhar a decisão da Gestão Local, abra novamente Conferência / correção na mesma linha.'),
        ],
      },
      {
        id: 'decidir-revisao',
        conferencia: 'Reabra a conferência para consultar a decisão. Se também foi preciso retificar a frequência, confira a marcação na grade.',
        titulo: 'Retificar ou decidir um pedido de revisão', permitir: eGestaoLocal,
        passos: [
          passo('Confirme a competência', 'Localize o vínculo, a data efetiva e a lotação. Verifique se a Gestão Local tem responsabilidade pelo fato consultado. Não mude a data para contornar um bloqueio.'),
          passo('Justifique e confira a correção', 'Quando a edição estiver habilitada, altere o registro em Frequência diária e preencha a justificativa da retificação. Salve e confirme o novo estado.'),
          passo('Registre a decisão', 'Em Conferência / correção, registre a justificativa da decisão e use Concluir conferência ou Rejeitar solicitação, conforme o caso. Se houve correção, faça a retificação antes de concluir.'),
        ],
      },
      {
        id: 'fechamento', titulo: 'Conferir um fechamento',
        passos: [
          passo('Acompanhe o processamento', 'No bloco Fechamento do escopo, com lotação e turno selecionados, use Atualizar quando estiver habilitado. Compare status, quantidade processada e total previsto. Um processamento em andamento não é um fechamento concluído.'),
        ],
        aviso: 'Sem os dois filtros definidos, Atualizar fica desabilitado. Isso não significa que não exista um fechamento.',
      },
      {
        id: 'consultar-frequencia-mensal', titulo: 'Consultar a frequência mensal',
        permitir: (usuario) => !podeAcessarFrequenciaDiaria(usuario) && podeAcessarRelatorios(usuario),
        tela: { rota: '/relatorio-mensal', rotulo: 'Frequência mensal' },
        passos: [
          passo('Consulte o período', 'Se não conseguir abrir a grade diária no seu escopo, abra Frequência mensal. Informe Início e Fim (a mesma data se quiser consultar um só dia), escolha entre os filtros disponíveis e selecione Gerar Relatório.'),
          passo('Diferencie as consultas', 'O relatório consolida a frequência do período. Ele não exibe o andamento nem o status de um fechamento específico.'),
        ],
      },
    ],
  },
  {
    id: 'excecoes-adicionais', grupo: 'Operação', titulo: 'Exceções e adicionais',
    resumo: 'Leia os ajustes de frequência separados da marcação diária.',
    tela: { rota: '/frequencia-ajustes', rotulo: 'Exceções e adicionais' }, permitir: podeVisualizarFrequencia,
    secoes: [
      {
        id: 'consultar-ajuste', titulo: 'Consultar um ajuste',
        passos: [
          passo('Defina o recorte', 'Informe a data e escolha lotação, turno e contrato conforme as opções do seu escopo. Use Atualizar.'),
          passo('Escolha a aba', 'Em Exceções, confira tipo, período e observação. Em Adicionais, confira a data e os minutos ou a quantidade, conforme o tipo. Leia o estado em ambos os casos.'),
        ],
      },
      {
        id: 'cadastrar-ajuste', titulo: 'Cadastrar ou corrigir um ajuste', permitir: podeGerenciarAjustesFrequencia,
        passos: [
          passo('Escolha o ajuste correspondente', 'Na aba correta, use Novo ajuste ou Editar no registro existente. Confirme o empregado e preencha o período ou a data de referência.'),
          passo('Verifique a gravação', 'Informe o tipo e os detalhes do ajuste. Depois de salvar, atualize o mesmo recorte e confira data, valores e situação antes de sair.'),
        ],
      },
    ],
  },
  {
    id: 'ocorrencias', grupo: 'Operação', titulo: 'Ocorrências',
    resumo: 'Encontre uma ocorrência e confira a situação registrada, respeitando o acesso a cada documento.',
    tela: { rota: '/ocorrencias', rotulo: 'Ocorrências' }, permitir: podeAcessarOcorrencias,
    secoes: [
      {
        id: 'consultar-por-id', titulo: 'Consultar uma ocorrência por ID',
        passos: [
          passo('Identifique e justifique', 'No formulário Consultar ocorrência por ID, informe o ID e uma finalidade de trabalho específica. Clique em Consultar ocorrência.'),
          passo('Confira o retorno', 'Leia motivo, período e situação. Abra um anexo somente quando houver necessidade no trabalho e o sistema autorizar o acesso.'),
        ],
        aviso: 'Conhecer o ID não concede acesso. A consulta depende do seu escopo e, quando exigida, de autorização vigente para aquele registro.',
      },
      {
        id: 'contexto-da-busca', titulo: 'Escolher o contexto da busca', permitir: eUsuarioOperacional,
        passos: [
          passo('Use o escopo da data', 'Antes de buscar pelo colaborador, confirme Data de referência da busca e Lotação e turno. Sem um contexto disponível para a conta, a busca não é habilitada.'),
        ],
      },
      {
        id: 'buscar-colaborador', titulo: 'Buscar pelo colaborador', permitir: (usuario) => !ePresidente(usuario),
        passos: [
          passo('Selecione o colaborador', 'Em Localizar, pesquise por nome ou CPF e escolha o resultado correto. Compare o histórico com a data e o motivo que procura.'),
        ],
      },
      {
        id: 'registrar-ocorrencia', titulo: 'Registrar uma ocorrência', permitir: podeGerenciarOcorrencias,
        passos: [
          passo('Preencha o fato', 'Selecione o colaborador e use Registrar ocorrência. Informe tipo e data do ocorrido; preencha a quantidade de dias quando solicitada e a referência SEI se couber.'),
          passo('Grave e confira o histórico', 'Inclua somente detalhes e anexos necessários. Use Salvar Registro e confira o novo item na ficha do colaborador.'),
        ],
      },
    ],
  },
  {
    id: 'pendencias-administrativas', grupo: 'Operação', titulo: 'Pendências administrativas',
    resumo: 'Localize a origem e acompanhe o tratamento de pendências no seu escopo.',
    tela: { rota: '/pendencias', rotulo: 'Pendências administrativas' }, permitir: podeAcessarPendenciasAdministrativas,
    secoes: [
      {
        id: 'origem-da-pendencia', titulo: 'Encontrar a origem de uma pendência',
        passos: [
          passo('Filtre a fila', 'Use Estado, Tipo e intervalo de datas. No item, confira o responsável, o escopo do bloqueio, a data efetiva e o motivo.'),
          passo('Abra o registro referenciado', 'Use Contrato, Vínculo ou Frequência quando o atalho do item estiver disponível. Confira a causa no módulo de origem.'),
        ],
      },
      {
        id: 'tratar-pendencia', titulo: 'Tratar a pendência da sua Gestão Local', permitir: eGestaoLocal,
        passos: [
          passo('Inicie o tratamento', 'Se a sua Gestão Local for responsável, use Iniciar tratamento no item aberto. Corrija ou esclareça o fato no módulo de origem.'),
          passo('Confirme o resultado', 'Use Confirmar resolução somente depois de tratar a causa. Atualize a fila e verifique se o estado mudou para Resolvida.'),
        ],
      },
    ],
  },
  {
    id: 'pessoas-vinculos', grupo: 'Operação', titulo: 'Pessoas e vínculos',
    resumo: 'Diferencie a identidade da pessoa, seu vínculo contratual e a alocação que valia em cada data.',
    termos: ['lotação e cargo', 'histórico de vínculo'],
    tela: { rota: '/pessoas', rotulo: 'Pessoas e vínculos' }, permitir: podeVisualizarPessoasVinculos,
    secoes: [
      {
        id: 'consultar-vinculo', titulo: 'Consultar pessoa, vínculo e alocação',
        passos: [
          passo('Localize a pessoa', 'Na aba Pessoas, use a busca e filtre por contrato ou Ativo em. Clique em Aplicar filtros e abra Detalhes no resultado correto.'),
          passo('Confira a relação contratual', 'Na aba Vínculos, refine por contrato, data ou estado e abra Linha do tempo. Confira a vigência e as Alocações temporais, sem confundir cadastro atual com a situação na data consultada.'),
        ],
      },
      {
        id: 'cadastrar-vinculo',
        conferencia: 'Abra a Linha do tempo do vínculo e confira a vigência, a situação e a alocação inicial.',
        titulo: 'Cadastrar um vínculo', permitir: podeGerenciarPessoasVinculos,
        passos: [
          passo('Escolha a identidade correta', 'Use Novo vínculo. Se a pessoa já estiver cadastrada, selecione o cadastro existente; não crie uma segunda pessoa para uma recontratação.'),
          passo('Preencha o vínculo e a alocação', 'Selecione contrato e tipo de contratação, informe as datas e a matrícula quando exigida. Confira Lotação, Turno e Cargo da alocação inicial.'),
          passo('Confirme na consulta', 'Depois de salvar, retorne à aba Vínculos. Para movimentações posteriores, use a ação disponível no vínculo e indique a data efetiva.'),
        ],
      },
    ],
  },
];
