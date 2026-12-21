import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Cenários sintéticos independentes das bases de clientes, vendas e RH.
const contexto = vm.createContext({});
vm.runInContext(readFileSync(new URL('../inteligencia-modelo.js',import.meta.url),'utf8'),contexto);
const M = contexto.SilkMetricas;
const periodo = {de:'2026-01-01',ate:'2026-01-31'};
const dez = {de:'2025-12-01',ate:'2025-12-31'};
const pessoa = new Set(['v1']);
const copia = x => JSON.parse(JSON.stringify(x));
const item = (id,valor,extra={}) => ({
  id,empresa:'Empresa A',clienteId:'c1',pedido:'1',bruto:valor,desconto:0,liquido:valor,
  custo:0,variaveis:0,comissao:0,...extra
});
const baixa = (id,data,valor,extra={}) => ({id,data,valor,...extra});
const titulo = (id,valor,extra={}) => ({
  id,empresa:'Empresa A',emissao:'2026-01-01',vencimento:'2026-01-10',valor,pagamentos:[],...extra
});
const pagamento = (id,tipo,valor,extra={}) => ({
  id,tipo,valor,pessoaId:'v1',empresa:'Empresa A',data:'2026-01-08',...extra
});

test('ABC usa o acumulado anterior, separa devolução e reconcilia base e líquido',()=>{
  const xs=[10,25,5,-10,60].map((valor,id)=>({id,valor}));
  const r=M.abc(xs);
  assert.deepEqual(copia(r.map(x=>[x.valor,x.classe])),[[60,'A'],[25,'A'],[10,'B'],[5,'C'],[-10,'Ajuste']]);
  assert.equal(M.sum(r,x=>Math.max(0,x.valor)),100);
  assert.equal(M.sum(r,x=>x.valor),90);
  assert.equal(r[1].acum,.85);
  assert.equal(r[3].acum,1);
  assert.equal(r[4].part,null);
  assert.equal(xs[0].valor,10);
});

test('ABC aceita outra métrica, desempate estável, limites configuráveis, zero e ausência de base',()=>{
  const xs=[{id:'b',mc:20},{id:'a',mc:20},{id:'d',mc:null},{id:'c',mc:0}];
  const r=M.abc(xs,'mc',.5,.9);
  assert.deepEqual(copia(r.map(x=>[x.id,x.classe])),[['a','A'],['b','B'],['c','Zero'],['d','Sem base']]);
  assert.equal(M.abc([{id:'a',valor:-2}])[0].acum,null);
});

test('pontualidade considera o principal exigível e inadimplência considera o saldo aberto',()=>{
  const parcial=titulo('1',1000,{pagamentos:[baixa('p1','2026-01-10',600),baixa('p2','2026-01-15',250)]});
  const futuro=titulo('2',850,{vencimento:'2026-02-01'});
  const r=M.carteira([parcial,futuro],periodo,periodo.ate);
  assert.equal(r.exigido,1000);
  assert.equal(r.pontual,.60);
  assert.equal(r.pontualN,0);
  assert.equal(r.emDia,600);
  assert.equal(r.tardio,250);
  assert.equal(r.vencido,150);
  assert.equal(r.futuro,850);
  assert.equal(r.risco,.15);
  assert.equal(r.atrasoMedio,5);
  assert.equal(r.vencidos[0].faixa,'16 a 30');
});

test('cada limite de atraso pertence a uma única faixa e vencimento hoje fica à parte',()=>{
  const faixa=[1,7,8,15,16,30,31,60,61,90,91,200];
  const titulos=faixa.map(dias=>titulo(String(dias),1,{emissao:'2025-01-01',
    vencimento:M.iso(new Date(Date.parse(periodo.ate)-dias*86400000))}));
  titulos.push(titulo('hoje',50,{vencimento:periodo.ate}),titulo('sem',20,{vencimento:null}));
  const r=M.carteira(titulos,periodo,periodo.ate);
  assert.equal(r.vencido,12);
  assert.equal(r.hoje,50);
  assert.equal(r.futuro,0);
  assert.equal(r.titulos.at(-1).situacao,'Sem vencimento');
  assert.equal(r.titulos.at(-2).situacao,'Vence hoje');
  assert.deepEqual(copia(r.vencidos.map(t=>t.faixa)),copia(M.faixas.flatMap(x=>[x,x])));
});

test('baixas repetidas, posteriores ao corte e canceladas não alteram o saldo da data',()=>{
  const p=baixa('1','2026-01-10',605,{principal:600});
  const t=titulo('1',1000,{saldo:0,pagamentos:[p,{...p},baixa('2','2026-02-01',400),baixa('3','2026-01-01',100,{cancelado:true})]});
  const r=M.carteira([t],periodo,'2026-02-28');
  assert.equal(r.saldo,400);
  assert.equal(r.recebido,605);
  assert.equal(r.emDia,600);
  assert.equal(r.pagamentos.length,1);
  assert.equal(M.carteira([{...t,historico:false}],periodo,'2026-02-28').saldo,null);
  assert.equal(M.carteira([{...t,historico:false}],periodo,periodo.ate).saldo,0);
});

test('título renegociado, cancelado e emissão futura não duplicam a carteira',()=>{
  const xs=[titulo('1',500,{substituido:true}),titulo('2',500),titulo('3',500,{cancelado:true}),
    titulo('4',500,{emissao:'2026-02-01'})];
  const r=M.carteira(xs,periodo,periodo.ate);
  assert.equal(r.saldo,500);
  assert.equal(r.coorte,1);
  assert.equal(r.inadimplentes,1);
  assert.equal(r.pontual,0);
});

test('desconto é ponderado pelas vendas brutas elegíveis e não pela média dos percentuais',()=>{
  const xs=[item('a',1000,{desconto:200,liquido:800}),item('b',9000)];
  const r=M.vendas(xs);
  assert.equal(r.bruto,10000);
  assert.equal(r.desconto,200);
  assert.equal(r.taxa,.02);
  assert.equal(r.valor,9800);
  assert.equal(M.vendas([item('x',100,{bruto:null})]).taxa,null);
});

test('margem usa a mesma base dos custos conhecidos e a cobertura evidencia a parcela ausente',()=>{
  const xs=[item('a',1000,{custo:500}),item('b',9000,{custo:8100})];
  assert.equal(M.vendas(xs).margem,.14);
  const r=M.vendas([...xs,item('c',2500,{custo:null})]);
  assert.equal(r.margem,.14);
  assert.equal(r.contribuicao,1400);
  assert.equal(r.cobertura,.8);
  assert.equal(r.semCusto,2500);
  assert.equal(r.faltam,1);
});

test('comissão já incluída no custo não é deduzida outra vez e unidades incompatíveis não são somadas',()=>{
  const xs=[item('a',100,{custo:40,comissao:10,comissaoIncluida:true,unidade:'m²',quantidade:1}),
    item('b',100,{custo:30,comissao:10,unidade:'un',quantidade:5})];
  const r=M.vendas(xs);
  assert.equal(r.contribuicao,120);
  assert.equal(r.quantidade,null);
  assert.equal(M.vendas(xs.map(x=>({...x,unidade:'un'}))).quantidade,6);
});

test('uma venda de três itens com duas parcelas e três baixas preserva a granularidade de cada evento',()=>{
  const v=M.vendas([item('a',200),item('b',400),item('c',600)]);
  const t=[titulo('1',600,{pedido:'1',pagamentos:[baixa('a','2026-01-02',250),baixa('b','2026-01-12',350)]}),
    titulo('2',600,{pedido:'1',pagamentos:[baixa('c','2026-01-03',500)]})];
  const r=M.carteira(t,periodo,periodo.ate);
  assert.equal(v.valor,1200);
  assert.equal(v.pedidos,1);
  assert.equal(v.ticket,1200);
  assert.equal(r.recebido,1100);
  assert.equal(r.saldo,100);
  assert.equal(r.pagamentos.length,3);
});

test('a simulação limita o ganho ao desconto concedido, aplica taxas e mantém os dados originais',()=>{
  const xs=[item('1',1000,{liquido:800,desconto:200,taxaProporcional:.10}),item('2',1000,{liquido:995,desconto:5})];
  const antes=copia(xs);
  const r=M.simular(xs,2);
  assert.equal(r.ganho,25);
  assert.equal(r.depois.contribuicao-r.antes.contribuicao,23);
  assert.equal(r.depois.desconto,180);
  assert.equal(r.itens,2);
  assert.deepEqual(xs,antes);
});

test('autoria histórica se mantém mesmo com outra responsável pela cobrança e IDs iguais em empresas diferentes',()=>{
  const original=item('a',100,{vendedora:'Titular histórica',responsavelAtual:'Nova titular'});
  const xs=M.uniq([original,{...original},{...original,empresa:'Empresa B',liquido:150},
    item('x',50,{cancelado:true})].filter(M.confirmed),x=>M.code(x,'id'));
  assert.equal(M.vendas(xs).pedidos,2);
  assert.equal(M.vendas(xs).valor,250);
  assert.equal(M.group(xs,x=>x.vendedora).get('Titular histórica').length,2);
  assert.equal(xs[0].responsavelAtual,'Nova titular');
});

test('despesas sem pessoal, pessoal e pendências fecham o perímetro operacional sem investimentos',()=>{
  const xs=[['despesa',60000],['pessoal',35000],['pendente',5000],['outros',9000]].map(([tipo,valor],i)=>
    titulo(String(i),valor,{tipo,competencia:'2025-12-01',pagamentos:[baixa(String(i),'2026-01-02',valor)]}));
  const r=M.despesas(xs,periodo,'caixa');
  assert.equal(r.gastos,60000);
  assert.equal(r.folha,35000);
  assert.equal(r.pendente,5000);
  assert.equal(r.total,100000);
  assert.equal(M.despesas(xs,dez,'competencia').total,100000);
  assert.equal(M.despesas(xs,periodo,'competencia').linhas.length,0);
  assert.equal(M.despesas(xs,dez,'caixa').linhas.length,0);
});

test('pagamento sem competência não recebe mês artificial e baixa cancelada não entra no caixa',()=>{
  const p=baixa('b1','2026-01-12',200);
  const t=titulo('x',300,{tipo:'pendente',competencia:null,pagamentos:[p,{...p},baixa('b2','2026-01-13',100,{cancelado:true})]});
  assert.equal(M.despesas([t],periodo,'caixa').pendente,200);
  assert.equal(M.despesas([t],periodo,'competencia').linhas.length,0);
});

test('folha líquida, adiantamento, reembolso e baixas bancárias duplicadas respeitam o favorecido',()=>{
  const adiantamento=pagamento('a','folha',1000);
  const rh={pagamentos:[adiantamento,{...adiantamento,origem:'Banco'},pagamento('b','folha',2000),
    pagamento('c','outros',250),pagamento('d','beneficio',400)]};
  const r=M.extrato(rh,pessoa,periodo);
  assert.equal(r.folha,3000);
  assert.equal(r.outros,250);
  assert.equal(r.pago,3250);
  assert.equal(r.diretos.length,3);
  assert.equal(r.linhas.length,4);
});

test('competência de dezembro não muda com pagamento parcial de janeiro e saldo pendente',()=>{
  const rh={pagamentos:[pagamento('a','folha',1500),pagamento('b','pendente',500)],
    custos:[{pessoaId:'v1',mes:'2025-12',valor:2000}]};
  const jan=M.extrato(rh,pessoa,periodo);
  assert.equal(jan.pago,1500);
  assert.equal(jan.pendente,500);
  assert.equal(jan.custo,null);
  const anterior=M.extrato(rh,pessoa,dez);
  assert.equal(anterior.custo,2000);
  assert.equal(anterior.pago,null);
});

test('homônimos, rescisão de desligado e lote sem beneficiário não se misturam',()=>{
  const rh={pagamentos:[pagamento('a','folha',1500,{nome:'Pessoa teste'}),
    pagamento('b','folha',700,{nome:'Pessoa teste',pessoaId:'v2',ativo:false,descricao:'Rescisão'}),
    pagamento('c','folha',800,{pessoaId:null})]};
  assert.equal(M.extrato(rh,pessoa,periodo).pago,1500);
  assert.equal(M.extrato(rh,new Set(['v2']),periodo).pago,700);
  assert.equal(M.extrato(rh,new Set(),periodo).pago,null);
  assert.equal(M.extrato(rh,new Set(['v1','v2']),periodo).pago,2200);
});

test('estorno após o corte mantém o pagamento no mês original e reduz o mês do estorno',()=>{
  const rh={pagamentos:[pagamento('a','outros',250,{data:'2025-12-20'}),
    pagamento('b','estorno',250,{grupo:'outros',origem:'a'}),pagamento('c','folha',800),
    pagamento('d','folha',800,{cancelado:true})]};
  assert.equal(M.extrato(rh,pessoa,dez).pago,250);
  const r=M.extrato(rh,pessoa,periodo);
  assert.equal(r.pago,550);
  assert.equal(r.antes,800);
  assert.equal(r.estornos,250);
  assert.equal(r.outros,-250);
});

test('comparações incompletas, nulas ou com base não positiva não geram percentual enganoso',()=>{
  assert.equal(M.delta(null,500),null);
  assert.equal(M.delta(500,0),null);
  assert.equal(M.delta(500,-50),null);
  assert.equal(M.delta(150,100),.5);
  assert.equal(M.known([]),null);
  assert.equal(M.known([null,0]),0);
  assert.equal(M.carteira([],periodo,periodo.ate).saldo,null);
  assert.equal(M.vendas([]).margem,null);
  assert.equal(M.sum([.10,.20]),.30);
});

test('período parcial, trimestre, ano, últimos 12 meses e intervalo livre usam datas equivalentes',()=>{
  const hoje='2026-04-14';
  const filtrar=(janela,extra={})=>copia(M.dates({janela,mes:'2026-04',...extra},hoje));
  assert.deepEqual(filtrar('mes'),[{de:'2026-04-01',ate:hoje},{de:'2026-03-01',ate:'2026-03-14'}]);
  assert.deepEqual(filtrar('tri'),[{de:'2026-04-01',ate:hoje},{de:'2026-01-01',ate:'2026-01-14'}]);
  assert.deepEqual(filtrar('ano'),[{de:'2026-01-01',ate:hoje},{de:'2025-01-01',ate:'2025-04-14'}]);
  assert.equal(M.months(filtrar('12')[0]).length,12);
  assert.deepEqual(filtrar('livre',{de:'2026-04-10',ate:'2026-04-19'})[1],{de:'2026-04-05',ate:'2026-04-09'});
  assert.equal(M.shift('2024-03-31',-1),'2024-02-29');
  assert.equal(M.days('2024-03-01','2024-02-28'),2);
  assert.equal(M.end('2025-02'),'2025-02-28');
});

test('desconto financeiro documentado só abate o saldo a partir da data em que foi concedido',()=>{
  const t=titulo('1',100,{abatimento:20,dataAbatimento:'2026-02-01',saldo:0,
    pagamentos:[baixa('b1','2026-02-01',80)]});
  const fev={de:'2026-02-01',ate:'2026-02-28'};
  assert.equal(M.carteira([t],periodo,'2026-03-31').saldo,100);
  assert.equal(M.carteira([t],fev,'2026-03-31').saldo,0);
  assert.equal(M.carteira([t],fev,'2026-03-31').recebido,80);
});

test('títulos e itens repetidos contam uma vez por empresa sem eliminar um ID de outra origem',()=>{
  const t=titulo('t1',100,{tipo:'despesa',pagamentos:[baixa('b1','2026-01-10',40)]});
  const repetidos=[t,{...t},{...t,empresa:'Empresa B'}];
  const v=item('v1',200);
  const vendas=[v,{...v},{...v,empresa:'Empresa B'},item('v2',100,{cancelado:true})];
  const r=M.carteira(repetidos,periodo,periodo.ate);
  assert.equal(r.recebido,80);
  assert.equal(r.saldo,120);
  assert.equal(M.despesas(repetidos,periodo,'caixa').gastos,80);
  assert.equal(M.vendas(vendas).valor,400);
});

test('prazo negativo por emissão posterior ao pagamento não reduz médias da carteira',()=>{
  const t1=titulo('1',100,{emissao:'2026-01-15',pagamentos:[baixa('a','2026-01-10',100)]});
  const t2=titulo('2',100,{pagamentos:[baixa('b','2026-01-07',100)]});
  const r=M.carteira([t1,t2],periodo,periodo.ate);
  assert.equal(r.concedido,9);
  assert.equal(r.efetivo,6);
  assert.equal(r.recebido,200);
});

test('sinal anterior à emissão entra no caixa do mês sem antecipar o saldo da fatura',()=>{
  const t=titulo('sinal',1000,{emissao:'2026-02-04',vencimento:'2026-02-26',saldo:750,
    pagamentos:[baixa('s','2026-01-15',250)]});
  const r=M.carteira([t],periodo,'2026-02-28');
  assert.equal(r.recebido,250);
  assert.equal(r.exigido,0);
  assert.equal(r.futuro,0);
  assert.equal(r.saldo,null);
  assert.equal(r.vencidos.length,0);
  const fevereiro=M.carteira([t],{de:'2026-02-01',ate:'2026-02-28'},'2026-02-28');
  assert.equal(fevereiro.saldo,750);
  assert.equal(fevereiro.pagamentos.length,0);
});

test('prazos ponderam apenas o principal e a soma recebida preserva acréscimos do caixa',()=>{
  const t=titulo('mora',200,{pagamentos:[
    baixa('1','2026-01-11',100,{principal:100}),
    baixa('2','2026-01-21',110,{principal:100})]});
  const r=M.carteira([t],periodo,periodo.ate);
  assert.equal(r.recebido,210);
  assert.equal(r.atrasoMedio,6);
  assert.equal(r.efetivo,15);
  assert.equal(r.saldo,0);
});

test('corte parcial mostra pendências do restante do mês sem antecipar baixas',()=>{
  const rh={pagamentos:[pagamento('1','folha',100),pagamento('2','pendente',25,{data:'2026-01-20'}),
    pagamento('3','outros',80,{data:'2026-01-19'}),pagamento('4','pendente',35,{data:'2026-02-01'})]};
  const corte={de:'2026-01-01',ate:'2026-01-08'};
  const r=M.extrato(rh,pessoa,{...corte,fimPendencias:'2026-01-31'});
  assert.equal(r.pago,100);
  assert.equal(r.pendente,25);
  const semPrevisao=M.extrato(rh,pessoa,corte);
  assert.equal(semPrevisao.nPend,0);
  assert.equal(semPrevisao.pendente,null);
});

// Sessões em memória. O mesmo navegador pode trocar de usuário em outra aba.
function sessaoAnalises(){
  let agora=Date.parse('2026-12-20T13:30:00Z'),passe='usuario1',n=0;
  const eventos={},opcoes={},root={
    setAttribute(k,v){opcoes[k]=v;},getAttribute(k){return opcoes[k];},querySelector(){return {};}
  };
  const fonte={
    data:'2026-12-20',inicio:'2026-01-01',atualizadoEm:'2026-12-20T11:15:00Z',
    comercial:{itens:[item('i',10,{data:'2026-12-01'})]},adicional:{mapa:{}},
    financeiro:{data:'2026-12-20',pagar:[],receber:[titulo('t',20,{vencimento:'2026-12-02',cliente:'Cliente privado'})]},
    rh:{pessoas:[{id:'v1'}],pagamentos:[pagamento('p','folha',123,{data:'2026-12-08'})]}
  };
  const addEventListener=(k,f)=>{eventos[k]=f;};
  const ambiente={Date:class extends Date{static now(){return agora;}},Intl,esc:String,
    document:{addEventListener,querySelector(){return null;},getElementById(k){
      return k==='iaRoot'?root:['pageTitle','pageDesc'].includes(k)?{}:null;
    }},
    window:{addEventListener},AUTH:{cracha:()=>passe},Gerencia:{ic:()=>''},state:{records:[]},
    DREAnalise:{normal:String,fotografia:()=>({valores:{}})},
    PT_MON:['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'],
    setTimeout(f){eventos.renovar=f;},clearTimeout(){},
    apiFn:async()=>{n++;return passe==='usuario1'?{ok:true,fonte}:{restrito:true};}
  };
  vm.createContext(ambiente);
  for(const f of ['inteligencia-modelo.js','inteligencia.js']){
    vm.runInContext(readFileSync(new URL('../'+f,import.meta.url),'utf8'),ambiente);
  }
  return {ui:ambiente.SilkAnalises,ambiente,fonte,root,eventos,chamadas:()=>n,
    trocar:()=>{passe='usuario2';},avancar:ms=>{agora+=ms;}};
}
const proximaVolta=()=>new Promise(resolve=>setImmediate(resolve));

test('reabrir Análises valida o servidor e mantém hora de Brasília e alerta de atraso',async()=>{
  const a=sessaoAnalises();
  await a.ui.montar();
  assert.match(a.root.innerHTML,/08:15 · Brasília/);
  assert.doesNotMatch(a.root.innerHTML,/Dados desatualizados/);
  a.ui.menu('dre');
  assert.doesNotMatch(a.root.innerHTML,/iaCard/);
  a.fonte.atualizadoEm='2026-12-19T10:00:00Z';
  await a.ui.montar();
  assert.equal(a.chamadas(),2);
  assert.match(a.root.innerHTML,/Dados desatualizados/);
  delete a.fonte.atualizadoEm;
  await a.ui.montar(true);
  assert.match(a.root.innerHTML,/Atualização não confirmada/);
});

test('cinco minutos em segundo plano apagam dados e o retorno revalida a permissão',async()=>{
  const a=sessaoAnalises();
  await a.ui.montar();
  assert.match(a.root.innerHTML,/iaCard/);
  a.avancar(299999);
  a.eventos.focus();
  assert.equal(a.chamadas(),1);
  a.ambiente.document.hidden=true;
  a.avancar(2);
  a.eventos.renovar();
  assert.doesNotMatch(a.root.innerHTML,/iaCard/);
  assert.equal(a.chamadas(),1);
  a.ambiente.document.hidden=false;
  a.eventos.visibilitychange();
  await proximaVolta();
  assert.equal(a.chamadas(),2);
  assert.match(a.root.innerHTML,/iaCard/);
  a.trocar();
  a.eventos.storage();
  assert.doesNotMatch(a.root.innerHTML,/iaCard/);
  await proximaVolta();
  assert.equal(a.chamadas(),3);
  assert.match(a.root.innerHTML,/acesso da Direção/);
});

test('resposta atrasada de outro usuário ou após saída do menu nunca restaura os dados',async()=>{
  const a=sessaoAnalises();
  const chamada=a.ambiente.apiFn;
  let resolver;
  a.ambiente.apiFn=()=>new Promise(resolve=>{resolver=resolve;});
  const primeira=a.ui.montar();
  a.ui.menu('dre');
  resolver({ok:true,fonte:a.fonte});
  await primeira;
  assert.doesNotMatch(a.root.innerHTML,/iaCard/);
  const outra=a.ui.montar();
  a.ambiente.apiFn=chamada;
  a.trocar();
  resolver({ok:true,fonte:a.fonte});
  await outra;
  await proximaVolta();
  assert.doesNotMatch(a.root.innerHTML,/iaCard/);
  assert.match(a.root.innerHTML,/acesso da Direção/);
});
