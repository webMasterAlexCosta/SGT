# Manual ilustrado do SGT: contrato de captação e publicação

A captura deve sair do Chrome com o **SGT real no laboratório isolado** e dados fictícios. Uma captura documenta o resultado de cada passo; o vídeo mostra o caminho que chega a esses resultados. Uma lista de imagens, um mockup ou uma gravação sem verificação pós-ação não comprova o fluxo.

## Identidade e organização

| Perfil exato do SGT | ID externo da jornada | Tarefa no manual | Capturas previstas |
|---|---|---|---:|
| OPERACIONAL | `frequencia-operacional` | `frequencia-diaria/lancar-por-vinculo` | 5 |
| GESTOR_LOCAL | `contrato-publicacao-local` | `contratos-efetivo/publicar` | 5 |
| GESTOR_ESTADUAL | `frequencia-leitura-estadual` | `frequencia-diaria/grade-do-dia` | 4 |
| GESTOR_NACIONAL | `frequencia-mensal-nacional` | `relatorios-gerenciais/frequencia-mensal` | 3 |
| PRESIDENTE | `previa-administrativa-presidente` | `emissoes-administrativas/consultar-previa` | 3 |
| ADMINISTRADOR | `parametros-consulta-admin` | `configuracoes-sistema/conferir-parametro` | 3 |
| OPERACIONAL | `revisao-solicitar-operacional` | `frequencia-diaria/solicitar-revisao` | 4 |
| GESTOR_LOCAL | `revisao-decidir-local` | `frequencia-diaria/decidir-revisao` | 4 |

Os IDs acima não são links disponíveis por si só. A fonte textual é `src/modules/manual/roteirosManual.ts`. Os roteiros da captação, do PDF e do leitor usam os mesmos passos `p01`, `p02` etc. Cada passo tem ação, resultado esperado e texto alternativo. O recibo privado do laboratório registra o hash do JAR, o perfil, o cenário, o resultado efetivamente observado, os SHA-256 dos arquivos e as limitações. Não copie o recibo para a pasta publicada.

Prepare uma pasta externa por perfil e jornada. Exemplo de **convenção**, não afirmação de publicação:

```text
    <raiz externa>/ADMINISTRADOR/parametros-consulta-admin/
      p01.png
      p02.png
      p03.png
      jornada.mp4
      legendas.vtt
      jornada.json
```

- Use PNG de tela real, preferencialmente janela desktop a 1440 × 900 ou maior, sem ampliar artificialmente. Confira a legibilidade ao revisar e ao ampliar; mantenha o contexto da tela e enquadre a área útil para o PDF.
- Grave o fluxo real em MP4 (H.264, `faststart`, resolução da fonte preferencialmente 1080p). Deixe o resultado visível alguns segundos. Não grave login, senha, segundo fator, tokens, arquivos privados, dados de pessoas reais ou desktop fora da aplicação.
- Escreva `legendas.vtt` em UTF-8 e pt-BR, iniciando por `WEBVTT`. Legende o que está sendo feito e como confirmar o resultado. Reveja o vídeo com as legendas ligadas. O passo a passo do manual permanece disponível sem mídia.
- Nomeie as capturas conforme a ordem de passos. Limites por arquivo: 24 MiB para PNG, 700 MiB para MP4, 512 KiB para VTT e 24 KiB para o manifesto. O vídeo deve ter até 20 minutos. O `jornada.json` registra `idJornada`, `duracaoMs` e `passos`, uma lista ordenada de `{id, inicioMs}`; o primeiro marcador é 0, os demais são inteiros crescentes e menores que a duração medida. Use a versão final do vídeo para medir. Não invente tempos.
- Se faltarem dados ou estados sintéticos para comprovar um passo, deixe a jornada não publicada e registre o bloqueio. Não preencha lacunas com telas de conta privilegiada. Não reaproveite captura entre perfis se o menu, os campos, o escopo ou os efeitos não forem idênticos.

## Pasta externa e acesso

A variável opcional `SGT_MANUAL_MEDIA_DIR` indica um **diretório absoluto** de mídias, fora da árvore de assets e do JAR. Sem a variável ou sem uma jornada completa, o leitor continua exibindo o roteiro textual. A pasta publicada deve ser editável somente pelo responsável pela distribuição e somente para leitura pela identidade do processo Java; publique a jornada completa de uma vez, sem links simbólicos e sem sobrescrever material em uso. Não envie essa pasta para o Git nem para a compilação React.

O catálogo publicado tem a rota de leitura `/api/manual/midias`. O servidor usa o perfil da sessão, não um perfil escolhido na URL ou no navegador. Vídeos, imagens e legendas usam URLs relativas do mesmo servidor, somente para os IDs permitidos e materiais conferidos. Novas solicitações sem sessão válida ou fora do perfil autorizado não recebem os bytes. A resposta de mídia não deve ser persistida em cache compartilhado. O PDF incorpora as imagens sanitizadas autorizadas do perfil correspondente e não depende da sessão do navegador para exibi-las.

## Critérios antes de publicar

1. Confira cada PNG na resolução original e o PDF no tamanho de leitura. Compare com o texto do passo; se for necessário recortar para o PDF, mantenha o campo/efeito visível e não altere o conteúdo da tela. Ao abrir uma captura ampliada, confira que é uma imagem da mesma origem: não deve iniciar download em lote nem acionar o MP4.
2. Confirme que o MP4 não é solicitado antes de **Assistir ao vídeo**. No Chrome, reproduza com a faixa **Português (Brasil)**, confira os marcadores e faça uma busca próxima ao fim. Quando o navegador fizer uma requisição Range, confira HTTP 206, Content-Range e Content-Length correspondentes; um trecho já no buffer pode não gerar nova requisição. Os testes HTTP devem comprovar o protocolo de intervalo mesmo se o Chrome já tiver todos os bytes.
3. Valide com uma conta fictícia de cada perfil. Em sessão diferente não use a rota de mídia de outro perfil, salvo como teste defensivo de negação no laboratório. Confira que nunca há conteúdo de outro perfil e que o manual apresenta apenas a orientação permitida.
4. Confirme `Cache-Control: private, no-store` no catálogo e nos arquivos e que a rota não passa pelo cache HTTP do SGT, inclusive com Redis ativado. Verifique que as capturas, os vídeos, as legendas e seus manifestos de publicação não estão em `static` nem dentro do JAR.
5. Mova o pacote completo, não a pasta de trabalho. Se qualquer arquivo faltar ou os marcadores não corresponderem aos passos esperados, o servidor omite toda a publicação e o roteiro textual permanece. Não deixe a aplicação com permissão de escrita nessa raiz.
