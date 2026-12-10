# Reestruturação da análise financeira

## Escopo e arquitetura

A versão inspecionada do repositório é JavaScript estático, sem build React/Vite. A implementação preserva essa arquitetura, o login unificado, os modelos financeiros e o cache existente. A camada nova é adicionada depois dos módulos atuais e mantém as telas de gestão existentes como subseções.

- `analise-modelo.js`: fotografia consistente do período, composição de rubricas, comparação, histórico, seleção de movimentos, normalização de retrabalho e CSV.
- `analise-ui.js`: seis áreas de navegação, Visão Geral, Resultado, Plano de Contas, Análise CFO, Retrabalho e painel lateral reutilizável.
- `analise.css`: identidade Indigo, cores semânticas, claro/escuro, adaptação de valores e navegação mobile.
- `supabase/functions/dre-sync/retrabalhos.mjs`: consulta autenticada e de leitura ao cache PCP.

Não há migração de banco ou framework. A nova ação precisa ser publicada junto da função existente para que a leitura PCP funcione na versão online. A função não é republicada automaticamente pelo GitHub Pages. Sem essa ação no servidor, a interface mantém os dados mensais existentes e informa a indisponibilidade da consulta PCP, com opção de tentar novamente.

## Painel de detalhe

`abrir(tipo, id)` aceita `rubrica`, `conta`, `os` e `retrabalho`. As renderizações compartilham a mesma fotografia do período. A pilha local permite voltar à seleção anterior; o `dialog` nativo preserva a contenção de foco, Escape e a interação existente com o histórico do navegador.

`ImpresilkAnalise.abrirConta(code)` é a entrada pública para novos atalhos. `ImpresilkAnalise.foto()` expõe a fotografia da seleção; `exportRows()` usa a mesma fonte das telas. Não disponibiliza credenciais nem operações de escrita.

A composição de rubricas usa os resíduos e as classificações do `DRESimples`, sem somar novamente pais e filhas. Os totais são reconciliados em centavos nos testes. A competência continua no `DREModelo`; não recebe valores de caixa por conveniência. Na falta de distribuição por conta, o detalhe da competência explica a lacuna.

Favoritos guardam somente códigos, em chave local isolada pelo mesmo escopo de acesso usado no app. A leitura adicional do PCP fica em memória e não é gravada em registros mensais ou no cache financeiro persistente.

## Verificação

```sh
python3 -m unittest discover -s tests -v
node --disable-warning=ExperimentalWarning --test tests/*.test.mjs
python3 scripts/build_site.py dist
npm i --no-save --no-package-lock playwright@1.62.1
npx playwright install chromium
node tests/analise-browser.mjs
```

No Windows, os testes aceitam `PYTHON` com o caminho do interpretador e `PYTHONUTF8=1`. A resolução de caminhos dos testes foi tornada portátil. `PLAYWRIGHT` e `CHROME` podem indicar as dependências locais do navegador; em Linux, o aceite usa o Chromium instalado pelo Playwright.

O aceite navega com dados fictícios em 1440px e 390px, intercepta as respostas do Supabase e bloqueia toda rede externa. Gera capturas, CSV, PDF e recibo JSON. Ele não é um teste de produção nem comprova a integridade do histórico financeiro empresarial.

## Publicação e reversão

O pacote estático usa a lista pública explícita de `scripts/build_site.py` e o cache shell v150. Nenhum dado empresarial ou segredo entra no pacote. Autenticação, RLS e permissões existentes permanecem no servidor.

Para publicar após revisão: implantar `dre-sync` com todos os imports existentes e `retrabalhos.mjs`; verificar a nova ação com crachá DRE e recusa de credencial inválida; então publicar o frontend pelo fluxo usual do Pages. Não executar scripts de coleta, compra, envio ou alteração de dados para fazer essa validação.

O script legado `scripts/publicar-functions.sh` não inclui todos os módulos locais; não deve ser usado isoladamente para esta publicação. Prefira o deploy oficial da função, que empacota seu grafo de imports, ou o conector Supabase com a lista completa de arquivos. Nenhum deploy foi disparado pela implementação local.

Reversão: restaurar a revisão anterior do frontend e incrementar o cache shell em conjunto; a ação de leitura pode ser removida da função sem migração de dados. Os coletores e as tabelas permanecem intactos.

## Limites que permanecem

- Custos e vínculos financeiros de retrabalho dependem dos campos listados no contrato específico.
- Contas por competência exigem um razão dessa base; não são inferidas do caixa.
- Períodos históricos com trilha resumida não ganham lançamentos reconstruídos.
- Identificação do mês em menos de dez segundos é objetivo de design; exige validação com a Direção, não é uma medição de usabilidade comprovada pelo teste automatizado.
