import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const source=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
function client(){const storage=new Map();const ctx={localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},document:{addEventListener(){}},navigator:{onLine:true},crypto:globalThis.crypto};vm.createContext(ctx);vm.runInContext(source,ctx);vm.runInContext('setSyncState=()=>{};',ctx);return ctx;}
test('moeda BR é interpretada sem virar zero',()=>{assert.equal(vm.runInContext(`parseNum('R$ 1.234,56')`,client()),1234.56);});
test('texto monetário inválido é rejeitado',()=>{assert.throws(()=>vm.runInContext(`parseNum('12 reais inválidos')`,client()));});
test('edição durante envio continua na fila até ser confirmada',async()=>{
 const c=client();let release;const sent=[];c.api=(_a,args)=>{sent.push(args.registro.valor);if(sent.length===1)return new Promise(r=>release=r);return Promise.resolve({ok:true});};
 vm.runInContext(`enqueueUpsert({id:'Ago_2026',label:'Ago/2026',valor:100})`,c);
 const work=vm.runInContext('trySync()',c);
 vm.runInContext(`enqueueUpsert({id:'Ago_2026',label:'Ago/2026',valor:200})`,c);
 release({ok:true});await work;assert.deepEqual(sent,[100,200]);assert.equal(vm.runInContext('getQueue().length',c),0);
});
test('erro permanente nunca descarta dado não salvo',async()=>{const c=client();c.api=async()=>({erro:'Inválido'});vm.runInContext(`enqueueUpsert({id:'Ago_2026',label:'Ago/2026',valor:100})`,c);for(let i=0;i<27;i++)await vm.runInContext('trySync()',c);assert.equal(vm.runInContext('getQueue().length',c),1);});
test('conflito conserva edição e versão remota para revisão',async()=>{const c=client();c.api=async()=>({conflito:true,servidor:{id:'Ago_2026',valor:150}});vm.runInContext(`adoptServerMonth=()=>{};enqueueUpsert({id:'Ago_2026',label:'Ago/2026',valor:100})`,c);await vm.runInContext('trySync()',c);assert.equal(vm.runInContext('getQueue()[0]?.registro.valor',c),100);assert.equal(vm.runInContext('getQueue()[0]?.conflito.servidor.valor',c),150);});
test('histórico preserva nomes e metadados de cada mês',()=>{const c=client();const out=vm.runInContext(`monthsToDataset([{id:'Jan_2026',label:'Jan/2026',qualidade:{estado:'parcial'},cells:[{code:'2.1',name:'Antes',value:100}]},{id:'Fev_2026',label:'Fev/2026',cells:[{code:'2.1',name:'Depois',value:200}]}])`,c);assert.deepEqual(Array.from(out.accounts[0].names),['Antes','Depois']);assert.equal(out.registros[0].qualidade.estado,'parcial');});
test('nova edição parte da versão confirmada pelo servidor',async()=>{const c=client();const stamp='2026-09-09T20:00:00Z';c.api=async()=>({ok:true,registro:{id:'Ago_2026',label:'Ago/2026',atualizadoEm:stamp,cells:[{code:'1',value:100},{code:'2',value:0}]}});vm.runInContext(`salvarLocal(monthsToDataset([{id:'Ago_2026',label:'Ago/2026',atualizadoEm:'2026-01-01',cells:[{code:'1',value:100},{code:'2',value:0}]}]));enqueueUpsert(datasetRecords(getCurrentData())[0]);`,c);await vm.runInContext('trySync()',c);assert.equal(vm.runInContext('monthRecord(getCurrentData(),0,"nova").baseAtualizadoEm',c),stamp);});
test('falta de espaço na fila não finge que salvou a edição',()=>{const c=client();c.localStorage.setItem=()=>{throw new Error('QuotaExceededError');};assert.throws(()=>vm.runInContext(`enqueueUpsert({id:'Ago_2026'})`,c));});
test('importação atualiza nome apenas no mês escolhido',()=>{const c=client();const r=vm.runInContext(`(()=>{const d=monthsToDataset([{label:'Jan/2026',cells:[{code:'2',name:'Antes',value:10}]},{label:'Fev/2026',cells:[{code:'2',name:'Velho',value:20}]}]);return monthRecord(upsertMonth(d,'Fev/2026',[{code:'2',name:'Novo',value:30}]),1,'agora')})()`,c);assert.equal(r.cells[0].name,'Novo');});
test('importar mês não inventa contas zeradas de outros períodos',()=>{const c=client();const r=vm.runInContext(`prepararImportacao([{id:'Jan_2026',label:'Jan/2026',cells:[{code:'1',value:10},{code:'2',value:3},{code:'2.99',value:3}]}],'Fev/2026',[{code:'1',name:'Entradas',value:100},{code:'2',name:'Saídas',value:40}])`,c);assert.equal(r.cells.length,2);assert.equal(r.cells[0].value,100);});
test('backup de configurações exclui campos de credenciais e permissões',()=>{const c=client();const r=vm.runInContext(`configSegura({accessToken:'segredo',publicKey:'chave',permissoes:{equipe:'admin'},produtosCodigo:{A:'1.1'},regras:{reserva:100}})`,c);assert.deepEqual(Object.keys(r).sort(),['produtosCodigo','regras']);});

// Sair (25/09/2026): a cópia dos números sai do aparelho junto com a pessoa.
// Edição que não chegou à nuvem é tentada antes e só é apagada com confirmação.
const ler=(c,k)=>vm.runInContext(`localStorage.getItem(${JSON.stringify(k)})`,c);
function prepararSaida(c,{confirma=true}={}){
 const perguntas=[];
 vm.runInContext("document.getElementById=()=>({hidden:false,value:'',close(){}});STORE_KEY='dre_v2_data:equipe';MONTH_TS_KEY='dre_v2_ts:equipe';QUEUE_KEY='dre_v2_queue:equipe';localStorage.removeItem(QUEUE_KEY);localStorage.setItem(STORE_KEY,'{\"registros\":[{\"label\":\"Ago/2026\"}]}');localStorage.setItem(MONTH_TS_KEY,'{\"Ago/2026\":\"x\"}');",c);
 c.confirm=m=>{perguntas.push(m);return confirma;};c.AUTH={esquecer(){c.saiu=true;}};c.clearInterval=()=>{};
 return perguntas;
}
test('sair apaga do aparelho a cópia dos números',async()=>{
 const c=client();const perguntas=prepararSaida(c);
 await vm.runInContext('logout()',c);
 assert.equal(ler(c,'dre_v2_data:equipe'),null);
 assert.equal(ler(c,'dre_v2_ts:equipe'),null);
 assert.equal(perguntas.length,0);assert.equal(c.saiu,true);
});
test('sair com edição presa pergunta antes e, se a pessoa desiste, nada é apagado',async()=>{
 const c=client();const perguntas=prepararSaida(c,{confirma:false});c.api=async()=>{throw new Error('sem rede');};
 vm.runInContext(`enqueueUpsert({id:'Ago_2026',label:'Ago/2026',valor:100})`,c);
 await vm.runInContext('logout()',c);
 assert.equal(perguntas.length,1);assert.match(perguntas[0],/Uma edição ainda não chegou à nuvem/);
 assert.equal(c.saiu,undefined);
 assert.equal(vm.runInContext('getQueue().length',c),1);
 assert.notEqual(ler(c,'dre_v2_data:equipe'),null);
});
test('sair com edição presa e confirmação apaga a fila também',async()=>{
 const c=client();prepararSaida(c,{confirma:true});c.api=async()=>{throw new Error('sem rede');};
 vm.runInContext(`enqueueUpsert({id:'Ago_2026',label:'Ago/2026',valor:100})`,c);
 await vm.runInContext('logout()',c);
 assert.equal(c.saiu,true);
 assert.equal(ler(c,'dre_v2_queue:equipe'),null);
 assert.equal(ler(c,'dre_v2_data:equipe'),null);
});
test('sair envia antes a edição pendente quando há rede, sem perguntar',async()=>{
 const c=client();const perguntas=prepararSaida(c);const enviados=[];c.api=async(_a,args)=>{enviados.push(args.registro.valor);return {ok:true};};
 vm.runInContext(`enqueueUpsert({id:'Ago_2026',label:'Ago/2026',valor:100})`,c);
 await vm.runInContext('logout()',c);
 assert.deepEqual(enviados,[100]);assert.equal(perguntas.length,0);assert.equal(c.saiu,true);
});

test('leitura remota aparece mesmo sem espaço para cache, preservando a fila',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};c.boot=d=>{c.aplicado=d;};
 c.api=async action=>action==='permissions'?{permissoes:{leitura:true}}:action==='getCfg'?{ok:true,cfg:{}}:{ok:true,itens:[{id:'Set_2026',label:'Set/2026',cells:[{code:'1',value:200},{code:'2',value:40}]}]};
 vm.runInContext(`salvarLocal(monthsToDataset([{id:'Set_2026',label:'Set/2026',cells:[{code:'1',value:100}]}]));setQueue([])`,c);
 c.localStorage.setItem=()=>{throw new Error('QuotaExceededError');};
 await vm.runInContext('pullCloud()',c);
 assert.equal(c.aplicado?.registros[0].cells[0].value,200);
 assert.equal(vm.runInContext('getCurrentData().registros[0].cells[0].value',c),200);
 assert.equal(vm.runInContext('getQueue().length',c),0);
});
test('ausência e escopo de um mês não são substituídos pelos do último mês',()=>{
 const c=client();const r=vm.runInContext(`(()=>{const d=monthsToDataset([{id:'Jan_2026',label:'Jan/2026',company:'Impresilk',basis:'Caixa',cells:[{code:'1',value:100}]},{id:'Fev_2026',label:'Fev/2026',company:'Impresilk + Universo',basis:'Caixa gerencial',cells:[{code:'1',value:200},{code:'2',value:50}]}]);return monthRecord(d,0,'agora')})()`,c);
 assert.equal(r.company,'Impresilk');assert.equal(r.basis,'Caixa');assert.equal(r.cells.length,1);
});

// Fase 13: a base não vai mais para o localStorage (5 MB divididos com os outros sistemas); a cópia
// do aparelho fica no IndexedDB (CacheDRE) e a leitura da nuvem baixa só os meses que mudaram.
test('a base não ocupa o localStorage: sem aviso de espaço, a sessão usa o dado e a cópia antiga sai',()=>{
 const c=client();const avisos=[];c.toast=(m,t)=>avisos.push([m,t]);
 vm.runInContext("STORE_KEY='dre_v2_data:eu';QUEUE_KEY='dre_v2_queue:eu'",c);c.localStorage.setItem('dre_v2_data:eu','{"velha":true}');c.localStorage.setItem('dre_v2_queue:eu','[9]');
 c.localStorage.setItem=()=>{throw new DOMException('cheio','QuotaExceededError');};
 for(let i=0;i<3;i++)assert.equal(vm.runInContext(`salvarLocal({n:${i}})`,c),true);
 assert.deepEqual(avisos,[],'nenhum aviso de espaço');assert.equal(vm.runInContext('getCurrentData().n',c),2);
});
function cacheFalso(c,inicial=[]){const banco={meses:new Map(inicial.map(m=>[m.id,m])),base:null,gravacoes:[]};
 c.CacheDRE={disponivel:()=>true,escopo(){},async ler(){return {meses:[...banco.meses.values()],base:banco.base};},async gravar({meses=[],apagar=[],base}={}){banco.gravacoes.push({meses:meses.map(m=>m.id),apagar:[...apagar]});for(const m of meses)banco.meses.set(m.id,m);for(const id of apagar)banco.meses.delete(id);if(base!==undefined)banco.base=base;return true;},async limpar(){banco.meses.clear();banco.base=null;banco.limpo=true;}};return banco;}
const telaFalsa=(c,f=()=>{})=>d=>{f(d);c.aplicado=d;vm.runInContext('state',c).records=(d?.registros||[]).filter(r=>!r.apagado);};
const mes=(id,at,v)=>({id,label:id.replace('_','/'),atualizadoEm:at,cells:[{code:'1',value:v},{code:'2',value:0}]});
test('leitura incremental: índice leve e só os meses novos ou mudados; o que sumiu da nuvem sai do aparelho',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};let boots=0;c.boot=telaFalsa(c,()=>boots++);
 const banco=cacheFalso(c,[mes('Ago_2026','t1',100),mes('Set_2026','t1',200),mes('Jul_2026','t1',50)]);
 const pedidos=[];c.api=async(action,args={})=>{pedidos.push([action,args.ids||null]);
  if(action==='permissions')return {permissoes:{leitura:true}};if(action==='getCfg')return {ok:true,cfg:{},atualizadoEm:'c1'};
  if(action==='indice')return {ok:true,itens:[{id:'Ago_2026',atualizadoEm:'t1'},{id:'Set_2026',atualizadoEm:'t2'},{id:'Out_2026',atualizadoEm:'t1'}]};
  if(action==='buscar')return {ok:true,itens:args.ids.map(id=>mes(id,id==='Set_2026'?'t2':'t1',id==='Set_2026'?250:300))};
  return {ok:false,erro:'inesperado '+action};};
 vm.runInContext("setQueue([])",c);await vm.runInContext('abrirCopiaDoAparelho()',c);
 assert.equal(c.aplicado.registros.length,3,'abre na hora com a cópia do aparelho');
 await vm.runInContext('pullCloud()',c);
 assert.deepEqual(JSON.parse(JSON.stringify(pedidos.filter(p=>p[0]==='buscar').map(p=>p[1]))),[['Set_2026','Out_2026']],'só o que mudou e o que é novo');
 assert.ok(!pedidos.some(p=>p[0]==='list'),'sem baixar a base inteira');
 assert.deepEqual(JSON.parse(JSON.stringify(c.aplicado.registros.map(r=>[r.id,r.cells[0].value]))),[['Ago_2026',100],['Set_2026',250],['Out_2026',300]]);
 assert.equal(banco.meses.has('Jul_2026'),false,'mês que sumiu da nuvem sai do aparelho');assert.equal(banco.meses.get('Set_2026').cells[0].value,250);
 // segunda leitura sem novidade: nada baixado e a tela não é redesenhada
 const antes=boots;pedidos.length=0;await vm.runInContext('pullCloud()',c);
 assert.deepEqual(pedidos.filter(p=>p[0]==='buscar'),[]);assert.equal(boots,antes,'nada novo: sem redesenhar');
});
test('cópia do aparelho em dia: a primeira leitura não redesenha, e mês sem carimbo igual não conta como mudado',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};let boots=0;c.boot=telaFalsa(c,()=>boots++);
 const semCarimbo={id:'Jul_2026',label:'Jul/2026',cells:[{code:'1',value:50},{code:'2',value:0}]};
 const banco=cacheFalso(c,[mes('Ago_2026','t1',100),semCarimbo]);banco.base={versao:1,cfg:{},cfgVersion:'c1',lidoEm:'2026-10-12T10:00:00Z'};
 const pedidos=[];c.api=async(action,args={})=>{pedidos.push(action);
  if(action==='permissions')return {permissoes:{leitura:true}};if(action==='getCfg')return {ok:true,cfg:{},atualizadoEm:'c1'};
  if(action==='indice')return {ok:true,itens:[{id:'Ago_2026',atualizadoEm:'t1'},{id:'Jul_2026',atualizadoEm:null}]};
  if(action==='buscar')return {ok:true,itens:[JSON.parse(JSON.stringify(semCarimbo))]};return {ok:false};};
 vm.runInContext("setQueue([])",c);await vm.runInContext('abrirCopiaDoAparelho()',c);assert.equal(boots,1);
 await vm.runInContext('pullCloud()',c);
 assert.ok(pedidos.includes('buscar'),'sem carimbo, confere o conteúdo');assert.equal(boots,1,'nada mudou: a tela do aparelho fica');
});
test('servidor sem o índice (versão anterior): a lista inteira, como antes, e grava a cópia',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};c.boot=telaFalsa(c);const banco=cacheFalso(c);
 c.api=async action=>action==='permissions'?{permissoes:{leitura:true}}:action==='getCfg'?{ok:true,cfg:{}}:action==='indice'?{erro:'Ação desconhecida: indice'}:{ok:true,itens:[mes('Set_2026','t1',200)],nextOffset:null};
 vm.runInContext("setQueue([])",c);await vm.runInContext('pullCloud()',c);
 assert.equal(c.aplicado.registros[0].cells[0].value,200);assert.equal(banco.meses.size,1);
});
test('edição na fila continua por cima da cópia do aparelho, e a versão confirmada vai para o aparelho',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};c.boot=telaFalsa(c);const banco=cacheFalso(c,[mes('Set_2026','t1',200)]);
 vm.runInContext(`setQueue([]);enqueueUpsert({...${JSON.stringify(mes('Set_2026','local',999))},baseAtualizadoEm:'t1'})`,c);
 await vm.runInContext('abrirCopiaDoAparelho()',c);assert.equal(c.aplicado.registros[0].cells[0].value,999,'offline mostra a edição');
 assert.equal(banco.meses.get('Set_2026').cells[0].value,200,'o aparelho guarda a versão do servidor');
 c.api=async(action,args)=>action==='upsert'?{ok:true,registro:{...args.registro,atualizadoEm:'t9'}}:{ok:true};
 await vm.runInContext('trySync()',c);await new Promise(r=>setTimeout(r,5));
 assert.equal(banco.meses.get('Set_2026').atualizadoEm,'t9');assert.equal(banco.meses.get('Set_2026').cells[0].value,999);
});
test('sair apaga também a cópia do aparelho',async()=>{
 const c=client();const banco=cacheFalso(c,[mes('Set_2026','t1',200)]);prepararSaida(c);await vm.runInContext('logout()',c);assert.equal(banco.limpo,true);
});

// Revisão da Fase 13: a leitura redesenha quando a TELA difere do que foi montado, uma leitura por vez.
const apiBase=(extra={})=>async(action,args={})=>{if(extra[action])return extra[action](args);
 if(action==='permissions')return {permissoes:{leitura:true,edicao:true,admin:false}};if(action==='getCfg')return {ok:true,cfg:{},atualizadoEm:'c1'};return {ok:false,erro:'inesperado '+action};};
test('usar a versão da nuvem num conflito: a leitura seguinte troca a tela, mesmo sem novidade no índice',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};let boots=0;c.boot=telaFalsa(c,()=>boots++);const banco=cacheFalso(c,[mes('Set_2026','S2',200)]);
 vm.runInContext(`setQueue([]);enqueueUpsert({...${JSON.stringify(mes('Set_2026','local',999))},baseAtualizadoEm:'S1'})`,c);
 c.api=apiBase({indice:()=>({ok:true,itens:[{id:'Set_2026',atualizadoEm:'S2'}]}),upsert:()=>({conflito:true,servidor:mes('Set_2026','S2',200)})});
 await vm.runInContext('abrirCopiaDoAparelho()',c);await vm.runInContext('pullCloud()',c);assert.equal(c.aplicado.registros[0].cells[0].value,999,'conflito: a edição fica na tela');
 vm.runInContext('setQueue([])',c);await vm.runInContext('pullCloud()',c);
 assert.equal(c.aplicado.registros[0].cells[0].value,200,'a versão da nuvem volta para a tela');assert.equal(banco.meses.get('Set_2026').cells[0].value,200);
});
test('edição pendente confirmada na leitura: tela e próxima edição partem da versão do servidor',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};c.boot=telaFalsa(c);cacheFalso(c,[mes('Set_2026','S1',200)]);
 vm.runInContext(`setQueue([]);enqueueUpsert({...${JSON.stringify(mes('Set_2026','2026-10-12T09:00:00Z',300))},baseAtualizadoEm:'S1'})`,c);
 await vm.runInContext('abrirCopiaDoAparelho()',c);
 c.api=apiBase({upsert:a=>({ok:true,registro:{...a.registro,atualizadoEm:'S9'}}),indice:()=>({ok:true,itens:[{id:'Set_2026',atualizadoEm:'S9'}]})});
 await vm.runInContext('pullCloud()',c);
 assert.equal(vm.runInContext("state.records.find(r=>r.id==='Set_2026').atualizadoEm",c),'S9');assert.equal(vm.runInContext('getQueue().length',c),0);
});
test('permissões reais chegam à tela aberta pela cópia do aparelho, mesmo sem novidade',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};let boots=0;c.boot=telaFalsa(c,()=>boots++);const banco=cacheFalso(c,[mes('Set_2026','S1',200)]);banco.base={versao:1,cfg:{},cfgVersion:'c1',lidoEm:'x'};
 c.api=apiBase({permissions:()=>({permissoes:{leitura:true,edicao:true,admin:true}}),indice:()=>({ok:true,itens:[{id:'Set_2026',atualizadoEm:'S1'}]})});
 vm.runInContext('setQueue([]);state.permissoes={leitura:true,edicao:false,admin:false}',c);await vm.runInContext('abrirCopiaDoAparelho()',c);await vm.runInContext('pullCloud()',c);
 assert.equal(boots,2,'redesenha com as permissões reais');await vm.runInContext('pullCloud()',c);assert.equal(boots,2,'depois, nada novo não redesenha');
});
test('leituras simultâneas rodam uma de cada vez; erro de rede no índice não baixa a base inteira',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};c.boot=telaFalsa(c);cacheFalso(c,[mes('Set_2026','S1',200)]);
 const ordem=[];let solta;c.api=apiBase({indice:()=>{ordem.push('indice');return ordem.length===1?new Promise(r=>solta=()=>r({ok:true,itens:[{id:'Set_2026',atualizadoEm:'S1'}]})):{ok:true,itens:[{id:'Set_2026',atualizadoEm:'S1'}]};}});
 vm.runInContext('setQueue([])',c);const a=vm.runInContext('pullCloud()',c),b=vm.runInContext('pullCloud()',c);await new Promise(r=>setTimeout(r,5));
 assert.deepEqual(ordem,['indice'],'a segunda espera a primeira');solta();await a;await b;assert.deepEqual(ordem,['indice','indice']);
 const pedidos=[];c.api=async(action)=>{pedidos.push(action);if(action==='indice')throw new TypeError('Failed to fetch');return apiBase()(action);};
 let estado='';vm.runInContext('setSyncState=(e,t)=>{globalThis.__estado=e+":"+t;}',c);await vm.runInContext('pullCloud()',c);
 assert.ok(!pedidos.includes('list'),'sem a lista inteira');assert.match(c.__estado,/^off:/);
});
test('sair durante a leitura: nada é gravado no aparelho nem desenhado',async()=>{
 const c=client();let cracha='a';c.AUTH={temCracha:()=>true,cracha:()=>cracha};c.toast=()=>{};let boots=0;c.boot=telaFalsa(c,()=>boots++);const banco=cacheFalso(c);
 c.api=apiBase({indice:()=>({ok:true,itens:[{id:'Set_2026',atualizadoEm:'S1'}]}),buscar:()=>({ok:true,itens:[mes('Set_2026','S1',200)]}),getCfg:()=>{cracha=null;return {ok:true,cfg:{},atualizadoEm:'c1'};}});
 vm.runInContext('setQueue([])',c);await vm.runInContext('pullCloud()',c);assert.equal(boots,0);assert.equal(banco.gravacoes.length,0);
});
test('falha ao gravar no aparelho: a sessão para de gravar, para a hora da cópia não avançar sem os meses',async()=>{
 const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};c.boot=telaFalsa(c);const banco=cacheFalso(c);let tentativas=0;c.CacheDRE.gravar=async()=>{tentativas++;return false;};
 c.api=apiBase({indice:()=>({ok:true,itens:[{id:'Set_2026',atualizadoEm:'S1'}]}),buscar:()=>({ok:true,itens:[mes('Set_2026','S1',200)]})});
 vm.runInContext('setQueue([])',c);await vm.runInContext('pullCloud()',c);await vm.runInContext('pullCloud()',c);assert.equal(tentativas,1);assert.equal(vm.runInContext('state.cacheOk',c),false);
});

// v133 (M3): sem internet, nenhuma chamada ao servidor e nenhum texto em inglês.
test('api sem internet não chama o servidor; erro de rede vira frase em português',async()=>{
 const cfg=fs.readFileSync(new URL('../config.js',import.meta.url),'utf8');let chamadas=0;
 const ctx={navigator:{onLine:false},fetch:async()=>{chamadas++;throw new TypeError('Failed to fetch');},AbortController,setTimeout,clearTimeout};vm.createContext(ctx);vm.runInContext(cfg,ctx);
 await assert.rejects(vm.runInContext("api('indice')",ctx),/^Error: Sem internet agora\.$/);assert.equal(chamadas,0,'offline não chama fetch');
 ctx.navigator.onLine=true;await assert.rejects(vm.runInContext("apiFn('financas','importarMes')",ctx),e=>e.message==='Sem conexão com o servidor agora.');assert.equal(chamadas,1);
 ctx.fetch=async()=>({json:async()=>({ok:true})});assert.deepEqual(await vm.runInContext("api('indice')",ctx),{ok:true});
});
test('sem internet a coleta não vira cartão de falha: o chip diz que não foi consultada',()=>{
 const c=client();const bar={className:'',innerHTML:'',dataset:{},querySelector:()=>null,contains:()=>false},botao={};
 c.document.getElementById=id=>({coletaBar:bar,syncBtn:botao})[id]||null;
 const v={status:null,erro:'Sem internet agora.',pedindo:false,titulo:'Conferindo atualização automática…',descricao:'Consultando o estado da rotina.',podeSolicitar:false};
 c.navigator.onLine=false;c.__v=v;vm.runInContext('mostrarColeta(__v)',c);
 assert.equal(bar.className,'coleta-slot');assert.match(bar.innerHTML,/Sem internet · coleta não consultada/);assert.doesNotMatch(bar.innerHTML,/Failed|coleta-alerta/);
 c.navigator.onLine=true;vm.runInContext('mostrarColeta(__v)',c);assert.equal(bar.className,'coleta-bar coleta-alerta','com internet, o erro continua sendo falha');
});
// v133 (N2): o diálogo ganha uma entrada no histórico; fechar pelo ✕ a tira, e a troca de tela logo depois não volta.
test('diálogo e Voltar: uma entrada por abertura, back ao fechar, nenhum back quando a rota já trocou',async()=>{
 const c=client();let ouvinteFechar=null;const hist={state:null,pushes:0,backs:0,pushState(s){this.state=s;this.pushes++;},back(){this.backs++;this.state=null;}};
 const d={open:false,showModal(){this.open=true;},close(){this.open=false;ouvinteFechar?.();},addEventListener:(t,f)=>{if(t==='close')ouvinteFechar=f;}};
 const els={detailTitle:{},detailContent:{},detailDialog:d};c.document.getElementById=id=>els[id]||null;c.history=hist;c.location={href:'https://x/#tela=inicio'};c.queueMicrotask=queueMicrotask;
 vm.runInContext("dialog('Entradas','<p>a</p>');dialog('Entradas','<p>b</p>')",c);assert.equal(hist.pushes,1,'trocar o conteúdo não cria outra entrada');assert.equal(hist.state.dialogo,1);
 d.close();await Promise.resolve();assert.equal(hist.backs,1,'o ✕ tira a entrada do diálogo');
 vm.runInContext("dialog('Termo','<p>c</p>')",c);assert.equal(hist.pushes,2);hist.state={};d.close();await Promise.resolve();assert.equal(hist.backs,1,'"Ver em": a rota nova já substituiu a entrada, sem back');
 vm.runInContext("dialog('Termo','<p>d</p>')",c);vm.runInContext('fechandoPorVoltar=true',c);d.close();vm.runInContext('fechandoPorVoltar=false',c);await Promise.resolve();assert.equal(hist.backs,1,'fechado pelo Voltar: não volta de novo');
});
// v133 (N6): o Comparar fecha com Esc e com clique fora, como os chips da régua de status.
test('Comparar fecha com Esc e com clique fora',()=>{
 const ouvintes={};const comparar={open:true},chip={open:true};
 const c={localStorage:{getItem:()=>null,setItem(){}},navigator:{onLine:true},document:{addEventListener:(t,f)=>{(ouvintes[t]||=[]).push(f);},querySelectorAll:sel=>[...(sel.includes('#periodCompare[open]')&&comparar.open?[comparar]:[]),...(sel.includes('.status-line details[open]')&&chip.open?[chip]:[])]}};
 vm.createContext(c);vm.runInContext(source,c);
 ouvintes.keydown.forEach(f=>f({key:'Escape'}));assert.deepEqual([comparar.open,chip.open],[false,false]);
 comparar.open=true;ouvintes.click.forEach(f=>f({target:{closest:()=>null}}));assert.equal(comparar.open,false,'clique fora fecha');
 comparar.open=true;ouvintes.click.forEach(f=>f({target:{closest:sel=>sel.includes('#periodCompare')?comparar:null}}));assert.equal(comparar.open,true,'clique dentro não fecha');
});
// v135 (D37): sinal de menos tipográfico e sem "-0"; datas sem segundos.
test('money com "−" (U+2212) e sem -0; dataBR sem segundos',()=>{
 const c=client();const r=s=>vm.runInContext(s,c);
 assert.equal(r('money(-1700)').replace(/\s/g,' '),'−R$ 1.700,00');assert.equal(r('money(-0)').replace(/\s/g,' '),'R$ 0,00');assert.equal(r('money(1700)').replace(/\s/g,' '),'R$ 1.700,00');
 assert.equal(r("money('')"),'Não apurado');assert.equal(r('money(null)'),'Não apurado');assert.equal(r('money(NaN)'),'Não apurado');
 assert.match(r("dataBR('2026-09-22T12:00:00Z')"),/^\d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}$/,'sem segundos');assert.equal(r('dataBR(null)'),'Não registrada');
});
// v135 (M9): as permissões vão para a cópia do aparelho; a abertura morna já desenha com elas e o servidor continua decidindo.
test('permissões guardadas no aparelho: mesma permissão não redesenha; o servidor tira o admin e a tela redesenha',async()=>{
 const abrir=async servidor=>{
  const c=client();c.AUTH={temCracha:()=>true};c.toast=()=>{};let boots=0,ultimo=null;c.boot=telaFalsa(c,()=>boots++);c.document.getElementById=()=>null;const banco=cacheFalso(c,[mes('Set_2026','S1',200)]);
  vm.runInContext('setSyncState=(s,t)=>__ultimo([s,t])',Object.assign(c,{__ultimo:x=>{ultimo=x;}}));
  banco.base={versao:1,cfg:{},cfgVersion:'c1',lidoEm:'x',permissoes:{leitura:true,edicao:true,admin:true,extra:'ignorado'}};
  c.api=apiBase({permissions:()=>({permissoes:servidor}),indice:()=>({ok:true,itens:[{id:'Set_2026',atualizadoEm:'S1'}]})});
  vm.runInContext('setQueue([]);state.permissoes={leitura:true,edicao:false,admin:false}',c);await vm.runInContext('abrirCopiaDoAparelho()',c);
  const naAbertura=JSON.parse(vm.runInContext('JSON.stringify(state.permissoes)',c));
  await vm.runInContext('pullCloud()',c);assert.equal(ultimo[0],'ok',ultimo[1]);return {c,banco,boots,naAbertura};
 };
 const igual=await abrir({leitura:true,edicao:true,admin:true});
 assert.deepEqual(igual.naAbertura,{leitura:true,edicao:true,admin:true},'a tela abre com as permissões da última leitura (só os três campos, como booleano)');
 assert.equal(igual.boots,1,'o servidor confirma: sem redesenho');
 assert.deepEqual(JSON.parse(JSON.stringify(igual.banco.base.permissoes)),{leitura:true,edicao:true,admin:true},'a leitura grava as permissões na base do aparelho');
 const tirou=await abrir({leitura:true,edicao:false,admin:false});
 assert.equal(tirou.boots,2,'o servidor tirou o admin: redesenha');assert.equal(vm.runInContext('state.permissoes.admin',tirou.c),false);
 assert.equal(tirou.banco.base.permissoes.admin,false);
 // Configuração confirmada: a base do aparelho leva as permissões junto.
 vm.runInContext('state.permissoes={leitura:true,edicao:true,admin:true};cfgConfirmada()',tirou.c);await new Promise(r=>setTimeout(r,5));
 assert.deepEqual(JSON.parse(JSON.stringify(tirou.banco.base.permissoes)),{leitura:true,edicao:true,admin:true});
});
// v135 (I28): um carimbo de hora só: o chip de sync fica sem hora quando está tudo em dia; o rodapé diz quando a nuvem foi lida.
test('#syncState sem hora no estado ok; com cópia falhando, hora sem segundos; rodapé "Nuvem lida em"',async()=>{
 const estados=[];const c=client();c.AUTH={temCracha:()=>true};c.toast=m=>estados.push(['toast',m]);c.boot=telaFalsa(c);c.document.getElementById=()=>null;cacheFalso(c,[mes('Set_2026','S1',200)]);
 vm.runInContext('setSyncState=(s,t)=>__estados.push([s,t])',Object.assign(c,{__estados:estados}));
 c.api=apiBase({indice:()=>({ok:true,itens:[{id:'Set_2026',atualizadoEm:'S1'}]})});
 vm.runInContext('setQueue([])',c);await vm.runInContext('abrirCopiaDoAparelho()',c);await vm.runInContext('pullCloud()',c);
 const [s,t]=estados.at(-1);assert.equal(s,'ok');assert.equal(t,'Dados aplicados · nada novo');assert.doesNotMatch(t,/\d{2}:\d{2}/);
 c.CacheDRE.gravar=async()=>false;await vm.runInContext('pullCloud()',c);
 assert.match(estados.at(-1)[1],/^Dados aplicados \d{2}:\d{2} · nada novo · sem cópia neste aparelho$/,'sem cópia: hora sem segundos');
 const foot={textContent:''};c.document.getElementById=id=>id==='footMeta'?foot:null;
 vm.runInContext("state.view='inicio';state.D={accounts:[]};state.updated='2026-09-22T12:00:00Z';escreverRodape()",c);
 assert.match(foot.textContent,/ · Nuvem lida em \d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}\. /);assert.doesNotMatch(foot.textContent,/Leitura da nuvem|:\d{2}:\d{2}/);
});
// v135 (N7, N8): foco no título do diálogo ao trocar o conteúdo; "Pular para o conteúdo" foca o h1 sem mexer no hash.
test('diálogo já aberto: o foco vai ao título; pular para o conteúdo foca o título da tela',()=>{
 const ouvintes={};const c={localStorage:{getItem:()=>null,setItem(){}},navigator:{onLine:true},document:{addEventListener:(t,f)=>{(ouvintes[t]||=[]).push(f);},querySelectorAll:()=>[]}};vm.createContext(c);vm.runInContext(source,c);
 let focos=0,rolou=null;const titulo={focus(){focos++;}},d={open:true,showModal(){throw new Error('já aberto');}};
 const h1={focus(){h1.focado=true;},scrollIntoView(o){rolou=o;}};c.location={hash:'#tela=dre'};
 c.document.getElementById=id=>({detailTitle:titulo,detailContent:{},detailDialog:d,pageTitle:h1})[id]||null;
 vm.runInContext("dialog('Subconta','<p>x</p>')",c);assert.equal(titulo.tabIndex,-1);assert.equal(focos,1);
 ouvintes.click.forEach(f=>f({target:{closest:sel=>sel==='#pularConteudo'?{}:null}}));
 assert.equal(h1.focado,true);assert.equal(JSON.stringify(rolou),'{"block":"start"}');assert.equal(c.location.hash,'#tela=dre','o hash não muda');
 h1.focado=false;ouvintes.click.forEach(f=>f({target:{closest:()=>null}}));assert.equal(h1.focado,false,'outro clique não mexe no foco');
});
test('confronto usa corte salvo e consulta cada recurso por janela sem datas futuras',async()=>{
 const c=client(),calls=[];c.apiFn=async(_f,_a,b)=>{calls.push(b);return {ok:true,parcial:false,totais:{receita:b.recurso==='contas-receber'?10:0,despesa:b.recurso==='contas-pagar'?5:0},porCodigo:{},diag:{}}};
 const r=await vm.runInContext("consultarPeriodoMubi({de:'2026-11-01',ate:'2026-11-30'},'2026-11-15')",c);
 assert.equal(calls.length,6);assert.equal(r.totais.receita,30);assert.equal(r.totais.despesa,15);
 assert.ok(calls.every(b=>b.datafinal<='2026-11-15'));assert.ok(calls.every(b=>['contas-pagar','contas-receber'].includes(b.recurso)));
});
test('confronto parcial nunca publica soma incompleta',async()=>{
 const c=client();c.apiFn=async()=>({ok:true,parcial:true,aviso:'Janela incompleta'});
 await assert.rejects(vm.runInContext("consultarPeriodoMubi({de:'2026-11-01',ate:'2026-11-30'},'2026-11-15')",c),/incompleta/);
});

test('configuração e índice leem em paralelo depois da autorização, sem aplicar uma metade sozinha',async()=>{
 const c=client(); c.AUTH={temCracha:()=>true}; c.toast=()=>{}; c.boot=telaFalsa(c);
 const banco=cacheFalso(c), ordem=[];
 let liberaIndice;
 c.api=apiBase({
  permissions:()=>{ordem.push('permissoes');return {permissoes:{leitura:true}};},
  indice:()=>{ordem.push('indice');return new Promise(r=>liberaIndice=r);},
  getCfg:()=>{ordem.push('cfg');return {ok:true,cfg:{exemplo:1},atualizadoEm:'v1'};}
 });
 const leitura=vm.runInContext('pullCloud()',c);
 await new Promise(r=>setImmediate(r));
 assert.deepEqual(ordem,['permissoes','indice','cfg']);
 assert.equal(banco.gravacoes.length,0);
 liberaIndice({ok:true,itens:[]});
 await leitura;
 assert.equal(banco.base.cfg.exemplo,1);
});
