import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {consultarGiro} from '../supabase/functions/dre-sync/giro.mjs';

const data='2026-09-07',agora=new Date(data+'T15:00:00Z');
const titulo=(id,valor,vencimento,tipo='pagar')=>({id,valor,vencimento,tipo,cliente:'Cliente '+id,fornecedor:'Credor '+id,categoria:'1.01 Produção'});
async function carteira({receber=[],pagar=[]}={}) {
  const agoraISO=agora.toISOString();
  const cargas={pagar:{valor:pagar,atualizado_em:agoraISO},recebiveis:{valor:receber,atualizado_em:agoraISO},
    bancos:{valor:[{conta:'00012345',saldo:10000,banco:'Banco'}],atualizado_em:agoraISO}};
  const sb={from(n){let key;return {select(){return this;},eq(k,v){if(k==='chave')key=v;return this;},
    order:async()=>({data:[]}),maybeSingle:async()=>({data:n==='painel_config_global'?{corte:'2025-01-01'}:cargas[key]})};}};
  return consultarGiro(sb,{detalhar:true},agora);
}
function setup(giro,registros=[],cfg={}) {
  const c={addEventListener(){},structuredClone,document:{addEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},navigator:{onLine:true},location:{hash:''},URLSearchParams};
  c.window=c;
  vm.createContext(c);
  for(const f of ['financeiro.js','graficos.js','dre-modelo.js','demonstrativos.js','glossario.js','cfo-modelo.js','cfo.js','app.js','gestao.js','pdf-cfo.js','parametros.js','dfc.js','gerencia-operacao.js','gerencia-tesouraria.js'])vm.runInContext(readFileSync(new URL('../'+f,import.meta.url),'utf8'),c,{filename:f});
  c.registros=registros;c.configTeste=cfg;
  vm.runInContext("state.records=registros;state.periodo='Set/2026';state.cfg=configTeste",c);
  const cliques={};
  const controle=(n,fn)=>{cliques[n]=fn;return n;};
  const ctx={params:{},session:{},cfg,records:registros,ano:false,periodo:'Set/2026',f:{labels:['Set/2026']},hoje:data,
    load:()=>({data:giro}),btn:controle,input:(n,v,fn)=>controle(n,fn),select:(n,a,v,fn)=>controle(n,fn),
    refresh:()=>{},esc:v=>String(v??'').replaceAll('<','&lt;'),money:n=>Number(n).toFixed(2),go:(id,params)=>{ctx.params=params;},table:(h,r)=>JSON.stringify([h,...r])};
  const t=c.GTesouraria, pos=c.GOperacao.posicao(ctx);
  return {t,pos,ctx,cliques,pagina:id=>t.pagina(id,ctx)};
}
test('mínimo intrassemanal e primeira insuficiência, sem atribuir o dia à carteira só semanal',async()=>{
  const giro=await carteira({pagar:[titulo(1,7000,'2026-09-08')],receber:[titulo(2,8000,'2026-09-10')]});
  const {t,pos,ctx}=setup(giro,[],{gestao:{plano:{reserva:5000}}});
  const semanas=t.agenda(pos,data);
  const p=t.projetar(semanas,1000000,500000,100);
  assert.equal(p.minimo,300000);assert.equal(p.quando,'08/09/2026');assert.equal(p.primeiro,p.quando);
  assert.equal(p.necessidade,200000);assert.equal(p.final,1100000);assert.equal(p.cobertas,8);
  assert.equal(p.semanas[8].parcialAte,'2026-11-06');assert.equal(p.semanas[9].saidas,null);assert.equal(p.semanas[9].final,null);
  assert.equal(t.alerta(ctx).minimo,3000);
  pos.pagar.detalhada=false;
  const s=t.projetar(t.agenda(pos,data),1000000,500000,100);
  assert.equal(s.minimo,1000000);assert.equal(s.primeiro,null);assert.equal(s.final,1100000);
});
test('semana final parcialmente coberta inclui o último pagamento e não antecipa entradas fora do corte',async()=>{
  const giro=await carteira({pagar:[titulo(1,12000,'2026-11-06')],receber:[titulo(2,30000,'2026-11-07')]});
  const {t,pos}=setup(giro);
  const p=t.projetar(t.agenda(pos,data),1000000,null,100);
  assert.equal(p.minimo,-200000);assert.equal(p.quando,'06/11/2026');assert.equal(p.semana,9);
  assert.equal(p.entradas,0);assert.equal(p.saidas,1200000);assert.equal(p.final,-200000);
  assert.equal(p.necessidade,null);
  pos.pagar.detalhada=false;
  const agrupado=t.projetar(t.agenda(pos,data),1000000,null,100);
  assert.equal(agrupado.minimo,1000000);assert.equal(agrupado.semanas[8].saidas,null);
});
test('cenários excluem recebíveis vencidos, transportam as dívidas antigas uma vez, preservam provisões sem título',async()=>{
  const giro=await carteira({pagar:[titulo(1,28000,'2026-09-09'),titulo(2,5000,'2023-12-31'),titulo(3,2000,data,'provisao'),
    titulo(4,22000,'2026-09-17'),titulo(4,22000,'2026-09-17'),{...titulo(5,22000,'2026-09-17','provisao'),tituloGeradoId:4}],
    receber:[titulo(6,20000,data),titulo(7,10000,'2026-09-02')]});
  const {t,pos}=setup(giro);
  for(const [fator,min,necessidade] of [[100,3000,2000],[80,-1000,6000],[60,-5000,10000]]){
    const p=t.projetar(t.agenda(pos,data),4000000,500000,fator);
    assert.equal(p.minimo,min*100);assert.equal(p.necessidade,necessidade*100);assert.equal(p.saidas,5700000);assert.equal(p.entradas,20000*fator);
    assert.equal(p.semana,2);
  }
});
test('movimentos de um dia são considerados juntos, inclusive quando o saldo começa abaixo da reserva',async()=>{
  const giro=await carteira({pagar:[titulo(1,10000,'2026-09-10')],receber:[titulo(2,20000,'2026-09-10')]});
  const {t,pos}=setup(giro);
  const a=t.projetar(t.agenda(pos,data),0,100,100);
  assert.equal(a.minimo,0);assert.equal(a.primeiro,'Abertura · 07/09/2026');assert.equal(a.necessidade,100);
  const b=t.projetar(t.agenda(pos,data),null,null,100);
  assert.equal(b.minimo,null);assert.equal(b.necessidade,null);assert.equal(b.entradas,2000000);
});
test('diferenças opostas não se anulam e saldo igual com lançamentos pendentes exige revisão',()=>{
  const {t}=setup();
  const x={movimento:200,abertura:1000,independente:true,em:'2026-09-07',responsavel:'Tesouraria',itensPendentes:0};
  const res=t.conferirContas([{...x,observado:1100},{...x,observado:1300},{...x,observado:1200,itensPendentes:1}]);
  assert.equal(res.diferenca,20000);
  assert.equal(res.itens[0].diferenca,-10000);assert.equal(res.itens[1].diferenca,10000);assert.equal(res.pendentes,3);
  assert.equal(t.conferirContas([{...x,observado:1200,independente:false}]).diferenca,null);
});
test('13 semanas, parcela adiada e compromissos locais sem modificar a carteira ou o plano gravado',async()=>{
  const giro=await carteira({pagar:[titulo(1,7000,'2026-09-08')],receber:[titulo(2,8000,data)]});
  const cfg={gestao:{plano:{inicio:data,reserva:5000,movimentos:[
    {origem:'carteira',descricao:'Carteira anterior',data,tipo:'saida',valor:12000},
    {descricao:'Manual',data,tipo:'saida',valor:500}]}}};
  const anterior=JSON.stringify({giro,cfg});
  const {t,ctx,pagina,cliques}=setup(giro,[],cfg);
  const render=()=>pagina('planejamento');
  assert.equal(render().cards[2].value,'7500.00');assert.equal(render().cards[3].value,'10000.00');
  cliques['Simular atraso de cliente']('0');cliques['Adiar 7 dias']();
  assert.equal(render().cards[3].value,'2500.00');
  cliques['Descrição']('<script>');cliques['Valor (R$)']('1.234,56');cliques['Simular compromisso']();
  assert.equal(render().cards[3].value,'1265.44');assert.ok(!render().html.includes('<script>'));
  assert.equal(t.dashboard(ctx)[1].value,'1265.44');
  assert.equal(t.dashboard({...ctx,session:{}})[1].value,'10000.00');
  cliques['Restaurar premissas']();assert.equal(render().cards[3].value,'10000.00');assert.equal(JSON.stringify({giro,cfg}),anterior);
});
test('ao chegar da ficha a postergação cai no título correto e só entra uma vez',async()=>{
  const giro=await carteira({pagar:[titulo(1,9000,'2026-09-08')],receber:[titulo(2,9000,data)]});
  const {ctx,pagina,cliques}=setup(giro);
  ctx.params={atrasoId:'2'};
  const render=()=>pagina('planejamento');
  assert.equal(render().cards[3].value,'1000.00');
  assert.match(render().html,/14\/09\/2026 só nesta simulação/);
  cliques['Desfazer atraso']();
  assert.equal(render().cards[3].value,'10000.00');
  assert.equal(render().cards[3].value,'10000.00');
});
test('saldo de conta do ERP não é extrato e só uma posição do dia sugere a abertura da simulação',async()=>{
  const giro=await carteira({pagar:[titulo(1,9000,'2026-09-08')],receber:[titulo(2,9000,data)]});
  giro.bancos.em='2026-09-06T15:01:00Z';
  const {ctx,t,pagina}=setup(giro);
  assert.equal(t.dashboard(ctx)[0].title,'Saldo informado');
  assert.equal(pagina('diario').cards[3].value,'Aguardando extrato');
  assert.equal(pagina('planejamento').cards[0].value,'Informe o saldo');
  assert.equal(t.alerta(ctx),null);
});
test('quadros e grades da DFC seguem as mesmas baixas, período e cobertura do fechamento diário',()=>{
  const r={label:'Set/2026',origem:'erp',qualidade:{ate:data,coletadoEm:agora.toISOString()},
    cells:[['1',230],['1.1',230],['2',100],['2.1',100]].map(([code,value])=>({code,value,name:'Teste'})),
    eventos:[{natureza:'saida',data:'2026-09-06',valor:100},{natureza:'entrada',data,valor:230}]};
  const {ctx,t,pagina,cliques}=setup(null,[r],{parametros:{operacao:{'2026-09':{saldoInicial:1000}}}});
  const mes=pagina('caixa');
  assert.equal(mes.cards.length,5);assert.equal(mes.cards[3].value,'1130.00');assert.equal(mes.cards[4].value,'900.00');
  cliques['Frequência']('dia');assert.equal(pagina('caixa').rows[7][6],1130);
  const diario=pagina('diario');
  assert.equal(diario.cards[1].value,'230.00');assert.equal(diario.cards[3].value,'Aguardando extrato');
  r.eventos[0].valor=120;
  assert.equal(t.historico(ctx,'dia').comDias,false);assert.equal(pagina('diario').cards[1].value,'Faltam baixas');
});
test('ausência de dados não vira zero',()=>{
  const {pagina,t,ctx}=setup();
  for (const id of ['caixa','planejamento','diario']) {
    const p=pagina(id);
    assert.equal(p.cards.length,5);assert.ok(p.cards.every(x=>x.value!=='0.00'));
    assert.ok(!p.html.includes('NaN'));
  }
  assert.equal(t.alerta(ctx),null);
});
