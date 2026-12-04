# SGT 1.4.5 — checkpoint do candidato Fedora

Checkpoint da linha de trabalho `codex/sgt-progresso-seguro-20261111`, a partir de `5d3abb6ab6ac3cf522cc099f0c58f427a845878f`. As versões Maven e React convergem para **1.4.5**. Produção não homologada; este marco preserva a fonte para o ensaio funcional seguinte.

## O que entra no checkpoint

- Manual interativo por perfil, roteiros de captura, navegação e legendas em pt-BR. O conteúdo textual funciona sem a pasta de mídias.
- Build React integrado aos recursos estáticos do Java. O manifesto de origem identifica os 113 recursos da geração ativa; o sincronizador retira apenas os obsoletos registrados.
- Edição de rascunho com revisão esperada, preservação da jornada reduzida e conferência da revisão no momento de confirmar a publicação.
- Consulta de frequência gerencial por escopo, recorte e vigência; montagem do painel de fechamento compatível com o modo de leitura.
- Modo de cache Redis desligado sem conexão obrigatória, com diagnóstico distinto do Redis habilitado mas indisponível; ajuste do recorte de foto e testes de regressão correspondentes.

## Build pela fonte

1. Use as versões fixadas em [Toolchain](TOOLCHAIN.md): JDK 25, Maven Wrapper 3.9.16, Node 26.13.0 e npm 12.2.2. Não copie nenhum `.env` operacional para o clone.
2. Em `React/`: `npm ci --ignore-scripts --no-audit --no-fund`, depois `SGT_PUBLIC_ENV_TEMPLATE="$PWD/.env.example" npm run build` e `npm run sync:java:check`. Para estes bytes, o plano deve vir sem cópias ou remoções. A saída estática já está versionada para o build Java independente.
3. Em `JAVA/`: `bash ./mvnw -B -ntp -T1 clean package`. O JAR integrado sai em `JAVA/target/SGT.jar`. Para conferir o pacote de referência: `sha256sum target/SGT.jar`. Se a toolchain ou a saída diferirem, preserve o novo hash e valide o novo artefato; não atribua a ele os ensaios do hash anterior.

Artefato que foi executado no laboratório: SGT 1.4.5, 84.220.550 bytes, SHA-256 `81659a9ebe1a3477135134ae7da0b5edd51c32f74afd28551b84c6a59559ffcf`. Verificações anteriores deste candidato: 975 testes React, 864 unitários Java, 113 recursos estáticos comparados e duas estações virtuais autenticadas no Fedora com PostgreSQL 18.6 isolado e Redis desligado. O cenário das duas estações verificou login, sessão, manual e conflito de edição sobre a mesma revisão; não equivale ao ensaio de todas as rotinas.

## Mídias, PDFs e operação

O kit de referência `SGT-1.4.5-Fedora` continua separado da fonte e do JAR. Use somente a cópia de distribuição aprovada ou recrie as mídias a partir de [Manual de mídias](../../React/documentacao/MANUAL_MIDIAS_LEIA-ME.md). Mantenha `midias-manual/` ao lado de `SGT.jar` e aponte `SGT_MANUAL_MEDIA_DIR` para o caminho absoluto dessa pasta. Os 55 arquivos externos e os seis PDFs por perfil têm manifestos próprios no kit: `SHA256-MIDIAS.txt` e `SHA256-PDFS.txt`. A fonte e os roteiros são versionados; mídias, PDFs do kit, binários, dados e pareceres internos da auditoria não entram neste commit.

O ensaio foi no Fedora local com dados fictícios; não comprova rede física corporativa, certificado institucional, escala nacional ou recuperação no destino de produção. O SGE no Windows é outro projeto e outra campanha.
