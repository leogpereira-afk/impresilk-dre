import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
import vm from 'node:vm';

const arquivo = new URL('../supabase/functions/dre-cemig/index.ts', import.meta.url);
const codigo = new vm.Script(stripTypeScriptTypes(
  readFileSync(arquivo, 'utf8').replace(/^import .*;$/mg, '')
), {filename: arquivo.pathname});
const chave = 'fixture-cemig-local';
const fonte = {nomes:{usinas:{'0001':'Usina fictícia'}}, lotes:[{usina:'0001', mes:'2020-02', geracao:30}]};
const falha = {message:'detalhe privado da consulta'};

function cracha(campos = {}, segredo = chave) {
  const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const payload = {sub:'titular-teste', sis:'dre', papel:'direcao', exp:Math.floor(Date.now()/1000)+600, ...campos};
  const dados = b64({alg:'HS256'}) + '.' + b64(payload);
  return dados + '.' + createHmac('sha256', segredo).update(dados).digest('base64url');
}

// O banco registra os filtros e pode simular até uma resposta de outra conta.
function servidor({
  revogacao = {data:false},
  configuracao = {data:{config:{permissoes:{}}}},
  extrato = {data:{valor:{titular:'titular-teste', dados:fonte}}}
} = {}) {
  let handler;
  const chamadas = [];
  const banco = {
    async rpc(nome, args) {
      chamadas.push([nome, {...args}]);
      return revogacao;
    },
    from(tabela) {
      const filtros = {};
      return {
        select(colunas) { chamadas.push([tabela, colunas, filtros]); return this; },
        eq(k,v) { filtros[k] = v; return this; },
        async maybeSingle() { return tabela === 'dre_config_global' ? configuracao : extrato; }
      };
    }
  };
  codigo.runInNewContext({
    Deno:{env:{get:nome => nome === 'EQUIPE_JWT_SECRET' ? chave : ''}, serve:fn => {handler = fn;}},
    createClient:() => banco,
    crypto:globalThis.crypto, atob, TextEncoder, TextDecoder, Request, Response
  });
  async function consultar({jwt = cracha(), headers = {}, body = {action:'extratos'}, method = 'POST'} = {}) {
    const req = new Request('https://example.invalid/dre-cemig', {
      method, headers:{...(jwt ? {authorization:'Bearer ' + jwt} : {}), ...headers},
      body:method === 'POST' ? JSON.stringify(body) : undefined
    });
    const resposta = await handler(req);
    assert.match(resposta.headers.get('cache-control'), /no-store/);
    const dados = resposta.status === 204 ? null : await resposta.json();
    if (!resposta.ok) {
      assert.equal(dados.fonte, undefined);
      assert.doesNotMatch(JSON.stringify(dados), /Usina fictícia|detalhe privado|titular-teste/);
    }
    return {status:resposta.status, dados};
  }
  return {consultar, chamadas};
}

test('Cemig · titular e administrador recebe somente o extrato, com filtro de titularidade no banco', async () => {
  const s = servidor();
  assert.deepEqual(await s.consultar(), {status:200, dados:{ok:true, fonte}});
  assert.deepEqual(s.chamadas, [
    ['acesso_revogado', {p_sistema:'dre', p_sub:'titular-teste', p_papel:'direcao'}],
    ['dre_config_global', 'config', {id:true}],
    ['dre_meta', 'valor', {chave:'cemig_gd', 'valor->>titular':'titular-teste'}]
  ]);
});

test('Cemig · sessão ausente, expirada, sem prazo, inválida ou de outro sistema não consulta o banco', async () => {
  const s = servidor();
  for (const jwt of [null, cracha({exp:1}), cracha({exp:undefined}), cracha({sub:'  '}),
                     cracha({sis:'brief'}), cracha({}, 'fixture-outra-chave')]) {
    const r = await s.consultar({jwt});
    assert.equal(r.status, 401);
    assert.equal(r.dados.semSessao, true);
  }
  assert.deepEqual(s.chamadas, []);
});

test('Cemig · token de máquina, parâmetros de titular e escrita não liberam a consulta', async () => {
  const s = servidor();
  const headers = {'x-token':'fixture-coletor'};
  assert.equal((await s.consultar({headers, jwt:null})).status, 401);
  assert.equal((await s.consultar({headers})).status, 403);
  assert.equal((await s.consultar({body:{action:'extratos', titular:'outra-conta'}})).status, 400);
  assert.equal((await s.consultar({body:{action:'salvar'}})).status, 400);
  assert.equal((await s.consultar({method:'GET'})).status, 405);
  assert.equal((await s.consultar({method:'OPTIONS'})).status, 204);
  assert.deepEqual(s.chamadas, []);
});

test('Cemig · revalida a revogação a cada leitura e bloqueia quando a consulta falha', async () => {
  const revogacao = {data:false};
  const s = servidor({revogacao});
  assert.equal((await s.consultar()).status, 200);
  revogacao.data = true;
  assert.equal((await s.consultar()).status, 403);
  revogacao.data = null;
  assert.equal((await s.consultar()).status, 503);
  revogacao.data = false;
  revogacao.error = falha;
  assert.equal((await s.consultar()).status, 503);
  assert.deepEqual(s.chamadas.slice(3).map(c => c[0]), Array(3).fill('acesso_revogado'));
});

test('Cemig · papel efetivo de leitura ou edição restringe até o titular com crachá de direção', async () => {
  for (const papel of ['leitura','edicao']) {
    const s = servidor({configuracao:{data:{config:{permissoes:{'titular-teste':papel}}}}});
    assert.equal((await s.consultar()).status, 403);
    assert.deepEqual(s.chamadas.map(c => c[0]), ['acesso_revogado','dre_config_global']);
  }
});

test('Cemig · administrador de outra conta não recebe o extrato mesmo se o banco devolver a linha', async () => {
  const s = servidor();
  const r = await s.consultar({jwt:cracha({sub:'outro-admin', papel:'admin'})});
  assert.equal(r.status, 403);
  assert.equal(r.dados.restrito, true);
  assert.equal(s.chamadas.at(-1)[2]['valor->>titular'], 'outro-admin');
  assert.equal((await servidor({extrato:{data:null}}).consultar()).status, 403);
});

test('Cemig · erros de permissão, de banco e extrato incompleto falham sem expor dados', async () => {
  for (const caso of [{configuracao:{error:falha}}, {configuracao:{data:null}}, {extrato:{error:falha}},
                      {extrato:{data:{valor:{titular:'titular-teste', dados:{nomes:{}, lotes:[]}}}}}]) {
    assert.equal((await servidor(caso).consultar()).status, 503);
  }
});
