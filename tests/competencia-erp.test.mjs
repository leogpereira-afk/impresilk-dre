import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
function criar(){
  const c={};
  vm.createContext(c);
  for(const f of ['financeiro.js','dre-modelo.js','analise-modelo.js','competencia-erp.js'])
    vm.runInContext(fs.readFileSync(new URL('../'+f,import.meta.url),'utf8'),c);
  return c;
}
const {DREAnalise:M,CompetenciaERP:E}=criar();
const item=(codigo,nome,centavos,pendente=false)=>({codigo,nome,centavos,n:1,origem:codigo,pendente});
function dados(mes='2026-01',ate=mes+'-31'){
  return {entregas:{valor:180.11,ate},fiscal:{valor:135.07,producao:35,revenda:0.07,servicos:100,ate},
    gastos:{mes,desde:'2025-12-01',ate,linhas:[
      item('2.1.4','Salário',2030),item('2.1.5','Adiantamento',500),item('2.1.13','INSS',505,true),
      item('2.12.3','Insumos',9000),item('2.12.11','Marketing',300),item('2.5.1','Aluguel',1215),
      item('2.13.1','Tarifas',52),item('2.13.7','Fatura de cartão de crédito',701),item('2.11.1','Prestador',1488),
      item('2.17','Empréstimo',6000),item('2.99','Sem plano de contas',308),item('2.4.1.2','DAS',800)
    ]}};
}
const foto=(obj,tipo='entregas',label='Jan/2026',cfg={})=>M.fotografia([],cfg,label,'competencia',[label],l=>E.montar(l,obj,tipo));
test('Duas referências mutuamente exclusivas, sem confundir saldo, lucro ou CMV',()=>{
  const d=dados(),e=foto(d),f=foto(d,'fiscal');
  assert.equal(e.valores.vendas,180.11);
  assert.equal(f.valores.vendas,135.07);
  assert.equal(f.valores.gastos,58.85);
  assert.equal(e.valores.saldoParcial,121.26);
  assert.equal(f.valores.saldoParcial,76.22);
  assert.equal(e.valores.resultado,undefined);
  assert.equal(e.valores.cmv,undefined);
  assert.equal(e.valores.materiais,90);
  assert.equal(e.valores.pendentes,5.05);
  assert.equal(e.valores.conferir,3.08);
  assert.equal(e.valores.fora,72.01);
  assert.equal(M.comparar(e,f,'vendas').delta,null);
  assert.equal(M.soma(M.internas(f).vendas.map(x=>x.valor)),135.07);
  const soma=d.gastos.linhas.reduce((s,l)=>s+l.centavos,0);
  assert.equal(M.soma(['gastos','materiais','pendentes','conferir','fora'].map(k=>e.valores[k])),soma/100);
});
test('Ausência de dados e cortes diferentes nunca produzem saldo ou gasto fictício',()=>{
  const d=dados();
  d.gastos.ate='2026-01-29';
  assert.equal(foto(d).valores.saldoParcial,null);
  assert.equal(foto(d).parcial,true);
  delete d.gastos;
  assert.equal(foto(d).valores.gastos,null);
  assert.equal(foto(d).valores.vendas,180.11);
  assert.equal(foto({}).valores.vendas,null);
  assert.equal(foto({}).cobertura,0);
});
test('Soma do período, composição por conta e variações com cortes completos',()=>{
  const d={'Jan/2026':dados(),'Fev/2026':dados('2026-02','2026-02-28')};
  d['Fev/2026'].entregas.valor=200.11;
  const f=M.fotografia([],{},'Fev/2026','competencia',Object.keys(d),l=>E.montar(l,d[l],'entregas'));
  assert.equal(f.valores.vendas,380.22);
  assert.equal(f.valores.gastos,117.7);
  assert.equal(M.internas(f).pessoal[0].valor,40.60);
  assert.equal(M.internas(f).pessoal[0].n,2);
  assert.equal(M.analisar(foto(d['Fev/2026'],'entregas','Fev/2026'),foto(d['Jan/2026']),'vendas').delta,20);
  delete d['Fev/2026'].gastos;
  const parcial=M.fotografia([],{},'Fev/2026','competencia',Object.keys(d),l=>E.montar(l,d[l],'entregas'));
  assert.equal(parcial.valores.gastos,null);
  assert.equal(parcial.valores.pessoal,null);
  assert.equal(M.internas(parcial).pessoal[0].valor,null);
});
test('A revisão salva tem preferência e a prévia não reescreve a apuração',()=>{
  const c=criar();
  const cfg={demonstrativosCompetencia:{meses:{Jan_2026:{company:'Impresilk + Universo',valores:{produtos:10,servicos:20,outrasVendas:0}}}}};
  c.dreUI={base:'competencia'};c.state={view:'dre',periodo:'Jan/2026',cfg};
  assert.equal(c.CompetenciaERP.resolver(),null);
  const antes=structuredClone(cfg);
  assert.equal(foto(dados(),'fiscal','Jan/2026',cfg).valores.vendas,135.07);
  assert.deepEqual(cfg,antes);
  assert.equal(M.fotografia([],cfg,'Jan/2026','competencia').valores.vendas,30);
});
test('Troca de sessão descarta respostas atrasadas e nunca carrega no caixa',async()=>{
  const c=criar(),fila=[];
  c.api=()=>new Promise(resolve=>fila.push(resolve));
  c.state={view:'dre',periodo:'Jan/2026',cfg:{},D:{}};
  c.dreUI={base:'caixa'};c.telaNoAno=()=>false;
  let atualizacoes=0;
  const refresh=()=>atualizacoes++;
  c.CompetenciaERP.carregar(refresh);
  await Promise.resolve();
  assert.equal(fila.length,0);
  c.dreUI.base='competencia';
  c.CompetenciaERP.carregar(refresh);
  await Promise.resolve();
  assert.ok(fila.length);
  c.CompetenciaERP.limpar();
  for(const fn of fila)fn({ok:true,versao:1,meses:{'2026-01':dados()}});
  await new Promise(r=>setImmediate(r));
  assert.equal(atualizacoes,0);
  assert.equal(c.CompetenciaERP.resolver()('Jan/2026').presente,false);
});
