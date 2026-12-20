import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {registros,configuracao} from './visual/fixture.mjs';

function setup(){
  const c={window:{}};
  vm.createContext(c);
  for(const arquivo of ['financeiro.js','dre-modelo.js','analise-modelo.js','gerencia-controle.js']){
    vm.runInContext(fs.readFileSync(new URL('../'+arquivo,import.meta.url),'utf8'),c);
  }
  return {G:c.window.GControle,M:c.DREAnalise,c};
}
const esc=x=>String(x??'').replace(/</g,'&lt;');
function context(M,records,cfg={},ls=['Jan/2026'],params={}){
  const periodo=ls.at(-1);
  return {f:M.fotografia(records,cfg,periodo,'caixa',ls),cfg,records,periodo,params,hoje:'2026-12-20',esc,
    money:v=>'R$ '+v.toFixed(2),btn:label=>esc(label),select:()=>'',input:()=>'',table:(h,rows)=>h.join(' ')+rows.map(r=>r.join(' ')).join('|')};
}
function reg(label='Jan/2026',controle=100){
  return {label,company:'Impresilk + Universo',origem:'erp',qualidade:{ate:'2026-01-31',regra:'caixa-v2'},
    previaERP:{totais:{receita:controle,despesa:50}},trilhaClassificacao:{versao:'v1'},
    cells:[['1',100],['1.1',100],['2',50],['2.99',10],['2.99.1',5],['2.12',40]].map(([code,value])=>({code,name:code,value})),eventos:[]};
}
test('Quatro áreas consultam registros anuais ou um mês sem dados, com cinco detalhes e linhas exportáveis',()=>{
  const {G,M}=setup(), base=registros(),cfg=configuracao(base);
  for(const ctx of [context(M,base,cfg,['Jan/2026','Fev/2026']),context(M,[])]){
    const antes=JSON.stringify([ctx.records,ctx.cfg]);
    for(const id of ['config','detalhe','auditoria','orcamento']){
      const out=G.pagina(id,ctx);
      assert.equal(out.cards.length,5,id);
      for(const card of out.cards){assert.ok(card.title);assert.ok(card.value);assert.ok(card.detail().length>10);}
      assert.ok(out.rows.length);assert.ok(out.html.length);
    }
    assert.equal(antes,JSON.stringify([ctx.records,ctx.cfg]));
  }
});
test('Conferência mostra um centavo e soma diferenças mensais sem compensar sinais opostos',()=>{
  const {G,M}=setup(), a=reg('Jan/2026',99.99), b=reg('Fev/2026',100.01);
  assert.equal(G.conciliar(a).diferenca,1);assert.equal(G.conciliar(b).diferenca,-1);
  assert.equal(G.conciliar(a).semSaida,500);
  const p=G.pagina('auditoria',context(M,[a,b],{},[a.label,b.label]));
  assert.equal(p.cards[0].value,'R$ 0.02');assert.equal(p.cards[1].value,'R$ 10.00');
  assert.equal(p.cards[4].value,'2');
});
test('Cobertura exige controle da origem, chave da baixa por empresa e regra de classificação',()=>{
  const {G,M}=setup(),r=reg();
  const e={natureza:'entrada',tituloId:'1',pagamentoId:'20',empresa:'Universo',contaGerencial:'1.1',regraClassificacao:'v1',valor:50};
  r.eventos=[e,{...e,empresa:'Impresilk'},{...e,natureza:'saida',contaGerencial:'2.12'}];
  assert.equal(G.trilha(r).n,3);
  assert.equal(G.trilha(r).conferida,true);
  assert.equal(G.pagina('auditoria',context(M,[r])).cards[2].value,'100,0%');
  delete r.previaERP.totais;
  assert.equal(G.pagina('auditoria',context(M,[r])).cards[2].value,'A conferir');
  r.eventos[1].empresa='Universo';
  assert.equal(G.trilha(r).duplicados,1);assert.equal(G.trilha(r).n,1);
  delete r.eventos[2].regraClassificacao;assert.equal(G.trilha(r).n,0);
});
test('Orçado distingue efeito gerencial, zero, referência ausente, revisão e parcial',()=>{
  const {G,M}=setup();
  const a=G.compararMeta(1000000,800000,'saidas');assert.equal(a.desvio,200000);assert.equal(a.relativo,25);assert.equal(a.efeito,'Desfavorável');
  assert.equal(G.compararMeta(1000000,0,'saidas').relativo,null);
  assert.equal(G.compararMeta(1000000,null,'saidas').desvio,null);
  assert.equal(G.compararMeta(1000000,800000,'saidas',true).desvio,null);
  const chave='orcamento:Jan_2026',cfg={gestao:{[chave]:{entradas:105},historico:[{chave,anterior:{entradas:99},novo:{entradas:105}}]}};
  const ctx=context(M,[reg()],cfg);
  assert.equal(G.pagina('orcamento',ctx).cards[2].value,'R$ -5.00');
  ctx.params.revisao='original';
  assert.equal(G.pagina('orcamento',ctx).cards[2].value,'+R$ 1.00');
});
test('Catálogo distingue 2.1 de 2.12, renomeadas e parcelas próprias sem duplicação',()=>{
  const {G}=setup(), r=reg();
  r.cells.push({code:'2.1',name:'Pessoal',value:1000},{code:'2.1.1',name:'Salários',value:700},{code:'2.1.2',name:'Encargos',value:250});
  const p=G.catalogo([r]);assert.equal(p.find(x=>x.code==='2.1').exposicao,5000);
  assert.equal(p.find(x=>x.code==='2.12').destinos[0],'variaveis');
  assert.equal(p.find(x=>x.code==='2.12').traducao,'Mubisys 2.9');
  const b=reg('Fev/2026');b.cells.find(c=>c.code==='2.12').name='Nome alterado';
  const c=G.catalogo([r,b]).find(x=>x.code==='2.12');
  assert.equal(c.vinculada,false);assert.equal(c.flags.has('Nome alterado'),true);
});
test('Uma competência ausente não herda o fecho do caixa. Reabrir prevalece sobre rótulo anterior',()=>{
  const {G,M}=setup(),r=reg(),cfg={gestao:{'fechamento:Jan_2026':{estado:'fechado'}}};
  const ctx=context(M,[r],cfg);assert.equal(G.calendario(ctx)[0].formal,'Fechado');
  assert.equal(G.calendario(ctx)[0].competencia,'Sem registro');
  r.qualidade.estado='fechado';cfg.gestao['fechamento:Jan_2026'].estado='reaberto';
  assert.equal(G.calendario(ctx)[0].formal,'Reaberto');
  assert.equal(G.pagina('config',ctx).cards[4].value,'0 de 1');
});
test('Nomes recebidos da origem entram escapados e erros internos não são exibidos',()=>{
  const {G,M,c}=setup(),r=reg();
  r.cells[1].name='<em>Entrada</em>';
  c.state={gColeta:{erro:'resposta privada'}};
  const ctx=context(M,[r]);assert.doesNotMatch(G.pagina('detalhe',ctx).html,/<em>Entrada/);
  assert.doesNotMatch(G.pagina('config',ctx).html,/resposta privada/);
});
test('Conferência integra auditoria, parâmetros e ações locais sem escrever no estado do ERP',()=>{
  const c={structuredClone,document:{addEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},navigator:{onLine:true},location:{hash:''},URLSearchParams,setTimeout,Promise};
  c.window=c;c.addEventListener=c.document.addEventListener;
  vm.createContext(c);
  const carregar=f=>vm.runInContext(fs.readFileSync(new URL('../'+f,import.meta.url),'utf8'),c,{filename:f});
  for(const f of ['financeiro.js','graficos.js','dre-modelo.js','demonstrativos.js','glossario.js','cfo-modelo.js','cfo.js','app.js','gestao.js','pdf-cfo.js','parametros.js','dfc.js','plano-contas.js','auditoria.js','fechamento.js','analise-modelo.js','gerencia-controle.js'])carregar(f);
  const arq=registros(),config=configuracao(arq);
  c.arq=arq;c.config=config;
  vm.runInContext("state.records=arq; state.cfg=config; state.periodo='Set/2026';state.view='auditoria';dfcHoje=()=>'2026-09-22'",c);
  const ctx=context(c.DREAnalise,arq,config,['Set/2026']);
  const botoes=[],links=[],aberturas=[];
  ctx.go=(id,p)=>links.push([id,p]);
  ctx.btn=(name,fn)=>{botoes.push({name,fn});return name;};
  ctx.drawer=(titulo,body)=>aberturas.push({titulo,body});
  const porMes=c.GControle.pagina('auditoria',ctx);
  assert.equal(porMes.cards.length,5);
  botoes.find(b=>b.name==='Abrir').fn();
  assert.equal(aberturas.length,1);assert.match(aberturas[0].body,/Verificação/);
  botoes.find(b=>b.name==='Ver baixas do período').fn();assert.equal(links[0][0],'lancamentos');
  ctx.params={periodos:'todos'};
  const historico=c.GControle.pagina('auditoria',ctx);
  assert.ok(historico.rows.length>porMes.rows.length);
  const configPage=c.GControle.pagina('config',ctx);configPage.cards[4].action();
  assert.equal(links.at(-1)[0],'conferencia');
});
test('Compensações em lados diferentes da ponte são destacadas sem criar uma diferença líquida artificial',()=>{
  const {G,M}=setup(),r=reg();
  r.previaERP.totais={receita:101,despesa:51};
  const audit=G.pagina('auditoria',context(M,[r]));
  assert.equal(audit.cards[0].value,'R$ 0.00');assert.equal(audit.cards[4].value,'1');
  assert.match(audit.html,/os totais de entradas e saídas diferem/);
});
test('Fotografia acompanha fechamento e reabertura de caixa sem sobrescrever o período de competência',()=>{
  const {M}=setup(), base=registros(),cfg=configuracao(base);
  cfg.gestao={'fechamento:Jul_2026':{estado:'fechado'},'fechamento:Ago_2026':{estado:'fechado'}};
  const ago=base.find(r=>r.label==='Ago/2026');
  const foto=()=>M.fotografia(base,cfg,'Ago/2026');
  const ano=()=>M.fotografia(base,cfg,'Ago/2026','caixa',['Jul/2026','Ago/2026']);
  assert.equal(foto().fechado,true);assert.equal(foto().qualidade.estado,'fechado');
  assert.equal(ano().fechado,true);assert.equal(ano().coberturaValidada,true);
  assert.equal(M.fotografia(base,cfg,'Ago/2026','competencia').fechado,false);
  ago.qualidade.estado='fechado';
  cfg.gestao['fechamento:Ago_2026'].estado='reaberto';
  assert.equal(foto().fechado,false);assert.equal(foto().qualidade.estado,'reaberto');
  assert.equal(ano().reaberto,true);assert.equal(ano().fechado,false);assert.equal(ano().coberturaValidada,false);
  assert.equal(ago.qualidade.estado,'fechado');
  cfg.gestao['fechamento:Ago_2026'].estado='fechado';
  ago.qualidade.apiContratoValidado=false;
  assert.equal(foto().fechado,true);assert.equal(foto().coberturaValidada,false);
  ago.qualidade.ate='2026-08-08';
  assert.equal(foto().parcial,true);assert.equal(foto().fechado,false);
  ago.qualidade.ate='2026-08-31';ago.qualidade.apiContratoValidado=true;
  ago.cells=ago.cells.filter(x=>x.code!=='2');
  assert.equal(foto().fechado,false);assert.equal(foto().coberturaValidada,false);
});
test('Competência abre a ponte entre bruto e líquido com sinais, regime e depreciação sem novo desconto',()=>{
  const {M}=setup();
  const valores={produtos:1000,servicos:500,outrasVendas:0,devolucoes:10,descontos:20,tributosVendas:70,
    custos:400,cmv:100,despesasVendas:100,administrativas:200,outrasDespesas:50,outrasReceitas:10,
    equivalencia:-5,receitasFinanceiras:10,despesasFinanceiras:30,descontinuadas:-5,da:40};
  const comp={valores,company:'Impresilk + Universo',estado:'preenchido'};
  const cfg={demonstrativosCompetencia:{meses:{Jan_2026:comp}}};
  const apurar=()=>M.fotografia([reg()],cfg,'Jan/2026','competencia');
  const f=apurar(),v=f.valores;
  assert.equal(f.regime,'simples');assert.equal(v.bruto,1000);assert.equal(v.outrasReceitas,10);assert.equal(v.equivalencia,-5);
  assert.equal(v.operacional,655);assert.equal(v.receitasFinanceiras,10);assert.equal(v.despesasFinanceiras,30);
  assert.equal(v.financeiro,-20);assert.equal(v.antesTributos,635);
  assert.equal(v.tributosLucro,0);assert.equal(v.tributosDiferidos,0);
  assert.equal(v.continuadas,635);assert.equal(v.descontinuadas,-5);assert.equal(v.liquido,630);
  assert.equal(v.resultado,v.liquido);assert.equal(v.da,40);assert.equal(v.ebitda,695);
  assert.equal(v.variacao,null);assert.equal(v.margemContribuicao,null);
  cfg.demonstrativosCompetencia.regime='lucro';
  assert.equal(apurar().valores.tributosLucro,null);assert.equal(apurar().valores.resultado,null);
  comp.regime='Simples Nacional';
  assert.equal(apurar().valores.resultado,630);
  const fev={...comp,regime:'lucro',valores:{...valores,tributosLucro:80,tributosDiferidos:-10}};
  cfg.demonstrativosCompetencia.meses.Fev_2026=fev;
  const ano=()=>M.fotografia([],cfg,'Fev/2026','competencia',['Jan/2026','Fev/2026']);
  assert.equal(ano().regime,null);assert.equal(ano().itens[1].regime,'lucro');
  assert.equal(ano().valores.tributosDiferidos,-10);assert.equal(ano().valores.resultado,1190);
  delete fev.valores.da;
  assert.equal(ano().valores.da,null);assert.equal(ano().valores.ebitda,null);assert.equal(ano().valores.resultado,1190);
  fev.valores={};fev.regime='simples';
  assert.equal(ano().cobertura,1);assert.equal(ano().valores.tributosLucro,null);assert.equal(ano().valores.financeiro,null);
  const vazio=M.fotografia([reg()],{},'Jan/2026','competencia');
  assert.equal(vazio.regime,null);assert.equal(vazio.valores.tributosDiferidos,null);assert.equal(vazio.valores.receitasFinanceiras,null);
});
