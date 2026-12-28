// sw.js — Service Worker da PWA. HTML pela rede. Recursos versionados do cache local.
//
// ▶ A cada mudança nos arquivos, SUBA o número do CACHE (v1 → v2 → …). No
//   evento "activate", limpar somente versões anteriores do DRE.
const CACHE = 'dre-shell-v173';

// O MESMO número precisa estar no ?v= dos <link>/<script> do index.html. O
// Service Worker só manda no que passa por ele; o cache HTTP do navegador é
// outra camada, e sem o ?v= ele continua servindo CSS/JS velhos depois do
// deploy — foi assim que a tela ficou desencontrada do código na v46.
const V = CACHE.split('-v')[1];

// Arquivos estáticos pré-cacheados na instalação (o "app shell"). São o mínimo
// para o app abrir offline. Outras origens passam direto pela rede; nada de CDN
// é guardado.
const SHELL = [
  `./antecipacoes.js?v=${V}`,
  `./inteligencia-modelo.js?v=${V}`, `./inteligencia.js?v=${V}`, `./inteligencia.css?v=${V}`,
  `./cemig-extrato.js?v=${V}`, `./cemig-modelo.js?v=${V}`, `./cemig.js?v=${V}`, `./cemig.css?v=${V}`, `./rolagem.js?v=${V}`, `./rolagem.css?v=${V}`,
  `./gerencia-guia.js?v=${V}`, `./gerencia-operacao.js?v=${V}`, `./gerencia-tesouraria.js?v=${V}`, `./gerencia-controle.js?v=${V}`, `./gerencia-dre.js?v=${V}`, `./gerencia.js?v=${V}`, `./gerencia.css?v=${V}`,
  `./analise-modelo.js?v=${V}`, `./competencia-erp.js?v=${V}`, `./analise-ui.js?v=${V}`, `./analise.css?v=${V}`,
  `./permutas.js?v=${V}`,
  `./silk-design.css?v=${V}`, `./dre-3d.css?v=${V}`, `./silk-compacto.webp?v=${V}`,
  `./plano-contas.js?v=${V}`,
  `./auditoria.js?v=${V}`,
  `./fechamento.js?v=${V}`,
  `./cache-local.js?v=${V}`,
  `./comparativos.js?v=${V}`,
  `./gestao.js?v=${V}`,
  `./parametros.js?v=${V}`,
  `./dfc.js?v=${V}`,
  `./compacto.css?v=${V}`,
  `./graficos.css?v=${V}`,
  './',
  './index.html',
  `./indicadores.js?v=${V}`,
  `./indicadores-modelo.mjs?v=${V}`,
  `./indicadores.css?v=${V}`,
  `./app.js?v=${V}`,
  `./coleta-ui.js?v=${V}`,
  `./cfo-modelo.js?v=${V}`,
  `./cfo.js?v=${V}`,
  `./pdf-cfo.js?v=${V}`,
  `./cfo.css?v=${V}`,
  `./styles.css?v=${V}`,
  `./financeiro.js?v=${V}`,
  `./graficos.js?v=${V}`,
  `./dre-modelo.js?v=${V}`,
  `./demonstrativos.js?v=${V}`,
  `./glossario.js?v=${V}`,
  `./config.js?v=${V}`,
  `./auth.js?v=${V}`,
  `./snippets/entrada-google.js?v=${V}`,
  './logo.webp',
  './inter-pt-v1.woff2',
  './inter-extra-v1.woff2',
  './icone-192.png',
];

// Gerador de PDF num cache próprio, que não muda de nome a cada versão: o
// activate só apaga dre-shell-v*, então os ~400 KB do jsPDF são baixados uma
// vez e o PDF funciona offline. Trocar o nome só quando o vendor mudar.
const VENDOR='dre-vendor-jspdf-1',VENDOR_ARQ=['./vendor/jspdf.umd.min.js','./vendor/jspdf.plugin.autotable.min.js'];

// build_site.py preenche as assinaturas a partir dos arquivos publicados.
// No desenvolvimento e em navegadores sem SRI, conservar as regras anteriores.
const INTEGRIDADE = {};
async function instalarShell(cache) {
  if (!Object.keys(INTEGRIDADE).length || !('integrity' in Request.prototype)) {
    return cache.addAll(SHELL.map(u => new Request(u, {
      cache: u === './' || u === './index.html' ? 'reload' : 'default'
    })));
  }
  const pedidos = SHELL.map(url => {
    const integrity = INTEGRIDADE[url];
    if (!integrity) throw Error('Arquivo sem integridade: ' + url);
    return new Request(url, {cache: 'force-cache', integrity, redirect: 'error'});
  });
  try {
    // O navegador aceita até o cache HTTP vencido se os bytes coincidirem
    // com a versão publicada. A instalação continua sendo um único lote.
    await cache.addAll(pedidos);
  } catch (erro) {
    if (erro.name === 'QuotaExceededError') throw erro;
    // Sondar só o cache HTTP. Baixar novamente apenas os ausentes ou
    // divergentes, preservando a verificação de integridade no segundo lote.
    const segunda = await Promise.all(pedidos.map(async pedido => {
      try {
        const r = await fetch(new Request(pedido, {mode: 'same-origin', cache: 'only-if-cached'}));
        if (r.ok && !r.redirected && r.status !== 206) return new Request(pedido);
      } catch { /* arquivo ausente ou antigo */ }
      return new Request(pedido, {cache: 'reload'});
    }));
    await cache.addAll(segunda);
  }
}

// O vendor do PDF entra no mesmo waitUntil, mas uma falha nele não derruba a
// instalação (o PDF só fica sem funcionar offline).
self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all([
    caches.open(CACHE).then(instalarShell),
    caches.open(VENDOR).then(async (c) => { for (const u of VENDOR_ARQ) if (!(await c.match(u))) await c.add(u).catch(() => {}); }).catch(() => {}),
  ]).then(() => self.skipWaiting()));
});

// ACTIVATE: remove somente versões antigas deste aplicativo e assume o
// controle das abas já abertas.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(async nomes => {
      const scope=new URL('./',self.location).href;
      for(const name of nomes){
        if(name===CACHE)continue;
        if(name.startsWith('dre-shell-v'))await caches.delete(name);
        else if(/^app-shell-v\d+$/.test(name)){
          // Nomes antigos eram compartilhados com outros apps do mesmo domínio.
          const cache=await caches.open(name);
          for(const req of await cache.keys())if(req.url.startsWith(scope))await cache.delete(req);
          if(!(await cache.keys()).length)await caches.delete(name);
        }
      }
    })
      .then(() => self.clients.claim())
  );
});

// Somente URLs exatas do pacote instalado. Uma nova versão do HTML pode
// apontar para scripts mais novos enquanto o próximo SW ainda se instala.
const IMUTAVEIS = new Set(SHELL.filter(u => u.includes('?v=') || u.endsWith('.woff2'))
  .map(u => new URL(u, self.location).href));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  // Só lidamos com GET. POST/PUT (chamadas à API) passam direto pela rede.
  if (req.method !== 'GET') return;
  if (url.pathname.endsWith('/data.js')) return;
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL('./',self.location).pathname)) return;

  if (IMUTAVEIS.has(url.href)) {
    e.respondWith(caches.match(req, {cacheName: CACHE}).catch(() => null)
      .then(copia => copia || fetch(req)));
    return;
  }
  // Só o instalador pode substituir os arquivos da versão completa.
  // Se a próxima instalação falhar, a entrada offline ainda precisa apontar
  // para os mesmos scripts e estilos que já estão guardados neste aparelho.
  e.respondWith(fetch(req).catch(async () => {
    const cacheado = await caches.match(req);
    if (cacheado) return cacheado;
    if (req.mode === 'navigate') {
      const cache = await caches.open(CACHE);
      return (await cache.match('./index.html')) || Response.error();
    }
    return Response.error();
  }));
});
