import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {registros,configuracao} from './visual/fixture.mjs';
function ambiente(){const c={};vm.createContext(c);for(const f of ['financeiro.js','dre-modelo.js','analise-modelo.js'])vm.runInContext(fs.readFileSync(new URL('../'+f,import.meta.url),'utf8'),c);return c.DREAnalise;}
test('composição de todas as rubricas reconcilia com a DRE e inclui resíduos sem duplicar os pais',()=>{const M=ambiente(),regs=registros(),f=M.fotografia(regs,{},'Set/2026');for(const key of ['vendas','deducoes','receitaLiquida','variaveis','margemContribuicao','fixas','ebitda','resultado','variacao'])assert.equal(Math.round(M.composicao(f,key).reduce((t,r)=>t+r.valor,0)*100),Math.round(f.valores[key]*100),key);assert.ok(f.parcial);assert.ok(f.valores.resultado!==null);});
test('mês ausente não vira zero; competência incompleta não reutiliza valores de caixa',()=>{const M=ambiente(),regs=registros();assert.equal(M.fotografia(regs,{},'Dez/2028').valores.deducoes,null);const f=M.fotografia(regs,{},'Set/2026','competencia');assert.equal(f.valores.resultado,null);assert.equal(f.cells.length,0);assert.equal(M.composicao(f,'resultado').length,0);});
test('competência usa os mesmos totais revisados do modelo vigente e não inventa margem de contribuição',()=>{const M=ambiente(),regs=registros(),cfg=configuracao(regs),f=M.fotografia(regs,cfg,'Ago/2026','competencia');assert.ok(f.valores.resultado!=null);assert.equal(f.valores.margemContribuicao,null);assert.equal(f.valores.variacao,null);});
test('soma anual exige todos os meses e escopo uniforme',()=>{const M=ambiente(),regs=registros(),a=M.fotografia(regs,{},'Fev/2026','caixa',['Jan/2026','Fev/2026']);const j=M.fotografia(regs,{},'Jan/2026');const f=M.fotografia(regs,{},'Fev/2026');assert.equal(Math.round(a.valores.resultado*100),Math.round(j.valores.resultado*100)+Math.round(f.valores.resultado*100));const outro=structuredClone(regs);outro.find(r=>r.label==='Fev/2026').company='Outra empresa';assert.equal(M.fotografia(outro,{},'Fev/2026','caixa',['Jan/2026','Fev/2026']).valores.resultado,null);});
test('comparação identifica mês parcial, impede escopos diferentes e não divide pela base zero',()=>{const M=ambiente(),regs=registros(),a=M.fotografia(regs,{},'Set/2026'),b=M.fotografia(regs,{},'Ago/2026');assert.ok(M.comparar(a,b,'resultado').parcial);b.valores.resultado=0;assert.equal(M.comparar(a,b,'resultado').pct,null);assert.ok(M.comparar(a,b,'resultado').baseZero);b.itens[0].fonte={company:'Outra',basis:'caixa'};assert.equal(M.comparar(a,b,'resultado').disponivel,false);});
test('histórico cruza a virada do ano e mantém meses sem carga como ausentes',()=>{const M=ambiente(),h=M.historico(registros(),'2.1','Fev/2026',12);assert.equal(h[0].label,'Mar/2025');assert.equal(h.at(-1).label,'Fev/2026');assert.equal(M.historico([],'2','Jan/2026',1)[0].valor,null);});
test('sem cobertura de retrabalho não se afirma custo zero',()=>{const M=ambiente(),r=M.retrabalhos(registros(),['Set/2026']);assert.equal(r.completa,false);assert.equal(r.registrado,null);});
test('retrabalho separa estimado, registrado e já incluído; deduplica só IDs da mesma empresa',()=>{const M=ambiente(),regs=registros(),r=regs.find(r=>r.label==='Set/2026');r.retrabalhoCobertura={completa:true};const a={id:'R1',empresa:'Impresilk',data:'2026-09-10',osNumero:'999',custoRegistrado:100,custoEstimado:150,incluidoDRE:true,contas:['2.12']};r.retrabalhos=[a,{...a},{...a,id:'R2',custoRegistrado:null,custoEstimado:30},{...a,empresa:'Universo',custoRegistrado:50}];const x=M.retrabalhos(regs,['Set/2026']);assert.equal(x.itens.length,3);assert.equal(x.registrado,150);assert.equal(x.estimado,30);assert.equal(x.incluido,150);assert.ok(x.completa);});
test('data inválida ou fora do período não contamina o custo de retrabalho',()=>{const M=ambiente(),regs=registros(),r=regs.find(r=>r.label==='Set/2026');r.retrabalhos=[{id:'x',data:'2026-09-31',custoRegistrado:100},{id:'y',data:'2026-08-10',custoRegistrado:100}];const x=M.retrabalhos(regs,['Set/2026']);assert.equal(x.itens.length,0);assert.equal(x.completa,false);assert.equal(x.registrado,null);});
test('eventos de saída só viram retrabalho com marcação explícita e ID próprio',()=>{const M=ambiente(),regs=registros(),r=regs.find(r=>r.label==='Set/2026');const e=r.eventos.find(e=>e.natureza==='saida');e.retrabalho=true;e.retrabalhoId='R1';const x=M.retrabalhos(regs,['Set/2026']);assert.equal(x.itens.length,1);assert.equal(x.registrado,e.valor);assert.equal(M.movimentos(M.fotografia(regs,{},'Set/2026'),e.contaGerencial).length>=1,true);});
test('CSV preserva acentos, delimitadores e neutraliza fórmulas externas',()=>{const M=ambiente(),s=M.csv([['Conta; teste',' =HYPERLINK(1)','A"B','R$ 1,00']]);assert.ok(s.startsWith('\ufeff'));assert.match(s,/' =HYPERLINK/);assert.match(s,/A""B/);});
test('custos já incluídos não são descontados novamente do resultado',()=>{const M=ambiente(),regs=registros(),antes=M.fotografia(regs,{},'Set/2026').valores.resultado,r=regs.find(r=>r.label==='Set/2026');r.retrabalhos=[{id:'RT-FICTICIO',data:'2026-09-10',custoRegistrado:100,incluidoDRE:true}];M.retrabalhos(regs,['Set/2026']);assert.equal(M.fotografia(regs,{},'Set/2026').valores.resultado,antes);});
test('pagamentos distintos do mesmo retrabalho são somados uma vez',()=>{const M=ambiente(),regs=registros(),r=regs.find(r=>r.label==='Set/2026'),base=r.eventos.find(e=>e.natureza==='saida');r.eventos=[{...base,retrabalho:true,retrabalhoId:'R',pagamentoId:'P1',valor:100},{...base,retrabalho:true,retrabalhoId:'R',pagamentoId:'P2',valor:50},{...base,retrabalho:true,retrabalhoId:'R',pagamentoId:'P1',valor:100}];const x=M.retrabalhos(regs,['Set/2026']);assert.equal(x.itens.length,1);assert.equal(x.registrado,150);});
test('cobertura marcada com registro inválido não publica custo zero',()=>{const M=ambiente(),regs=registros(),r=regs.find(r=>r.label==='Set/2026');r.retrabalhoCobertura={completa:true};r.retrabalhos=[{id:'R',data:'2026-09-31',custoRegistrado:50}];const x=M.retrabalhos(regs,['Set/2026']);assert.equal(x.completa,false);assert.equal(x.registrado,null);});
test('sem comprovação de cobertura, totais existentes continuam visíveis mas não validam o mês',()=>{const M=ambiente(),regs=registros(),r=regs.find(r=>r.label==='Ago/2026');delete r.qualidade.ate;r.qualidade.estado='cobertura-nao-validada';const f=M.fotografia(regs,{},'Ago/2026');assert.equal(f.coberturaValidada,false);assert.ok(f.valores.resultado!=null);});
test('CSV de valores numéricos conserva centavos e negativos como números, sem liberar fórmula textual',()=>{const M=ambiente();assert.match(M.csv([[1234.56,-50.25,'-1+EXEC()']]),/"1234,56";"-50,25";"'-1\+EXEC\(\)"/);});
test('a ponte soma os outros movimentos e exige valores completos em caixa',()=>{
  const M=ambiente(),r=registros(),f=M.fotografia(r,{},'Set/2026');
  const p=M.ponteCaixa(f);
  assert.ok(p.confere);
  assert.equal(M.soma([p.resultado,p.ajuste]),p.movimento);
  assert.equal(p.movimento,f.valores.variacao);
  assert.equal(M.soma(p.parcelas.map(x=>x.valor)),p.ajuste);
  assert.equal(M.ponteCaixa(M.fotografia(r,{},'Set/2026','competencia')),null);
  f.valores.variacao+=10;
  assert.equal(M.ponteCaixa(f).confere,false);
  r.find(x=>x.label==='Set/2026').cells=r.find(x=>x.label==='Set/2026').cells.filter(c=>c.code!=='2');
  assert.equal(M.ponteCaixa(M.fotografia(r,{},'Set/2026')),null);
});
test('parcial explícito não gera delta, base negativa ou zero não gera percentual',()=>{
  const M=ambiente(),r=registros(),mes=r.find(x=>x.label==='Ago/2026');
  mes.origem='planilha';mes.qualidade={...mes.qualidade,ate:'2026-08-09',estado:'fechado'};
  const f=M.fotografia(r,{},'Ago/2026'),p=M.fotografia(r,{},'Jul/2026');
  assert.equal(f.parcial,true);
  assert.equal(f.fechado,false);
  assert.equal(M.comparar(f,p,'vendas').delta,null);
  assert.equal(M.comparar(f,p,'vendas').pct,null);
  f.parcial=p.parcial=false;
  f.valores.resultado=35;
  for(const b of [-100,0,100]){
    p.valores.resultado=b;
    const c=M.comparar(f,p,'resultado');
    assert.equal(c.delta,35-b);assert.equal(c.pct,b===100?-65:null);
  }
});
test('análise vertical usa a base do período e mantém zero, sinal e ausência distintos',()=>{
  const M=ambiente();
  assert.equal(M.participacao(0,100),0);
  assert.equal(M.participacao(-20,100),-20);
  assert.equal(M.participacao(125,100),125);
  for(const v of [null,'',NaN,Infinity,undefined,'1']){
    assert.equal(M.participacao(v,100),null);
    assert.equal(M.participacao(100,v),null);
  }
  for(const v of [0,-1])assert.equal(M.participacao(10,v),null);
});
test('análises distinguem diferença em pontos, variação em reais e evolução relativa',()=>{
  const M=ambiente(),r=registros(),atual=M.fotografia(r,{},'Ago/2026'),ref=M.fotografia(r,{},'Jul/2026');
  Object.assign(atual.valores,{vendas:200,resultado:30});
  Object.assign(ref.valores,{vendas:100,resultado:20});
  const a=M.analisar(atual,ref,'resultado');
  assert.deepEqual([a.vertical,a.verticalAnterior,a.pontos,a.delta,a.horizontal],[15,20,-5,10,50]);
  ref.valores.resultado=0;
  assert.equal(M.analisar(atual,ref,'resultado').horizontal,null);
  assert.equal(M.analisar(atual,ref,'resultado').delta,30);
  assert.equal(M.analisar(atual,null,'resultado').vertical,15);
  ref.parcial=true;
  const b=M.analisar(atual,ref,'resultado');
  assert.deepEqual([b.vertical,b.verticalAnterior,b.pontos,b.delta,b.horizontal],[15,0,null,null,null]);
  ref.parcial=false;ref.itens[0].fonte={company:'Outra'};
  assert.equal(M.analisar(atual,ref,'resultado').delta,null);
});
test('CMV é parcela opcional por competência e sua análise vertical anual pondera as receitas',()=>{
  const M=ambiente(),regs=registros(),cfg=configuracao(regs),meses=cfg.demonstrativosCompetencia.meses;
  const ano=()=>M.fotografia(regs,cfg,'Fev/2026','competencia',['Jan/2026','Fev/2026']);
  const caixa=()=>M.fotografia(regs,cfg,'Fev/2026','caixa');
  const antes=caixa().valores.resultado;
  Object.assign(meses.Jan_2026.valores,{produtos:100,servicos:0,outrasVendas:0,custos:60,cmv:50});
  Object.assign(meses.Fev_2026.valores,{produtos:900,servicos:0,outrasVendas:0,custos:170,cmv:null});
  const lucro=ano().valores.bruto;
  assert.equal(ano().valores.cmv,null);
  meses.Fev_2026.valores.cmv=150;
  assert.equal(ano().valores.cmv,200);
  assert.equal(M.analisar(ano(),null,'cmv').vertical,20);
  assert.equal(ano().valores.bruto,lucro);
  assert.equal(caixa().valores.resultado,antes);
  assert.equal(M.analisar(caixa(),null,'cmv').valor,null);
  meses.Fev_2026.company='Outra empresa';
  assert.equal(ano().valores.cmv,null);
});
test('percentuais assinados do CSV mantêm o sinal sem liberar expressões arbitrárias',()=>{
  const s=ambiente().csv([['-1,5%','+2,6 p.p.','-1,5%+1','+2,6 p.p.=1']]);
  assert.equal(s,'\ufeff"-1,5%";"+2,6 p.p.";"\'-1,5%+1";"\'+2,6 p.p.=1"');
});
test('linhas internas de caixa fecham em centavos no mês e no acumulado sem repetir subtotais',()=>{
  const M=ambiente(),regs=registros(),ano=M.MESES.slice(0,9).map(m=>m+'/2026');
  for(const labels of [ano,[ano[0]],[ano.at(-1)]]){
    const f=M.fotografia(regs,{},labels.at(-1),'caixa',labels),antes=JSON.stringify(f);
    const contas=M.internas(f);
    assert.deepEqual(Object.keys(contas),['vendas','deducoes','variaveis','fixas','receitasFinanceiras','despesasFinanceiras']);
    for(const [chave,linhas] of Object.entries(contas)){
      assert.equal(M.soma(linhas.map(r=>r.valor)),f.valores[chave],chave);
      assert.equal(new Set(linhas.map(r=>r.id)).size,linhas.length);
    }
    assert.ok(contas.variaveis.some(r=>r.code==='2.1.12'));
    assert.ok(!contas.fixas.some(r=>r.code==='2.1.12'));
    assert.ok(!contas.deducoes.some(r=>r.code==='2.4.1.1'));
    assert.equal(JSON.stringify(f),antes);
  }
});
function atribuicoes(porConta,code){
  const parcelas=porConta.get(code)||[];
  assert.equal(new Set(parcelas.map(p=>p.k)).size,parcelas.length,'Rubrica duplicada em '+code);
  return Object.fromEntries(parcelas.map(p=>[p.k,p.valor]));
}
test('estrutura do plano concilia cada conta e separa as parcelas de grupos mistos por rubrica',()=>{
  const M=ambiente(),regs=registros(),f=M.fotografia(regs,{},'Set/2026');
  const {grupos,porConta}=M.estruturaPlano(f);
  assert.deepEqual(atribuicoes(porConta,'2.4'),{deducoes:6100,variaveis:800,dividas:1400});
  assert.deepEqual(atribuicoes(porConta,'2.4.1'),{deducoes:5500,dividas:1400});
  assert.deepEqual(atribuicoes(porConta,'2.1'),{fixas:19300,variaveis:2500});
  assert.deepEqual(atribuicoes(porConta,'2.13'),{despesasFinanceiras:1400,dividas:17500});
  assert.ok(grupos.semDetalhamento.some(r=>r.code==='2.99'));
  for(const {code,value} of f.cells){
    assert.equal(M.soma(Object.values(atribuicoes(porConta,code))),value,code);
  }
});
test('estrutura do plano mantém os oito movimentos fora do resultado e fecha o caixa no mês e no acumulado',()=>{
  const M=ambiente(),regs=registros().filter(r=>['Jan/2026','Fev/2026'].includes(r.label));
  const entradas={emprestimos:'1.4',aIdentificar:'1.7',foraOutras:'1.9'};
  const saidas={socios:'2.14.2',investimentos:'2.6.1',dividas:'2.4.1.1',transferencias:'2.18',semDetalhamento:'2.99'};
  for(const reg of regs){
    reg.cells=[['1',106.06],['1.1',100],['1.4',1.01],['1.7',2.02],['1.9',3.03],
      ['2',35.15],['2.12',20],['2.14.2',1.01],['2.6.1',2.02],['2.4.1.1',3.03],['2.18',4.04],['2.99',5.05]]
      .map(([code,value])=>({code,name:'Conta '+code,value}));
  }
  for(const labels of [['Jan/2026'],['Jan/2026','Fev/2026']]){
    const f=M.fotografia(regs,{},labels.at(-1),'caixa',labels),{grupos,porConta}=M.estruturaPlano(f);
    const originais=M.internas(f);
    assert.deepEqual(Object.keys(grupos).sort(),[...Object.keys(originais),...Object.keys(entradas),...Object.keys(saidas)].sort());
    for(const [k,code] of Object.entries({...entradas,...saidas})){
      assert.deepEqual(Array.from(grupos[k],r=>[r.code,r.valor]),[[code,f.valores[k]]],k);
    }
    for(const [k,parcelas] of Object.entries(grupos)){
      assert.equal(parcelas.length?M.soma(parcelas.map(p=>p.valor)):0,f.valores[k],k);
    }
    const entrada=M.soma(Object.values(atribuicoes(porConta,'1')));
    const saida=M.soma(Object.values(atribuicoes(porConta,'2')));
    assert.equal(entrada,106.06*labels.length);
    assert.equal(saida,35.15*labels.length);
    assert.equal(f.valores.resultado,80*labels.length);
    assert.equal(M.soma([entrada,-saida]),f.valores.variacao);
  }
});
test('linhas internas conservam só o resíduo da conta mãe, o estorno e o zero explícito das folhas',()=>{
  const M=ambiente(),reg=registros().find(r=>r.label==='Ago/2026');
  reg.cells=[
    ['1','Entradas',0],['1.1','Vendas',0],['1.1.1','À vista',0],
    ['2','Saídas',120.31],['2.12','Materiais',120.31],['2.12.10','Outra chapa',40],
    ['2.12.2','Tinta',-5.21],['2.12.3','Lona',0],['2.12.4','Vinil',null],['2.12.11','Marketing',20]
  ].map(([code,name,value])=>({code,name,value}));
  const f=M.fotografia([reg],{},reg.label),g=M.internas(f);
  assert.deepEqual(Array.from(g.vendas,r=>[r.code,r.valor]),[['1.1.1',0]]);
  assert.deepEqual(Array.from(g.variaveis,r=>[r.code,r.valor,r.residuo]),[
    ['2.12',65.52,true],['2.12.2',-5.21,false],['2.12.3',0,false],['2.12.10',40,false]
  ]);
  assert.deepEqual(Array.from(g.fixas,r=>[r.code,r.valor]),[['2.12.11',20]]);
  assert.equal(M.soma(g.variaveis.map(r=>r.valor)),f.valores.variaveis);
  const {grupos,porConta}=M.estruturaPlano(f);
  assert.equal(grupos.variaveis.find(r=>r.code==='2.12'&&r.residuo)?.valor,65.52);
  assert.equal(M.soma(grupos.variaveis.map(r=>r.valor)),100.31);
  assert.deepEqual(atribuicoes(porConta,'2.12'),{variaveis:100.31,fixas:20});
  assert.deepEqual(atribuicoes(porConta,'2.12.2'),{variaveis:-5.21});
  assert.deepEqual(atribuicoes(porConta,'2.12.3'),{variaveis:0});
  assert.ok(!grupos.variaveis.some(r=>r.code==='2.12.4'));
  assert.ok(!porConta.has('2.12.4'));
});
test('mesmo código com outra identidade não produz uma comparação falsa nem inventa meses sem registro',()=>{
  const M=ambiente(),labels=['Jan/2026','Fev/2026'],regs=registros().filter(r=>labels.includes(r.label));
  const conta=(m,code)=>regs.find(r=>r.label===m).cells.find(c=>c.code===code);
  conta(labels[0],'2.12.2').name='Tinta | acrílica';
  conta(labels[1],'2.12.2').name='Chapa';
  conta(labels[0],'2.12.1').name='  LONAS  E  VINIS ';
  conta(labels[1],'2.12.1').name='Lonas e vinis';
  const acumulado=()=>M.internas(M.fotografia(regs,{},labels[1],'caixa',labels));
  const g=acumulado(),distintas=g.variaveis.filter(r=>r.code==='2.12.2');
  assert.equal(distintas.length,2);
  assert.notEqual(distintas[0].id,distintas[1].id);
  assert.ok(distintas.every(r=>r.incompleto&&!r.id.includes('|')));
  assert.ok(g.variaveis.some(r=>r.code==='2.12.1'&&!r.incompleto));
  const falta=M.internas(M.fotografia([regs[0]],{},labels[1],'caixa',labels));
  assert.ok(falta.vendas.length&&falta.vendas.every(r=>r.valor===null&&r.incompleto));
  regs[1].company='Outra empresa';
  assert.ok(Object.values(acumulado()).every(r=>!r.length));
});
test('competência abre receitas e deduções informadas e separa CMV somente quando conhecido',()=>{
  const M=ambiente(),regs=registros(),cfg=configuracao(regs),v=cfg.demonstrativosCompetencia.meses.Jan_2026.valores;
  const foto=()=>M.fotografia(regs,cfg,'Jan/2026','competencia');
  const sem=M.internas(foto());
  assert.deepEqual(Object.keys(sem),['vendas','deducoes','custos']);
  assert.equal(sem.custos.length,0);
  for(const chave of ['vendas','deducoes']){
    assert.equal(M.soma(sem[chave].map(r=>r.valor)),foto().valores[chave]);
    assert.ok(sem[chave].every(r=>!r.code&&!r.incompleto));
  }
  Object.assign(v,{cmv:10.19,custos:45.38,servicos:null});
  const com=M.internas(foto());
  const {grupos,porConta}=M.estruturaPlano(foto());
  assert.equal(porConta.size,0);
  assert.deepEqual(grupos,com);
  assert.ok(com.vendas.some(r=>r.id==='servicos'&&r.valor===null&&r.incompleto));
  assert.deepEqual(Array.from(com.custos,r=>[r.id,r.valor]),[['cmv',10.19],['demaisCustos',35.19]]);
  assert.equal(M.soma(com.custos.map(r=>r.valor)),v.custos);
  Object.assign(v,{cmv:0,custos:null});
  assert.deepEqual(Array.from(M.internas(foto()).custos,r=>r.valor),[0,null]);
  const ausente=M.internas(M.fotografia(regs,{},'Jan/2026','competencia'));
  assert.ok(Object.values(ausente).every(r=>!r.length));
});

test('a composição de cada subtotal usa as parcelas da DRE uma vez com o sinal correto',()=>{
  const M=ambiente(),regs=registros();
  for(const r of regs){
    const f=M.fotografia(regs,{},r.label),{grupos}=M.estruturaPlano(f);
    for(const k of ['receitaLiquida','margemContribuicao','ebitda','resultado','variacao']){
      const valores=[...M.origens(k)].flatMap(([chave,sinal])=>grupos[chave].map(p=>p.valor*sinal));
      assert.equal(M.soma(valores),f.valores[k],r.label+' '+k);
    }
  }
});
test('o catálogo recupera títulos omitidos sem emprestar saldos ou comparar códigos reutilizados',()=>{
  const M=ambiente(),regs=registros().filter(r=>['Jan/2026','Fev/2026'].includes(r.label));
  const a=regs[0],b=regs[1];
  const catalogo=a.cells;
  b.cells=b.cells.filter(c=>c.code!=='2.4.1');
  b.cells.find(c=>c.code==='2.1').name='Outra conta';
  const atual=M.fotografia(regs,{},b.label),anterior=M.fotografia(regs,{},a.label);
  const {porConta}=M.estruturaPlano(atual,catalogo);
  assert.equal(porConta.get('2.4.1')[0].name,'DAS');
  const filhos=b.cells.filter(c=>c.code.startsWith('2.4.1.'));
  assert.equal(M.soma(porConta.get('2.4.1').map(p=>p.valor)),M.soma(filhos.map(c=>c.value)));
  assert.equal(M.compararConta(atual,anterior,'2.1').disponivel,false);
  const acumulado=M.estruturaPlano(M.fotografia(regs,{},b.label,'caixa',[a.label,b.label]));
  assert.ok(acumulado.porConta.get('2.1').every(p=>p.misturada));
});
