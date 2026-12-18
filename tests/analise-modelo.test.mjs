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
