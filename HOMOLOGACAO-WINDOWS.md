# SGT: entrega para homologação Windows

Cópia do Fedora de 1º de dezembro de 2026. HEAD: b20b659bfca802465cd317910248342c2897bc99. Branch: codex/sgt-progresso-seguro-20261111. As evidências abaixo se referem ao código de aplicação no HEAD indicado.

## Situação no Fedora
**Homologação integral de produção não comprovada.** A campanha histórica de 09/11 aprovou a homologação funcional integrada do laboratório desktop no recorte examinado. A paridade posterior do painel passou na bancada local (886 React, 811 Java unitários, 1.601 casos de integração/JAR/recuperação e 137 Python, conforme o recibo). A demonstração sintética RJ posterior registrou build limpa com 825 unitários e dois ITs PostgreSQL aprovados, mas Windows nativo não foi executado. As contagens pertencem a cortes diferentes e não devem ser somadas nem transferidas ao build Windows.

- [Estado atual](DOCUMENTACAO/ESTADO_ATUAL.md)
- [Homologação funcional histórica](DOCUMENTACAO/CODEX/CAMPANHA_20261109/HOMOLOGACAO_FUNCIONAL_LABORATORIO.md)
- [Paridade do painel](DOCUMENTACAO/CODEX/DASHBOARD_20261111/CORRECAO_PARIDADE_20261112.md)
- [Demonstração RJ e escopo Windows](DOCUMENTACAO/CODEX/POPULACAO_RJ_20261116/USO.md)
- [Ensaios de produção em laboratório](DOCUMENTACAO/CODEX/PRODUCAO_20261111/BRIEF.md)

Backend: JAVA. Frontend: React. Use PostgreSQL isolado com schema gerenciado por Hibernate/JPA e Redis isolado quando requerido. Mantenha a demonstração desligada inicialmente; teste-a separadamente em banco/Redis próprios. Valide HTTPS/certificado e Chrome no destino, perfis e isolamento de sessão, contratos/frequência, relatórios e dashboards, persistência, reinício e restauração de backup em instalação separada. Não retome o roteiro histórico de MySQL como configuração atual.

## Procedimento inicial para o Codex no Windows

1. Copie toda esta pasta do SSD para caminho curto em NTFS, por exemplo C:\Projetos\SGT, incluindo .git. Abra somente esta pasta como projeto e leia o AGENTS.md e os documentos acima.
2. Confira HEAD, status Git e versões de Java, Maven Wrapper, Node/npm e PostgreSQL nos manifestos/README atuais. Para SGT, confira também Redis. Não instale serviço, abra portas públicas ou toque em bases existentes por conta própria.
3. Use novos bancos, roles e portas de laboratório, dados sintéticos e credenciais fornecidas no ambiente Windows. Use os arquivos .env.example versionados para entender as variáveis; forneça os valores separadamente. Desative envio de e-mail e não propague credenciais de teste para outro ambiente.
4. Gere novo build React e integre os assets pelo fluxo do repositório; rode a validação Java pelo mvnw.cmd a partir da pasta do backend. Teste o JAR resultante, com hashes dos binários e identidade da fonte. Scripts .sh e instrumentação do Fedora são referências, não provas Windows.
5. Execute os cenários pendentes com as interfaces e serviços reais de laboratório. Registre comandos, versão, dados sintéticos, resultado, defeitos e lacunas. Rode regressão para cada correção. Não faça push/deploy nem declare liberação sem autorização e evidência suficiente.

Os JARs do Fedora são históricos e não fazem parte deste commit. Gere e valide um JAR novo no Windows. Esta documentação não executou um novo ensaio.
