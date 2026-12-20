import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../cemig-modelo.js',import.meta.url),'utf8'),ctx);
const M=ctx.CemigModelo;
const mes='2024-01';
const conta=(uc,quota,recebido,consumo=200,saldo=0)=>({
  uc,quota,recebido,consumo,saldo,compensacao:90,anterior:25,expirar:5,vencimento:'2026-01'
});
function ciclo(m=mes){
  return [
    {mes:m,usina:'1000',geracao:150,transferido:100,compensacao:50,quota:0,completo:true,
      contas:[conta('3000',60,60),conta('4000',40,40,30,150)]},
    {mes:m,usina:'2000',geracao:110,transferido:80,compensacao:30,quota:0,completo:true,
      contas:[conta('3000',50,40),conta('5000',50,40,60)]}
  ];
}
const porUC=(p,id)=>p.contas.find(c=>c.uc===id);

test('Conta comum acumula créditos das duas usinas e mantém uma só leitura e saldo',()=>{
  const dados=ciclo();
  for(const g of dados)g.contas[0].saldo=35;
  const p=M.periodo(dados,mes),t=porUC(p,'3000');
  assert.equal(p.completo,true);
  assert.deepEqual([p.geracao,p.compensacao,p.transferido],[260,80,180]);
  assert.equal(p.contas.length,3);
  assert.deepEqual([t.origens.length,t.recebido,t.consumo,t.compensacao,t.saldo,t.anterior,t.expirar],[2,100,200,90,35,25,5]);
  assert.equal(M.somar(p.contas,'recebido'),p.transferido);
  const uma=M.periodo(dados,mes,'2000');
  assert.equal(uma.geracao,110);
  assert.equal(porUC(uma,'3000').recebido,40);
  assert.equal(porUC(uma,'4000'),undefined);
});

test('Ciclo parcial usa só usinas fechadas e não libera simulação nem presume zero',()=>{
  const dados=[...ciclo(),...ciclo('2024-02')];
  dados.at(-1).completo=false;
  const p=M.periodo(dados,'2024-02');
  assert.equal(p.completo,false);
  assert.deepEqual([...p.faltam],['2000']);
  assert.equal(p.geracao,150);
  assert.equal(p.transferido,100);
  assert.equal(M.periodo(dados,p.mes,'2000').geracao,null);
  assert.equal(M.periodo(dados,'2024-03').transferido,null);
  assert.equal(M.ultimo(dados),mes);
  assert.equal(M.ultimo(dados,'1000'),p.mes);
  assert.ok(M.simular(p,M.base(p)).erro);
  assert.equal(M.sugerir(dados,p).ref,null);
});

test('Divergência de saldo conserva a transferência mas impede sugestão',()=>{
  const dados=[...ciclo('2023-12'),...ciclo()];
  dados.at(-1).contas[0].saldo=7;
  const p=M.periodo(dados,mes),t=porUC(p,'3000');
  assert.equal(t.conflito,true);
  assert.equal(t.saldo,null);
  assert.equal(t.recebido,100);
  assert.equal(M.referencia(dados,p),null);
  assert.equal(M.sugerir(dados,p).passos.length,0);
});

test('Referência exige dois ciclos consecutivos recentes e comuns, inclusive na virada do ano',()=>{
  const dados=[...ciclo('2023-12'),...ciclo(),...ciclo('2024-02')];
  dados[0].contas[1].consumo=50;
  dados[0].contas[1].saldo=80;
  dados.at(-1).contas[1].consumo=0;
  const p=M.periodo(dados,'2024-02'),r=M.referencia(dados,p);
  assert.deepEqual([r.inicio,r.fim,r.ucs['4000'].media,r.ucs['4000'].saldo],['2023-12',mes,40,150]);
  for(const meses of [['2023-11',mes],['2023-05','2023-06']]){
    const esparsos=[...meses.flatMap(m=>ciclo(m)),...dados.slice(-2)];
    assert.equal(M.referencia(esparsos,p),null);
  }
});

test('Cotas são validadas por usina, mesmo quando os erros se anulam no conjunto',()=>{
  const p=M.periodo(ciclo(),mes),base=M.base(p);
  assert.ok(M.simular(p,{...base,'1000/3000':61,'2000/3000':49}).erro);
  for(const v of [-1,101,NaN,Infinity,'60',undefined]){
    assert.ok(M.simular(p,{...base,'1000/3000':v,'1000/4000':100-v}).erro);
  }
  assert.ok(M.simular(p,base).contas.every(c=>c.delta===0));
});

test('Distribuição conserva centésimos, mantém o arredondamento original e resolve empate por UC',()=>{
  const g={...ciclo()[0],geracao:150.01,transferido:100.01,
    contas:[conta('3000',60,60),conta('4000',40,40.01)]};
  const p=M.periodo([g],mes);
  assert.equal(porUC(M.simular(p,M.base(p)),'4000').previsto,40.01);
  const empate=M.simular(p,{'1000/3000':50,'1000/4000':50});
  assert.equal(porUC(empate,'3000').previsto,50.01);
  assert.equal(porUC(empate,'4000').previsto,50);
  for(const a of [0,1.00001,33.33333,50,95.99999,100]){
    const r=M.simular(p,{'1000/3000':a,'1000/4000':100-a});
    assert.equal(M.somar(r.contas,'previsto'),100.01);
    assert.equal(M.somar(r.contas,'delta'),0);
  }
});

test('Parcela da própria usina permanece retida, sem novo desconto no transferido',()=>{
  const g={...ciclo()[0],quota:20,transferido:80,contas:[conta('3000',40,40),conta('4000',40,40,30,150)]};
  const dados=[{...g,mes:'2023-12'},g],p=M.periodo(dados,mes);
  const r=M.simular(p,{'1000/3000':60,'1000/4000':20});
  assert.equal(porUC(r,'3000').previsto,60);
  assert.equal(porUC(r,'4000').previsto,20);
  assert.ok(M.simular(p,{'1000/3000':60,'1000/4000':40}).erro);
  assert.equal(M.sugerir(dados,p).passos.length,0);
});

test('Geradora com retenção integral e sem contas não impede o rateio da outra',()=>{
  const [a,b]=ciclo();
  const p=M.periodo([{...a,quota:100,transferido:0,contas:[]},b],mes);
  const r=M.simular(p,{'2000/3000':75,'2000/5000':25});
  assert.equal(r.erro,undefined);
  assert.equal(porUC(r,'3000').previsto,60);
  assert.equal(porUC(r,'5000').previsto,20);
  assert.equal(M.somar(r.contas,'previsto'),80);
  assert.ok(M.simular(p,{'2000/3000':75,'2000/5000':26}).erro);
});

test('Sugestão usa a reserva, limita a dez pontos e preserva extrato, saldo e contas de cada usina',()=>{
  const dados=[...ciclo('2023-12'),...ciclo()],original=structuredClone(dados);
  const p=M.periodo(dados,mes),s=M.sugerir(dados,p);
  assert.deepEqual(structuredClone(s.passos),[{usina:'1000',de:'4000',para:'3000',pontos:10}]);
  assert.deepEqual({...s.cotas},{'1000/3000':70,'1000/4000':30,'2000/3000':50,'2000/5000':50});
  const c=M.simular(p,s.cotas);
  assert.equal(porUC(c,'3000').previsto,110);
  assert.equal(porUC(c,'4000').delta,-10);
  assert.equal(porUC(c,'5000').delta,0);
  assert.equal(M.somar(c.contas,'previsto'),p.transferido);
  assert.deepEqual(dados,original);
  dados[2].contas[1].saldo=29;
  assert.equal(M.sugerir(dados,M.periodo(dados,mes)).passos.length,0);
});

test('Duas usinas atendendo o mesmo déficit não deslocam créditos duas vezes além da demanda',()=>{
  const dados=[...ciclo('2023-12'),...ciclo()];
  for(const g of dados){
    g.contas[0].consumo=106;
    g.contas[1].saldo=200;
  }
  const p=M.periodo(dados,mes),s=M.sugerir(dados,p);
  assert.equal(s.passos.length,1);
  assert.equal(s.passos[0].pontos,6);
  assert.equal(porUC(M.simular(p,s.cotas),'3000').previsto,106);
});

test('Leitura pendente não zera o saldo e o crédito futuro usa as duas cotas vigentes',()=>{
  const d=['2023-10','2023-11','2023-12',mes].flatMap(m=>ciclo(m));
  for(const g of d){g.contas[0].saldo=300;g.contas[0].consumo=200;}
  for(const g of d.slice(-2)){g.contas[0].saldo=0;g.contas[0].consumo=0;g.contas[0].compensacao=0;}
  const p=M.periodo(d,mes),r=M.reservas(d,mes)['3000'];
  assert.equal(r.mes,'2023-12');assert.equal(r.saldo,300);assert.equal(r.pendente,true);
  assert.equal(r.entrada,100);assert.equal(r.sem,1.5);assert.equal(r.com,3);
  const sim=M.reservas(d,mes,{...M.base(p),'1000/3000':70,'1000/4000':30});
  assert.equal(sim['3000'].entrada,110);assert.equal(sim['3000'].com,300/90);
  assert.equal(M.reservas(d,'2023-10')['3000'].com,null);
  for(const g of d.slice(-2))g.contas[0].saldo=120;
  const t=M.reservas(d,mes)['3000'];assert.equal(t.saldo,120);assert.equal(t.provisorio,true);assert.equal(t.ultimo,300);
});
test('Saldo conflitante não permite sugestão mesmo com histórico antigo completo',()=>{
  const d=['2023-10','2023-11','2023-12',mes].flatMap(m=>ciclo(m));
  d.at(-1).contas[0].saldo=90;
  assert.equal(M.sugerir(d,M.periodo(d,mes)).passos.length,0);
  assert.equal(M.reservas(d,mes)['3000'].saldo,null);
});
test('Saldo esgotado, usina autossuficiente e cobertura sem consumo conhecido são distintos',()=>{
  const d=['2023-11','2023-12',mes].flatMap(m=>ciclo(m));
  for(const l of d){l.consumo=80;l.saldo=160;}
  let r=M.reservas(d,mes);
  assert.equal(r['3000'].com,0);assert.equal(r['1000'].sem,2);assert.equal(r['1000'].com,Infinity);
  assert.equal(r['4000'].sem,5);assert.equal(r['4000'].com,Infinity);
  for(const l of d){l.contas[0].consumo=0;l.contas[0].saldo=0;l.contas[0].compensacao=0;}
  assert.equal(M.reservas(d,mes)['3000'].sem,null);
});

test('Produção compara as 12 competências anteriores sem diluir o desvio com o mês atual',()=>{
  const d=Array.from({length:15},(_,i)=>({...ciclo(M.ant(mes,i))[0],geracao:i===0?72:i===1?89:i===2?111:100}));
  const a=M.desempenho(d,mes,'1000');
  assert.equal(a.media,100);assert.equal(a.n,12);assert.equal(a.diferenca,-28);assert.equal(a.variacao,-28);
  assert.equal(a.anterior,89);assert.equal(a.homologo,100);assert.equal(a.seguidos,2);assert.equal(a.nivel,'revisar');
  assert.equal(M.desempenho(d,mes,'2000').nivel,'pendente');
  d[0].completo=false;assert.equal(M.desempenho(d,mes,'1000').variacao,null);
  d[0].completo=true;d[0].geracao=0;assert.equal(M.desempenho(d,mes,'1000').nivel,'zerada');
});
test('Alerta para todo desvio negativo. Sem referência ou ciclos abertos não geram queda falsa',()=>{
  const d=Array.from({length:4},(_,i)=>({...ciclo(M.ant(mes,i))[0],geracao:i===0?99:100}));
  assert.equal(M.desempenho(d,mes,'1000').nivel,'abaixo');
  d[0].geracao=100;assert.equal(M.desempenho(d,mes,'1000').nivel,'normal');
  d[0].geracao=84;assert.equal(M.desempenho(d,mes,'1000').nivel,'revisar');
  d[2].completo=false;assert.equal(M.desempenho(d,mes,'1000').nivel,'insuficiente');
  d.forEach(l=>{l.completo=true;l.geracao=0;});
  assert.equal(M.desempenho(d,mes,'1000').variacao,null);
});

test('Comparação anual soma apenas os pares completos e mantém o valor disponível em cada mês',()=>{
  const d=['2025-01','2025-02','2025-03','2026-01','2026-03','2026-04','2026-05'].flatMap(m=>ciclo(m));
  d.find(t=>t.usina==='1000'&&t.mes==='2026-01').geracao=202;
  d.find(t=>t.usina==='2000'&&t.mes==='2025-03').completo=false;
  const r=M.compararAnos(d,'2026-04');
  assert.deepEqual(structuredClone(r),{
    ano:'2026',anterior:'2025',atual:312,base:260,delta:52,variacao:20,n:1,
    linhas:[
      {mes:'2026-01',atual:312,base:260,delta:52,variacao:20},
      {mes:'2026-02',atual:null,base:260,delta:null,variacao:null},
      {mes:'2026-03',atual:260,base:null,delta:null,variacao:null},
      {mes:'2026-04',atual:260,base:null,delta:null,variacao:null}
    ]
  });
  const a=M.compararAnos(d,'2026-04','1000');
  assert.deepEqual([a.n,a.atual,a.base,a.delta],[2,352,300,52]);
  const b=M.compararAnos(d,'2026-04','2000');
  assert.deepEqual([b.n,b.atual,b.base,b.delta,b.variacao],[1,110,110,0,0]);
});

test('Geração avulsa preenche lacunas sem duplicar a mesma usina nem substituir seu lote fechado',()=>{
  const d=[...ciclo('2026-01'),...ciclo('2025-01')];
  d[2].geracao=199.99;
  d[3].completo=false;
  const h=[{usina:'1000',mes:'2025-01',geracao:999},{usina:'2000',mes:'2025-01',geracao:125.01}];
  const r=M.compararAnos([...d,...d],'2026-01','',[...h,...h]);
  assert.deepEqual([r.n,r.atual,r.base,r.delta,r.variacao],[1,260,325,-65,-20]);
  assert.equal(M.compararAnos(d,'2026-01').n,0);
  assert.equal(M.compararAnos(d,'2026-01','',[...h,{...h[1],geracao:123}]).n,0);
  assert.equal(M.compararAnos([...d,{...d[2],geracao:555}],'2026-01','',h).n,0);
});

test('Um zero medido é comparável. Ausência de pares ou denominador zero preserva nulos',()=>{
  const d=[{...ciclo('2026-01')[0],geracao:0},{...ciclo('2026-02')[0],geracao:1.01}];
  const h=[{usina:'1000',mes:'2025-01',geracao:0.1},{usina:'1000',mes:'2025-02',geracao:0}];
  const a=M.compararAnos(d,'2026-02','',h);
  assert.deepEqual([a.n,a.atual,a.base,a.delta,a.variacao],[2,1.01,0.1,0.91,910]);
  assert.equal(a.linhas[0].variacao,-100);
  assert.deepEqual([a.linhas[1].base,a.linhas[1].delta,a.linhas[1].variacao],[0,1.01,null]);
  const b=M.compararAnos(d,'2026-02','',[h[1]]);
  assert.deepEqual([b.n,b.atual,b.base,b.delta,b.variacao],[1,1.01,0,1.01,null]);
  for(const geracao of [null,NaN,-1,'0',undefined]){
    const r=M.compararAnos(d,'2026-02','',[{...h[0],geracao}]);
    assert.deepEqual([r.n,r.atual,r.base,r.delta,r.variacao],[0,null,null,null,null]);
  }
  assert.equal(M.compararAnos([],'2026-12').linhas.length,12);
  assert.equal(M.compararAnos(d,'2026-12','9999',h).n,0);
});

test('Valor da geração usa a tarifa convencional do primeiro dia do mês e respeita a vigência',()=>{
  const limites=[
    ['2021-12',null],['2022-01',0.61805],['2022-06',0.61805],['2022-07',0.65313],
    ['2023-05',0.65313],['2023-06',0.74906],['2024-05',0.74906],['2024-06',0.79969],
    ['2025-05',0.79969],['2025-06',0.85858],['2026-05',0.85858],['2026-06',0.90329],
    ['2027-05',0.90329],['2027-06',null]
  ];
  for(const [m,taxa] of limites){
    const r=M.valorGeracao([{...ciclo(m)[0],geracao:1000}],m);
    const l=r.linhas[0];
    assert.deepEqual([l.mes,l.taxa,l.geracao,l.valor],[m,taxa,1000,taxa===null?null:Math.round(taxa*1e5)/100],m);
    assert.equal(r.n,taxa===null?0:1);
  }
});

test('Valor da geração limita a série a 60 ciclos e usa os últimos 12 para a projeção por usina',()=>{
  const fim='2026-12';
  const d=Array.from({length:62},(_,i)=>ciclo(M.ant(fim,i-1)).map((g,j)=>({...g,geracao:1000*(j+1)}))).flat();
  const aportes={'1000':20000,'2000':50000};
  const r=M.valorGeracao(d,fim,'',[],aportes),a=M.valorGeracao(d,fim,'1000',[],aportes);
  assert.deepEqual([r.n,r.linhas.length,r.linhas[0].mes,r.linhas.at(-1).mes],[60,60,fim,'2022-01']);
  assert.deepEqual([a.porId.length,a.porId[0].usina,a.linhas[0].geracao,a.linhas[0].valor],[1,'1000',1000,903.29]);
  assert.deepEqual([r.linhas[0].geracao,r.linhas[0].valor],[3000,2709.87]);
  assert.deepEqual([a.aporte,a.referencia12,a.anos],[20000,10615.93,20000/10615.93]);
  assert.deepEqual([r.aporte,r.referencia12,r.anos],[70000,31847.79,70000/31847.79]);
  assert.equal(r.proporcao,100*r.valor/70000);
});

test('Uma lacuna recente impede projeção anual mesmo com 12 medições históricas disponíveis',()=>{
  const fim='2026-12',d=Array.from({length:13},(_,i)=>ciclo(M.ant(fim,i))).flat();
  d.find(g=>g.mes==='2026-08'&&g.usina==='2000').completo=false;
  const r=M.valorGeracao(d,fim,'',[],{'1000':20000});
  assert.deepEqual([r.n,r.referencia12,r.anos,r.aporte,r.proporcao],[12,null,null,null,null]);
  assert.deepEqual([r.linhas[4].geracao,r.linhas[4].valor],[null,null]);
  assert.ok(r.porId.find(g=>g.usina==='1000').referencia12>0);
  assert.equal(r.porId.find(g=>g.usina==='2000').referencia12,null);
});

test('Valor da geração distingue ausência, medição inválida e zero efetivamente medido',()=>{
  for(const geracao of [null,undefined,'0',-1,NaN,Infinity]){
    const r=M.valorGeracao([{...ciclo()[0],geracao}],mes);
    assert.deepEqual([r.n,r.valor,r.linhas[0].geracao,r.linhas[0].valor],[0,null,null,null]);
  }
  assert.equal(M.valorGeracao([],mes).valor,null);
  assert.equal(M.valorGeracao(ciclo(),mes,'9999').valor,null);
  const d=Array.from({length:12},(_,i)=>({...ciclo(M.ant(mes,i))[0],geracao:0}));
  const r=M.valorGeracao(d,mes,'',[],{'1000':10000});
  assert.deepEqual([r.n,r.valor,r.referencia12,r.proporcao,r.anos],[12,0,0,0,null]);
});

test('Valor da geração conta uma vez cada medição e mantém o crédito da fatura separado',()=>{
  const g=ciclo()[0],f={usina:g.usina,mes,geracao:g.geracao,credito:22.36};
  const anterior={...f,mes:'2023-12',geracao:100,credito:0};
  const r=M.valorGeracao([g,{...g}],mes,'',[f,{...f},anterior,anterior]);
  assert.deepEqual([r.n,r.valor],[2,187.27]);
  assert.deepEqual([r.linhas[0].geracao,r.linhas[0].valor,r.linhas[0].credito],[150,112.36,22.36]);
  assert.deepEqual([r.linhas[1].geracao,r.linhas[1].valor,r.linhas[1].credito],[100,74.91,0]);
  const conflito=M.valorGeracao([g],mes,'',[f,{...f,credito:23}]).linhas[0];
  assert.deepEqual([conflito.geracao,conflito.valor,conflito.credito],[150,112.36,null]);
});

test('Geração conflitante entre fontes bloqueia o total do mês e preserva a outra usina',()=>{
  const d=ciclo(),f={usina:'1000',mes,geracao:151,credito:25};
  const r=M.valorGeracao(d,mes,'',[f,f]),l=r.linhas[0];
  assert.equal(l.partes.find(g=>g.usina==='1000').conflito,true);
  assert.deepEqual([r.n,r.valor,l.geracao,l.valor,l.credito],[0,null,null,null,null]);
  assert.deepEqual([l.partes.find(g=>g.usina==='2000').geracao,M.valorGeracao(d,mes,'2000',[f]).valor],[110,82.40]);
});
