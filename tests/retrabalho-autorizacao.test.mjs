import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {createHmac} from 'node:crypto';
import {carregarCors} from './cors-vm.mjs';
function ambiente(){
 let handler,leituras=0;
 const env={EQUIPE_JWT_SECRET:'segredo-ficticio-de-teste',DRE_TOKEN:'maquina-ficticia',DRE_COLLECTOR_TOKEN:'coletor-ficticio'};
 const sb={from(){return {select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{config:{}},error:null})};}};
 const ctx={Deno:{env:{get:k=>env[k]||''},serve:fn=>handler=fn},createClient:()=>sb,consultarRetrabalhos:async()=>{leituras++;return {ok:true,versao:1,itens:[]};},crypto:globalThis.crypto,Request,Response,TextEncoder,TextDecoder,atob,btoa,console};
 vm.createContext(ctx);carregarCors(ctx);const code=fs.readFileSync(new URL('../supabase/functions/dre-sync/index.ts',import.meta.url),'utf8').replace(/^import .*;$/mg,'');vm.runInContext(stripTypeScriptTypes(code),ctx);
 const jwt=(sis='dre',exp=Math.floor(Date.now()/1000)+60)=>{const h=Buffer.from('{"alg":"HS256"}').toString('base64url'),p=Buffer.from(JSON.stringify({sis,sub:'direcao-ficticia',exp,papel:'equipe'})).toString('base64url'),sig=createHmac('sha256',env.EQUIPE_JWT_SECRET).update(h+'.'+p).digest('base64url');return h+'.'+p+'.'+sig;};
 return {leituras:()=>leituras,jwt,async call(headers={}){const r=await handler(new Request('https://fixture/dre-sync',{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify({action:'retrabalhos',de:'2026-09-01',ate:'2026-09-30'})}));return {status:r.status,body:await r.json()};}};
}
test('PCP exige crachá DRE válido; sem autenticação, outro sistema e token de máquina não leem',async()=>{for(const tipo of ['sem','outro','expirado','maquina','coletor']){const s=ambiente(),headers=tipo==='outro'?{authorization:'Bearer '+s.jwt('pcp')}:tipo==='expirado'?{authorization:'Bearer '+s.jwt('dre',1)}:tipo==='maquina'?{'x-token':'maquina-ficticia'}:tipo==='coletor'?{'x-token':'coletor-ficticio'}:{};const r=await s.call(headers);assert.ok(r.status===401||r.status===403,tipo+': '+r.status);assert.equal(s.leituras(),0);}});
test('leitor autenticado do DRE recebe a projeção de retrabalho sem disparar escrita ou coleta',async()=>{const s=ambiente(),r=await s.call({authorization:'Bearer '+s.jwt()});assert.equal(r.status,200);assert.equal(r.body.ok,true);assert.equal(s.leituras(),1);});
