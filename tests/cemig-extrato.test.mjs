import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../cemig-extrato.js',import.meta.url),'utf8'),ctx);
const {extrair,mesclar}=ctx.CemigExtrato;
const cab=['Modalidade','Unidade Consumidora','Período','Quota','Posto Horário','Saldo Anterior',
  'Saldo Expirado','Consumo','Geração','Compensação','Transferido','Recebimento','Saldo Atual',
  'Quantidade Saldo a Expirar','Período Saldo a Expirar'];
function matriz(){
  const base=['Auto Consumo-Geradora','Conta de teste / 1111110011','10/2024','0,00000%','Fora Ponta/Geral',
    '40.00','0.00','150.00','600.00','100.00','500.00','0.00','40.00','8.25','07/2028'];
  const conta=(id,p,q)=>['Auto Consumo-Recebedora','Conta de teste / '+id,'10/2024',p,'Fora Ponta/Geral',
    13,0,300,0,230,0,q,12.22,0,null];
  return [[...cab],base,conta('1111110022','48,50000%','242.4999999999'),conta('1111110033','51,50000%','257.50')];
}

test('Organiza casos decimais, datas e saldos sem expor os números completos',()=>{
  const [lote]=extrair(matriz());
  assert.equal(lote.mes,'2024-10');
  assert.equal(lote.usina,'0011');
  assert.equal(lote.completo,true);
  assert.equal(lote.geracao,600);
  assert.equal(lote.expirar,8.25);
  assert.equal(lote.vencimento,'2028-07');
  assert.equal(lote.contas[0].uc,'0022');
  assert.equal(lote.contas[0].quota,48.5);
  assert.equal(lote.contas[0].recebido,242.5);
  assert.equal(lote.contas[0].vencimento,'');
  assert.doesNotMatch(JSON.stringify(lote),/111111|Conta de teste/);
});
test('Aceita cabeçalho reordenado, percentual numérico do Excel e formato brasileiro',()=>{
  const m=matriz();
  m[1][7]='1.514,11';m[2][3]=0.485;m[3][3]=0.515;
  const [lote]=extrair([['Relatório'],...m.map(r=>r.reverse())]);
  assert.equal(lote.completo,true);
  assert.equal(lote.consumo,1514.11);
  assert.equal(lote.contas[1].quota,51.5);
});
test('Recebedoras isoladas não viram usinas e repetições não inflam os totais',()=>{
  const m=matriz();
  assert.equal(extrair([cab,m[2],m[3]]).length,0);
  const lotes=extrair([...m,m[1],m[2],m[3]]);
  assert.equal(lotes[0].contas.length,2);
  assert.deepEqual(mesclar(lotes,extrair(m)),lotes);
});
test('Meses distintos ficam em ordem e uma recebedora pode ter duas origens',()=>{
  const m=matriz(),n=matriz();
  n[1][1]='Conta de teste / 1111110044';
  const linhas=m.slice(1).map(row=>row.with(2,'09/2024'));
  const a=extrair([...m,...linhas]),b=extrair(n);
  const lotes=mesclar(a,b);
  assert.equal(lotes.length,3);
  assert.equal(lotes[0].mes,'2024-09');
  assert.equal(lotes[1].usina,'0011');
  assert.equal(lotes[2].usina,'0044');
  assert.equal(lotes[2].contas[0].uc,lotes[1].contas[0].uc);
});
test('Uma geradora sem movimento, sem beneficiária esperada, com saldo ou rateio divergente fica parcial',()=>{
  for(const alterar of [
    m=>m.splice(3,1),m=>m[1][12]=41,m=>m[2][3]='44%',m=>m[2][11]=245,
    m=>{m[2][11]=250;m[3][11]=250;},
    m=>m.forEach((r,i)=>{if(i)r.fill('0',5,14);})
  ]){
    const m=matriz();alterar(m);
    assert.equal(extrair(m)[0].completo,false);
  }
});
test('Crédito retido e expiração entram na conciliação do saldo da geradora',()=>{
  const m=matriz();
  m[1][3]='40%';m[1][6]=10;m[1][10]=300;m[1][12]=230;
  m[2][3]='30%';m[3][3]='30%';m[2][11]=m[3][11]=150;
  assert.equal(extrair(m)[0].completo,true);
});
test('Bloqueia erros de forma, de modalidade e de identificação da usina sem divulgar dados',()=>{
  for(const alterar of [
    m=>m[0].pop(),m=>m[1][2]='13/2024',m=>m[1][4]='Ponta',m=>m[1][8]=null,
    m=>m[1][8]='a',m=>m[2][3]=Infinity,m=>m[2][3]='102%',m=>m[2][11]=-1,
    m=>m[3][2]='11/2024',m=>m[1][0]='Outra modalidade',m=>m[1][1]='',
    m=>m.push(m[1].with(1,'1111110044')),m=>m.push(m[2].with(11,812))
  ]){
    const m=matriz();alterar(m);
    assert.throws(()=>extrair(m),err=>!err.message.includes('111111'));
  }
});
test('Finais coincidentes de instalações diferentes não se misturam durante a importação',()=>{
  const m=matriz();
  m[3][1]='Outro / 4444440022';
  assert.throws(()=>extrair(m),/mesmo final/);
  const n=matriz();n[1][1]='Outro / 4444440011';
  assert.throws(()=>mesclar(extrair(matriz()),extrair(n)),/mesmo final/);
});
test('Reimportar mês parcial jamais substitui a versão conciliada',()=>{
  const m=matriz();m.pop();
  const parcial=extrair(m),fechado=extrair(matriz());
  assert.deepEqual(mesclar(fechado,parcial),fechado);
  assert.deepEqual(mesclar(parcial,fechado),fechado);
});
test('A leitura posterior da beneficiária completa as lacunas sem reabrir a distribuição',()=>{
  const m=matriz();
  m[2][7]=m[2][9]=0;
  const x=extrair(m),y=extrair(matriz());
  assert.equal(x[0].completo,true);
  assert.deepEqual(mesclar(x,y),y);
  assert.deepEqual(mesclar(y,x),y);
  assert.equal(x[0].contas[0].consumo,0);
});
test('Conflitos entre consolidados de geração, rateio ou consumo exigem conferência',()=>{
  for(const alterar of [
    m=>{m[1][8]=620;m[1][9]=120;},
    m=>{m[2][3]='50%';m[3][3]='50%';m[2][11]=m[3][11]=250;},
    m=>m[2][7]=320
  ]){
    const m=matriz();alterar(m);
    const b=extrair(m);assert.equal(b[0].completo,true);
    assert.throws(()=>mesclar(extrair(matriz()),b),/divergem/);
  }
});
