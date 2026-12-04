# Manual de uso integrado ao SGT

Com uma sessão ativa, abra **Manual de uso** no menu lateral. O foco do teclado vai para o título da página. Pressione Tab para chegar a **Ir para a busca** ou **Ir ao capítulo em leitura**, ou escolha por onde começar:

- **Começar por uma tarefa:** em **O que você quer fazer?**, escolha uma das três ações sugeridas para a sua rotina. Para a jornada de aprendizagem do seu perfil, use **Aprenda passo a passo**. O atalho abre o guia, não executa a operação.
- **Procurar uma instrução:** digite uma tela ou ação em **Buscar no manual** (por exemplo, `solicitar revisao` no perfil operacional). Os resultados mostram capítulos e, quando identificada, uma tarefa correspondente de cada capítulo. A busca aceita termos sem acento; não troca o artigo enquanto você digita. **Em leitura** identifica o capítulo aberto, mesmo fora dos resultados.
- **Percorrer um capítulo:** selecione-o no **Sumário**. Quando houver várias tarefas, use **Neste capítulo** para ir à seção desejada. Leia os passos numerados, os avisos e, quando presente, **Como conferir**. O botão **Abrir…** leva à tela do SGT; confira o resultado nela, não no manual.
- **Aprender com a tela:** cada etapa da jornada guiada indica a ação e o resultado esperado. Quando a mídia estiver publicada, a captura aparece no próprio passo e pode ser ampliada. **Assistir ao vídeo** abre a demonstração com legendas em português do Brasil; escolha a etapa do vídeo para ir ao trecho correspondente. O roteiro continua disponível sem vídeo ou capturas.
- **Voltar:** no fim do artigo, **Voltar à busca** recupera o foco no campo e **Voltar ao topo do manual** retorna à abertura. Ao navegar entre capítulos ou tarefas, a busca é mantida. Use **Limpar busca** ou Esc no campo para removê-la. Os endereços de capítulo continuam válidos e os links de tarefa podem ser reabertos por uma conta com acesso; Voltar e Avançar do navegador percorrem esses endereços.

## Cobertura por perfil

| Perfil autenticado | Capítulos | Recorte a conferir |
|---|---:|---|
| Usuário operacional | 10 | Frequência e revisão no seu escopo de lotação e turno, ocorrências em consulta, contratos e referências. Sem painel gerencial, gestão de contas ou escrita em ocorrências. |
| Gestor local | 18 | Escrita negocial local: contratos, empresas, pessoas e vínculos, frequência e decisão de revisão, ocorrências, pendências sob sua responsabilidade e cadastro de operação local. Contas operacionais da própria Gestão. |
| Gestor estadual | 17 | Painel e relatórios da SE, consultas e contas de gestores locais do seu escopo. Sem escrita negocial ou configuração técnica. |
| Gestor nacional | 17 | Indicadores e relatórios nacionais, consultas e contas de gestores estaduais. Sem escrita negocial ou configuração técnica. |
| Presidente | 11 | Painel nacional agregado, consultas no escopo, ocorrência por ID com finalidade e concessão quando exigida, prévia e histórico administrativo sem instrução de emissão formal. Sem orientação de lançamentos, busca geral de ocorrências ou relatórios operacionais. |
| Administrador técnico | 19 | Usuários, estrutura, catálogo nacional de status, concessões, parâmetros e auditoria. Consulta operacional e relatórios permitidos, sem escrita negocial em frequência, vínculos, contratos ou ocorrências. |

A grade diária e a consulta de fechamento dependem de Lotação e Turno. Gestor estadual, Gestor nacional e Administrador técnico não lançam frequência. Quando a grade não estiver disponível para a conta, consulte o relatório **Frequência mensal** para examinar um período; ele não mostra o status de um fechamento. Não cadastre vínculos nem altere perfis para fazer uma consulta.

Os atalhos e a seleção do manual seguem os controles de rota e os limites de negócio observados em React/Java. A página é orientação, não camada de autorização: os textos genéricos compilados no frontend não contêm dados de trabalhadores, credenciais ou registros de auditoria. A busca é local e não envia termos para uma API. A disponibilidade de mídia vem de um catálogo autenticado no mesmo servidor. Os arquivos ficam fora do JAR e não fazem parte da compilação React. A matriz de negócio e as permissões das telas não são alteradas pela publicação de uma jornada.

Para alterar o manual, confira o rótulo e o fluxo na tela de destino e a autorização efetiva da operação no Java antes de editar as entradas de `src/modules/manual`. Mantenha os identificadores estáveis ao revisar a redação. Os atalhos por perfil apontam a seções existentes e são resolvidos somente depois da filtragem de capítulos e tarefas. Se mudar a regra de lançamento/edição de frequência, preserve a distinção entre os prazos configuráveis; não transforme o padrão de laboratório em prazo universal.

## Aceite que depende do navegador

Os casos DOM em `test/manual-por-perfil.test.tsx` exercitam o menu e a rota reais, usam sessões sintéticas e não são prova de runtime. No Fedora, usar o JAR com estes assets e o laboratório isolado autorizado com PostgreSQL real; Redis conforme o ensaio aplicável.

1. **Todos os perfis:** entrar com uma conta sintética por perfil em contexto separado. Abrir o manual pelo menu com o teclado, conferir foco no título e nos atalhos iniciais e verificar a identificação do perfil e os capítulos da tabela. Escolher uma tarefa sugerida e conferir se o título dos passos recebe foco. Navegar por teclado; testar busca com e sem acento, nenhum resultado sem trocar a leitura, limpar com Esc, abrir tarefa, voltar no navegador, retornar à busca e voltar ao topo. Recarregar o link direto com sessão ativa. Testar link de capítulo indisponível, troca de perfil e entrada sem sessão.
2. **Operacional e Gestor local:** usar lotação, turno, vínculo e datas fictícios. Conferir dia elegível, data fora da janela e data futura, além de presença parcial, confirmação, revisão e decisão da Gestão Local. Comparar a janela configurada no JAR com o que a tela mostra. Para a Gestão Local, conferir rascunho, empresa, composição, Data da publicação, Referência SEI, prévia, aceite dos impactos e confirmação da publicação onde houver preparação autorizada.
3. **Estadual e Nacional:** conferir escopo dos filtros e exportação autorizada, depois confirmar que a gestão de contas apresenta somente o nível correspondente. **Presidente:** conferir recorte agregado, consulta de ocorrência por ID com e sem autorização, prévia nacional e ausência dos fluxos de emissão formal e frequência diária.
4. **Administrador técnico:** conferir parâmetros sem gravar, logs, estrutura e permissões excepcionais com dados sintéticos, sem confundir a visibilidade na página com autorização de escrita negocial.
5. **Capturas e vídeos:** gravar somente fluxos executados no navegador real, com escopo confirmado. Usar dados fictícios, sem áudio, com legendas pt-BR e sem capturar credenciais, documentos restritos ou identificadores reais. Compare cada passo, captura, trecho de vídeo e legenda com a tela que foi realmente usada. Teste também a leitura sem mídia, a ampliação, a busca no vídeo e uma sessão sem autorização para o outro perfil. Para configurar a pasta externa e registrar evidências, use o [contrato de captação e publicação](MANUAL_MIDIAS_LEIA-ME.md). Qualquer distribuição externa depende da audiência autorizada.

## Critérios de leitura no desktop

Na candidata anterior ao refinamento, duas capturas privadas no Chromium com a conta sintética de Administrador técnico registraram a abertura do manual e a seleção de **Configurações do sistema**. Na primeira, a capa ocupava cerca de 260 px antes do sumário de 19 capítulos e o exemplo de busca ficava cortado na coluna. Na segunda, o artigo de parâmetros estava aberto enquanto outra linha no alto do sumário parecia selecionada ao passar o ponteiro; a linha do capítulo real ficava abaixo da dobra. Essas observações dizem respeito a esse perfil e às imagens anteriores, não constituem aceite da versão refinada.

Critérios desta revisão de estrutura: chegar a uma tarefa da conta sem conhecer o nome do módulo; distinguir o capítulo em leitura, o item sob o ponteiro e o foco do teclado; pesquisar sem trocar o texto enquanto se digita; chegar aos passos pelo endereço da tarefa e voltar à busca sem redigitar. As capturas privadas não fazem parte do pacote público.
