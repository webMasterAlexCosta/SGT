# Sincronização de recursos React para o JAR do SGT

O Vite produz `React/dist`. O servidor empacota `JAVA/src/main/resources/static`. O manifesto de propriedade `JAVA/static-vite-manifest.json` fica fora de `resources`: ele registra caminhos relativos, tamanho e SHA-256 da última geração Vite instalada, não é servido e não faz parte do JAR.

## Procedimento

1. No workspace autorizado, preserve a saída anterior, o diretório estático, o manifesto e o JAR anterior com seus hashes. Não inclua configuração privada, base de dados ou mídia externa nessa cópia.
2. Compile com a toolchain do projeto. Execute `npm run sync:java:check` no React e confira `copiar` e `remover`. O modo de conferência só lê. A primeira adoção de estáticos existentes exige inventário de origem verificável; ter extensão JS/CSS, nome com hash ou bytes iguais não autoriza adotar um arquivo Java sem registro.
3. Execute `npm run sync:java` somente com esse plano aprovado, sem build concorrente ou alterações no destino. O sincronizador preserva arquivos não registrados e diretórios de terceiros. Bloqueia colisões, arquivos registrados alterados e links simbólicos em caminhos de saída. Para retirar algo, o arquivo precisa ter sido registrado, ainda ter seus bytes conferidos e não pertencer mais ao novo dist.
4. Confira de novo. Com os mesmos bytes, `copiar` e `remover` devem ficar vazios, sem reescrever conteúdo ou manifesto. Para empacotar, use uma saída Maven limpa: diretórios `target/classes` antigos podem conter arquivos que já não existem em static.
5. Compare a lista e os hashes do dist com os recursos da candidata, não só com o número de arquivos. Preserve qualquer estático Java de origem própria e não envie a pasta de mídia do manual para static.

O sincronizador instala os arquivos antes de trocar o `index.html` e só depois retira os obsoletos. Cada substituição é individual; não é uma transação de implantação. Em caso de interrupção ou alteração concorrente, não faça uma limpeza ampla para forçar a conclusão: confira o inventário, o estado da trava e recupere a combinação anterior de static e manifesto a partir do checkpoint. Não use o comando diretamente em uma instalação em uso.

## Abas antigas e rollback

O aplicativo usa carregamento tardio por arquivos com hash. No código atual não há tratamento próprio de `vite:preloadError` que migre automaticamente uma aba antiga. A rota SPA do Java encaminha para o índice os caminhos sem ponto, não recria um JS/CSS com hash de uma geração antiga. Uma aba deixada aberta pode, portanto, solicitar um chunk que só existe no JAR anterior quando abrir outro módulo. Nesta limpeza, os 113 recursos da geração ativa do JAR auditado são idênticos por SHA-256 aos da candidata limpa. Para uma aba já nessa geração, as referências não mudaram; o risco permanece para abas de gerações mais antigas e para futuras atualizações com hashes novos.

A recomendação para um destino autorizado é trocar o JAR inteiro em janela controlada e orientar as pessoas a concluir ou salvar o trabalho pendente e recarregar o SGT antes de continuar. Se for indispensável manter versões simultâneas, planeje e teste retenção externa temporária dos chunks ou encaminhamento de cada aba à geração correspondente; não considere essa operação provada por esta limpeza. Para reverter, preserve o JAR anterior inteiro com SHA conferido e verifique a compatibilidade com a configuração e o banco do destino. Após reverter, as abas também devem ser recarregadas. Não misture a entrada de um JAR com os chunks de outro.

## Dependências

A regra de agrupamento `vendor-excel` não é uma dependência; as exportações XLSX e PDF e as bibliotecas Java correspondentes não são retiradas por essa sincronização. O pin `@vitejs/plugin-basic-ssl` permanece no manifesto, lockfile, créditos e procedimento do kit. O Vite atual lê o PFX diretamente; retirar o pin é um trabalho separado que exige validar o conjunto das referências, a restauração do kit e HTTP/HTTPS com PFX sintético. Nenhum kit anterior deve ser substituído por inferência.
