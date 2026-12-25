import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {carregarCors} from './cors-vm.mjs';

const ORIGENS = [
  'https://leogpereira-afk.github.io',
  'https://www.minaslab.online',
  'https://minaslab.online',
  'https://domoconstrutora.com.br',
  'https://www.domoconstrutora.com.br',
  'https://impresilk.com.br',
  'https://www.impresilk.com.br',
];
const ALLOW_HEADERS = 'authorization, x-client-info, apikey, content-type, x-token';
const ALLOW_METHODS = 'POST, OPTIONS';

function helperCors() {
  const ctx = {};
  vm.createContext(ctx);
  carregarCors(ctx);
  return ctx;
}

function conferirCabecalhos(headers, origemEsperada) {
  assert.equal(headers.get('access-control-allow-headers'), ALLOW_HEADERS);
  assert.equal(headers.get('access-control-allow-methods'), ALLOW_METHODS);
  assert.equal(headers.get('vary'), 'Origin');
  const acao = headers.get('access-control-allow-origin');
  if (origemEsperada) {
    assert.equal(acao, origemEsperada);
    assert.equal(acao.includes(','), false);
    assert.notEqual(acao, '*');
  } else {
    assert.equal(acao, null);
  }
}

test('allowlist do helper tem as 7 origens oficiais e ecoa só a origem pedida', () => {
  const src = fs.readFileSync(new URL('../supabase/functions/_shared/cors.ts', import.meta.url), 'utf8');
  for (const origem of ORIGENS) assert.equal(src.includes(`"${origem}"`), true, origem);
  const {corsHeaders} = helperCors();
  for (const origem of ORIGENS) {
    const h = corsHeaders(origem);
    assert.equal(h['Access-Control-Allow-Origin'], origem);
    assert.equal(h['Vary'], 'Origin');
    assert.equal(h['Access-Control-Allow-Headers'], ALLOW_HEADERS);
    assert.equal(h['Access-Control-Allow-Methods'], ALLOW_METHODS);
    assert.equal(String(h['Access-Control-Allow-Origin']).includes(','), false);
  }
});

test('sem Origin o helper não inventa Access-Control-Allow-Origin', () => {
  const {corsHeaders} = helperCors();
  for (const origem of [null, '']) {
    const h = corsHeaders(origem);
    assert.equal('Access-Control-Allow-Origin' in h, false);
    assert.equal(h['Vary'], 'Origin');
    assert.equal(h['Access-Control-Allow-Headers'], ALLOW_HEADERS);
    assert.equal(h['Access-Control-Allow-Methods'], ALLOW_METHODS);
  }
});

test('origem fora da lista não é refletida e Vary: Origin permanece', () => {
  const {corsHeaders} = helperCors();
  for (const origem of [
    'https://evil.example',
    'https://leogpereira-afk.github.io.evil.com',
    'http://minaslab.online',
    'https://minaslab.online/',
    'null',
  ]) {
    const h = corsHeaders(origem);
    assert.equal('Access-Control-Allow-Origin' in h, false);
    assert.equal(h['Vary'], 'Origin');
    assert.notEqual(h['Access-Control-Allow-Origin'], origem);
  }
});

test('dre-sync e dre-financas não usam mais Access-Control-Allow-Origin *', () => {
  for (const arquivo of [
    'supabase/functions/dre-sync/index.ts',
    'supabase/functions/dre-financas/index.ts',
    'supabase/functions/_shared/cors.ts',
  ]) {
    const src = fs.readFileSync(new URL('../' + arquivo, import.meta.url), 'utf8');
    assert.equal(src.includes('Access-Control-Allow-Origin": "*"'), false, arquivo);
    assert.equal(src.includes("Access-Control-Allow-Origin': '*'"), false, arquivo);
  }
  for (const arquivo of ['supabase/functions/dre-sync/index.ts', 'supabase/functions/dre-financas/index.ts']) {
    const src = fs.readFileSync(new URL('../' + arquivo, import.meta.url), 'utf8');
    assert.match(src, /from "\.\.\/_shared\/cors\.ts"/);
    assert.match(src, /corsHeaders\(req\.headers\.get\("Origin"\)\)/);
  }
});

function servidorSync() {
  let handler;
  const env = {DRE_TOKEN: 'machine-test', DRE_COLLECTOR_TOKEN: 'collector-test', EQUIPE_JWT_SECRET: 'fixture-only-not-real'};
  const sb = {
    rpc: async () => ({data: false, error: null}),
    from() {
      const b = {select() { return b; }, eq() { return b; }, maybeSingle: async () => ({data: {config: {permissoes: {}}}, error: null})};
      return b;
    },
  };
  const ctx = {
    Deno: {env: {get: k => env[k] || ''}, serve: f => { handler = f; }},
    createClient: () => sb,
    consultarIndicadores: async () => ({ok: true}),
    gravarPosicao: async () => ({ok: true}),
    arquivarIntel: async () => ({ok: true}),
    consultarRetrabalhos: async () => ({ok: true}),
    consultarCompetencia: async () => ({ok: true}),
    gravarCompetencia: async () => ({ok: true}),
    ErroCompetencia: class ErroCompetencia extends Error {},
    coleta: async () => ({status: 200, body: {ok: true}}),
    Request, Response, crypto: globalThis.crypto, TextEncoder, TextDecoder, atob, btoa, console,
  };
  vm.createContext(ctx);
  carregarCors(ctx);
  vm.runInContext(stripTypeScriptTypes(fs.readFileSync(new URL('../supabase/functions/dre-sync/coleta.ts', import.meta.url), 'utf8').replace(/export /g, '')), ctx);
  const src = fs.readFileSync(new URL('../supabase/functions/dre-sync/index.ts', import.meta.url), 'utf8').replace(/^import .*;$/mg, '');
  vm.runInContext(stripTypeScriptTypes(src), ctx);
  return handler;
}

function servidorFinancas() {
  let handler;
  const env = {DRE_TOKEN: 'machine-test', DRE_COLLECTOR_TOKEN: 'collector-test', EQUIPE_JWT_SECRET: 'fixture-only-not-real'};
  const sb = {
    rpc: async () => ({data: false, error: null}),
    from() {
      const b = {select() { return b; }, eq() { return b; }, maybeSingle: async () => ({data: null, error: null})};
      return b;
    },
  };
  const ctx = {
    Deno: {env: {get: k => env[k] || ''}, serve: f => { handler = f; }},
    createClient: () => sb,
    Request, Response, URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    crypto: globalThis.crypto, TextEncoder, TextDecoder, atob, console, fetch: async () => new Response('{}'),
  };
  vm.createContext(ctx);
  carregarCors(ctx);
  const src = fs.readFileSync(new URL('../supabase/functions/dre-financas/index.ts', import.meta.url), 'utf8').replace(/^import .*;$/mg, '');
  vm.runInContext(stripTypeScriptTypes(src), ctx);
  return handler;
}

async function chamar(handler, {method = 'POST', origin, action} = {}) {
  const headers = {'content-type': 'application/json', 'x-token': 'machine-test'};
  if (origin !== undefined) headers.Origin = origin;
  const req = new Request('https://fixture/fn', {
    method,
    headers,
    body: method === 'OPTIONS' ? undefined : JSON.stringify({action}),
  });
  return handler(req);
}

for (const [nome, abrir, action] of [
  ['dre-sync', servidorSync, 'ping'],
  ['dre-financas', servidorFinancas, 'statusConfig'],
]) {
  test(`${nome}: OPTIONS e POST ecoam cada origem oficial`, async () => {
    const handler = abrir();
    for (const origem of ORIGENS) {
      const preflight = await chamar(handler, {method: 'OPTIONS', origin: origem, action});
      assert.equal(preflight.status, 200);
      conferirCabecalhos(preflight.headers, origem);
      const post = await chamar(handler, {origin: origem, action});
      conferirCabecalhos(post.headers, origem);
      const corpo = await post.json();
      assert.equal(corpo.ok, true);
    }
  });

  test(`${nome}: chamada sem Origin continua respondendo`, async () => {
    const handler = abrir();
    const preflight = await chamar(handler, {method: 'OPTIONS', action});
    assert.equal(preflight.status, 200);
    conferirCabecalhos(preflight.headers, null);
    const post = await chamar(handler, {action});
    conferirCabecalhos(post.headers, null);
    const corpo = await post.json();
    assert.equal(corpo.ok, true);
  });

  test(`${nome}: origem estranha não entra no Allow-Origin`, async () => {
    const handler = abrir();
    const origem = 'https://ataque.example';
    const preflight = await chamar(handler, {method: 'OPTIONS', origin: origem, action});
    conferirCabecalhos(preflight.headers, null);
    const post = await chamar(handler, {origin: origem, action});
    conferirCabecalhos(post.headers, null);
    const corpo = await post.json();
    assert.equal(corpo.ok, true);
  });
}
