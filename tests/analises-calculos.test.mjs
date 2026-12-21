import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const contexto=vm.createContext({});
vm.runInContext(readFileSync(new URL('../inteligencia-modelo.js',import.meta.url),'utf8'),contexto);
const M=contexto.SilkMetricas;
const p={de:'2026-01-01',ate:'2026-01-31'};
const dia='2026-01-10';
test('equipe sem movimento pode ser ocultada sem perder custos, estornos ou pendências',()=>{
  const vazio={pago:null,anterior:null,pend:null,custo:null,os:0};
  assert.equal(M.comMovimento(vazio,'pessoas'),false);
  assert.equal(M.comMovimento({...vazio,pago:0},'pessoas'),false);
  for(const prop of ['pago','pend','custo','extras','anterior','os'])
    assert.equal(M.comMovimento({...vazio,[prop]:1},'pessoas'),true);
  assert.equal(M.comMovimento({...vazio,pago:0,ultimo:dia},'pessoas'),true);
  assert.equal(M.comMovimento({valor:0,c:{saldo:18}},'clientes'),true);
  assert.equal(M.comMovimento({valor:0},'despesas'),false);
  assert.equal(M.comMovimento({valor:null},'geral'),true);
});
const titulo={id:1,valor:100,emissao:p.de,vencimento:dia,abatimento:20,dataAbatimento:dia,
  pagamentos:[{id:1,data:dia,valor:80,principal:80}]};

test('quitação pontual com desconto exige o principal líquido e preserva o caixa',()=>{
  const c=M.carteira([titulo],p,p.ate);
  assert.equal(c.exigido,80);
  assert.equal(c.emDia,80);
  assert.equal(c.recebido,80);
  assert.equal(c.pontual,1);
  assert.equal(c.pontualN,1);
  assert.equal(c.saldo,0);
  assert.equal(M.carteira(c.titulos,p,p.ate).exigido,80);
});

test('descontos posteriores ou sem data não reduzem o exigível no vencimento',()=>{
  for(const dataAbatimento of ['2026-01-11','2026-02-10',null]){
    const c=M.carteira([{...titulo,dataAbatimento}],p,'2026-02-28');
    assert.equal(c.exigido,100);
    assert.equal(c.pontual,.8);
    assert.equal(c.pontualN,0);
    assert.equal(c.recebido,80);
  }
});

test('a pontualidade pondera o saldo exigível e desconsidera título totalmente abatido',()=>{
  const c=M.carteira([titulo,{...titulo,id:2,abatimento:100,pagamentos:[]},
    {...titulo,id:3,pagamentos:[{id:2,data:dia,valor:40}]}],p,p.ate);
  assert.equal(c.coorte,2);
  assert.equal(c.pontual,.75);
  assert.equal(c.pontualN,.5);
  assert.equal(c.vencido,40);
});

test('simulação preserva ajustes e acréscimos e não repete itens ou inclui cancelamentos',()=>{
  const venda={id:1,bruto:100,desconto:10,liquido:90};
  const xs=[venda,{...venda},{...venda,id:2,cancelado:true},
    {id:3,bruto:-5,desconto:0,liquido:-5},{id:4,bruto:10,desconto:-2,liquido:12}];
  assert.equal(M.simular(xs,0).ganho,0);
  const c=M.simular(xs,2);
  assert.equal(c.itens,1);
  assert.equal(c.antes.valor,97);
  assert.equal(c.depois.valor,99);
  assert.equal(c.ganho,2);
});

test('folha e despesas seguem as baixas individuais em cada empresa sem misturar o custo de competência',()=>{
  const folha={id:1,empresa:'A',tipo:'pessoal',valor:100,competencia:'2025-12-01',
    pagamentos:[{id:1,data:dia,valor:60},{id:2,data:'2026-02-01',valor:40}]};
  const despesa={...folha,empresa:'B',tipo:'despesa',pagamentos:[{id:1,data:dia,valor:100}]};
  const caixa=M.despesas([folha,despesa],p,'caixa');
  assert.equal(caixa.gastos,100);
  assert.equal(caixa.folha,60);
  assert.equal(caixa.total,160);
  assert.equal(M.despesas([folha,despesa],p,'competencia').total,0);
  const rh={pagamentos:folha.pagamentos.map(x=>({...x,pessoaId:1,tipo:'folha',empresa:'A'})),
    custos:[{pessoaId:1,mes:'2025-12',valor:100}]};
  const extrato=M.extrato(rh,new Set([1]),p);
  assert.equal(extrato.pago,caixa.folha);
  assert.equal(extrato.custo,null);
});

test('link de análise preserva a seção e o período sem busca nem identificação',()=>{
  const ctx=vm.createContext({SilkMetricas:M,DREAnalise:{normal:x=>x}});
  vm.runInContext(readFileSync(new URL('../inteligencia.js',import.meta.url),'utf8'),ctx);
  const link=query=>{
    const p=new URLSearchParams();
    ctx.SilkAnalises.lerRota(new URLSearchParams(query));
    ctx.SilkAnalises.escreverRota(p);
    return Object.fromEntries(p);
  };
  assert.deepEqual(link('analise=pessoas&ref=2026-07&janela=tri&base=competencia&busca=teste&id=100&matricula=123'),
    {analise:'pessoas',ref:'2026-07',janela:'tri',base:'competencia'});
  assert.deepEqual(link('analise=__proto__&ref=2026-13&funcionario=teste'),{analise:'geral',base:'caixa'});
  assert.deepEqual(link('analise=receitas&janela=livre&de=2026-02-01&ate=2026-02-28&contra=ano'),
    {analise:'receitas',janela:'livre',de:'2026-02-01',ate:'2026-02-28',base:'caixa',contra:'ano'});
  assert.equal(link('analise=pessoas&janela=livre&de=2026-02-29&ate=2026-03-01').de,undefined);
});
