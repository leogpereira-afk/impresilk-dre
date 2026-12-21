import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const ctx=vm.createContext({});
vm.runInContext(readFileSync(new URL('../cemig-modelo.js',import.meta.url),'utf8'),ctx);
const M=ctx.CemigModelo;
const meses=['2023-11','2023-12','2024-01'],mes=meses.at(-1);
const porUC=(r,uc)=>r.contas.find(c=>c.uc===uc);
const centavos=v=>Math.round(100*v);

// Carteira fictícia. A primeira conta aparece nos dois extratos e só tem
// leitura final na fatura. A segunda tem reserva e recebe de uma só origem.
function carteira(){
  const dados=meses.flatMap((m,i)=>{
    function conta(uc,quota,recebido){
      const comum=uc==='3000',consumo=(comum?[1000,1200,0]:[1100,1050,0])[i];
      return {uc,quota,recebido,consumo,anterior:(comum?[300,180,120]:[6000,6230,5710])[i],
        saldo:(comum?[180,120,0]:[6230,5710,0])[i],compensacao:consumo?consumo-(comum?100:50):0,
        expirar:0,vencimento:''};
    }
    function geradora(usina,transferido,contas){
      return {mes:m,usina,transferido,contas,completo:true,quota:0,consumo:300,
        geracao:transferido+200,compensacao:200,anterior:0,saldo:0,expirar:0,vencimento:''};
    }
    const a=[600,400,500][i],b=[1600,600,800][i];
    return [geradora('1000',a,[conta('3000',100,a)]),
      geradora('2000',b,[conta('3000',20,b*.2),conta('4000',80,b*.8)])];
  });
  function fatura(uc,minimo,saldo,valores,valor){
    const consumos=meses.map((m,i)=>({mes:m,consumo:valores[i]})).reverse();
    return {uc,mes,minimo,saldo,tarifa:1.12,consumos,consumo:valores.at(-1),valor,
      origem:'Portal + PDF',status:'A vencer',consulta:'2024-01-22'};
  }
  const portal={consulta:'2024-01-22',encerrados:['9000'],semGD:['8000'],faturas:[
    fatura('3000',100,0,[1000,1200,1400],851.2),
    fatura('4000',50,5800,[1100,1050,1000],56),
    fatura('8000',100,0,[60,40,50],112),
    fatura('9000',30,0,[350,320,410],459.2)
  ]};
  return {dados,portal};
}

test('A última fatura com saldo zero prevalece sobre a reserva anterior e cada consumo entra uma só vez',()=>{
  const {dados,portal}=carteira(),antes=structuredClone({dados,portal});
  const r=M.rateioMensal(dados,mes,portal);
  assert.equal(r.estado,'redistribuir');
  assert.deepEqual([...r.contas.map(c=>c.uc)].sort(),['3000','4000']);
  const destino=porUC(r,'3000'),origem=porUC(r,'4000');
  assert.deepEqual([destino.saldo,destino.consumo,destino.demanda,destino.atual],[0,1200,1100,700]);
  assert.deepEqual([origem.saldo,origem.consumo,origem.demanda,origem.atual],[5800,1050,1000,800]);
  assert.equal(origem.apos,5800+640-1000);
  assert.equal(destino.apos,0);
  assert.ok(origem.cobertura>2);
  assert.deepEqual({dados,portal},antes);
});

test('A proposta preserva vínculos, soma 100% em cada usina e conserva o excedente em cada cenário',()=>{
  const {dados,portal}=carteira(),r=M.rateioMensal(dados,mes,portal);
  assert.deepEqual({...r.cotas},{'1000/3000':100,'2000/3000':60,'2000/4000':40});
  assert.equal(porUC(r,'3000').proposta,1100);
  assert.equal(porUC(r,'4000').proposta,400);
  for(const m of meses){
    const p=M.periodo(dados,m),s=M.simular(p,r.cotas);
    assert.equal(s.erro,undefined);
    assert.equal(M.somar(s.contas,'previsto'),p.transferido);
    assert.equal(M.somar(s.contas,'delta'),0);
  }
});

test('A economia usa três cenários independentes e limita a redução à cobrança acima do mínimo',()=>{
  const {dados,portal}=carteira(),r=M.rateioMensal(dados,mes,portal);
  // No primeiro mês a sugestão acrescenta 640 kWh, mas só faltavam 180.
  const valores=Object.fromEntries(r.cenarios.map(c=>[c.mes,centavos(c.economia)]));
  assert.equal(r.cenarios.length,3);
  assert.deepEqual(valores,{'2023-11':20160,'2023-12':26880,'2024-01':35840});
  assert.equal(centavos(r.economia),27627);
});

test('Sem tarifa da beneficiária em falta, o ganho em kWh não vira economia fictícia em reais',()=>{
  const {dados,portal}=carteira();
  delete portal.faturas[0].tarifa;
  const r=M.rateioMensal(dados,mes,portal);
  assert.equal(r.economia,null);
  assert.ok(r.ganho>0);
  assert.ok(r.cenarios.every(c=>c.economia===null));
});

test('O simulador e o aviso mensal usam o mesmo saldo e o mesmo ciclo de espera',()=>{
  const {dados,portal}=carteira(),r=M.rateioMensal(dados,mes,portal);
  const reservas=M.reservas(dados,mes,r.cotas,portal);
  for(const c of r.contas){
    const s=reservas[c.uc];
    assert.equal(s.fatura,true);
    assert.equal(s.saldo,c.saldo);
    assert.equal(s.consumo,c.consumo);
    assert.equal(s.com,c.cobertura);
  }
});

test('A cota retida pela usina é preservada sem descontá-la duas vezes da energia transferida',()=>{
  const {dados,portal}=carteira();
  for(const g of dados.filter(g=>g.usina==='2000')){
    g.quota=20;
    g.contas[0].quota=16;
    g.contas[1].quota=64;
    g.geracao+=g.transferido/4;
    g.saldo=g.transferido/4;
  }
  const r=M.rateioMensal(dados,mes,portal);
  assert.deepEqual({...r.cotas},{'1000/3000':100,'2000/3000':48,'2000/4000':32});
  assert.equal(centavos(r.economia),27627);
});

test('Após a troca aparecer no extrato, o cálculo usa as novas cotas sem sugerir a troca outra vez',()=>{
  const {dados,portal}=carteira(),g=dados.at(-1);
  Object.assign(g.contas[0],{quota:60,recebido:480});
  Object.assign(g.contas[1],{quota:40,recebido:320});
  const r=M.rateioMensal(dados,mes,portal);
  assert.equal(r.estado,'manter');
  assert.equal(r.economia,0);
  assert.deepEqual({...r.cotas},{...M.base(M.periodo(dados,mes))});
});

test('Sem déficit nas beneficiárias, a proposta não movimenta créditos',()=>{
  const {dados,portal}=carteira();
  portal.faturas[0].saldo=5200;
  const r=M.rateioMensal(dados,mes,portal);
  assert.equal(r.estado,'manter');
  assert.deepEqual({...r.cotas},{...M.base(M.periodo(dados,mes))});
});

test('Sem reserva doadora, o alerta não promete economia com uma troca de percentuais',()=>{
  const {dados,portal}=carteira();
  portal.faturas[1].saldo=0;
  const r=M.rateioMensal(dados,mes,portal);
  assert.equal(r.estado,'acompanhar');
  assert.deepEqual({...r.cotas},{...M.base(M.periodo(dados,mes))});
});

for(const [nome,alterar] of [
  ['um ciclo sem a segunda usina',({dados})=>dados.splice(3,1)],
  ['fechamento parcial',({dados})=>{dados.at(-1).completo=false;}],
  ['novo ciclo em andamento',({dados})=>dados.push({...dados.at(-1),mes:'2024-02',completo:false})],
  ['cotas que não somam 100%',({dados})=>{dados.at(-1).contas[0].quota=21;}],
  ['créditos diferentes do total transferido',({dados})=>{dados.at(-1).contas[0].recebido+=2;}],
  ['divergência entre leituras da mesma beneficiária',({dados})=>{dados.at(-1).contas[0].saldo=75;}],
  ['falta de fatura da doadora',({portal})=>portal.faturas.splice(1,1)],
  ['fatura posterior ao extrato',({portal})=>portal.faturas.push({uc:'3000',mes:'2024-02',valor:80})],
  ['duas faturas com saldos divergentes',({portal})=>portal.faturas.push({...portal.faturas[0],saldo:300})],
  ['saldo ausente em vez de zero',({portal})=>{delete portal.faturas[0].saldo;}],
  ['histórico sem o mês intermediário',({portal})=>portal.faturas[0].consumos.splice(1,1)],
  ['conta encerrada ainda no rateio',({portal})=>portal.encerrados.push('4000')]
]){
  test('Recomendação suspensa com '+nome,()=>{
    const base=carteira();
    alterar(base);
    const r=M.rateioMensal(base.dados,mes,base.portal);
    assert.equal(r.estado,'pendente');
    assert.ok(r.motivos.length>0);
  });
}

test('Atraso de até um ciclo é aceito e dados mais antigos suspendem o aviso de troca',()=>{
  const {dados,portal}=carteira();
  assert.equal(M.rateioMensal(dados,mes,portal,'2024-02').estado,'redistribuir');
  const antigo=M.rateioMensal(dados,mes,portal,'2024-03');
  assert.equal(antigo.estado,'pendente');
  assert.ok(antigo.motivos.length>0);
});
