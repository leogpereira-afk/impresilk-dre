// Casos sintéticos do lote diário. Nenhuma consulta de rede.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const corte = '2027-01-03'
const titulo = (id, extra={}) => ({
  id, empresa:'Impresilk C. V. Ltda', origem:'Parceiro de teste', origem_id:1,
  origem_tipo:'Fornecedor', tipo:'Receita operacional', compoe_dre:'Sim',
  valor_titulo:100, valor_pagamento:40, valor_saldo:60, valor_desconto:0, valor_juros:0, valor_multa:0,
  status:'Pendente', data_despesa:'2026-12-27', data_vencimento:'2027-01-02',
  parcela:1, despesa:'7', pagamentos:[{id,valor:40,data_pagamento:corte}],
  ...extra
})

function lote(t) {
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'dre-fin-'))
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  const cwd=path.join(base,'financeiro')
  fs.mkdirSync(cwd,{mode:0o700})
  fs.mkdirSync(path.join(base,'comercial'),{mode:0o700})
  const gravar=(nome,x)=>fs.writeFileSync(path.join(cwd,nome),JSON.stringify(x),{mode:0o600})
  const ler=nome=>JSON.parse(fs.readFileSync(path.join(cwd,nome),'utf8'))
  const consulta=(nome,data)=>gravar(nome+'.json',{data,total:data.length,recebidos:data.length,corte})
  const executar=(script,dia=corte,esperado=0)=>{
    const caminho=fileURLToPath(new URL('./'+script+'.mjs',import.meta.url))
    const r=spawnSync(process.execPath,[caminho],{cwd,env:{...process.env,DRE_CORTE:dia},encoding:'utf8'})
    assert.equal(r.status,esperado,r.stderr)
    return r.stderr
  }
  gravar('../comercial/os.ndjson',{id:2,cid:'1',numero:7,tipo:'Normal'})
  gravar('../comercial/dados.json',{data:corte,ordens:[{ordemId:'2',clienteId:'1',pedido:'7'}]})
  const contas={
    receber:[titulo(1),titulo(2,{origem_id:2}),titulo(3,{empresa:'Fora da operação'}),titulo(4,{status:'Cancelado'})],
    pagar:[titulo(1,{plano_contas:'2.1.14 - Adicionais',origem:'Nome protegido',origem_tipo:'Funcionário'}),
      titulo(2,{plano_contas:'2.12.1 - Anúncios'}),titulo(3,{plano_contas:''})]
  }
  for (const [lado,lista] of Object.entries(contas)) {
    for (const tipo of ['', '-baixas','-emissao']) consulta(lado+tipo,lista)
    consulta(lado+'-vencido',[])
  }
  return {gravar,ler,consulta,executar,...contas}
}

test('virada de ano, pagamento parcial, vínculo com OS, grupo pendente e segregação da folha',t=>{
  const {executar,ler}=lote(t)
  executar('coletar')
  executar('validar')
  const d=ler('dados.json')
  assert.equal(d.resumo.ateVencimento,'2028-12-31')
  assert.equal(d.receber.length,2)
  assert.equal(d.receber[0].pagamentos[0].principal,40)
  assert.equal(d.receber[0].saldo,60)
  assert.equal(d.receber[0].vencido,true)
  assert.equal(d.receber[0].ordemId,'2')
  assert.equal(d.receber[1].ordemId,'')
  assert.equal(d.pagar[0].tipo,'pessoal')
  assert.equal(d.pagar[1].tipo,'despesa')
  assert.equal(d.pagar[2].grupo,'A classificar')
  assert.equal(JSON.stringify(d).includes('Nome protegido'),false)
})

test('análises usam o código e o nome do plano da DRE e preservam o sigilo da equipe',t=>{
  const {consulta,executar,ler}=lote(t)
  const casos=[
    ['2.3.7','ISSQN por competência','2.4.8','impostosVendas','outros'],
    ['2.3.7','IOF em guias','2.4.7','despesasFinanceiras','outros'],
    ['2.10.2','Juros, multas e outras tarifas bancárias','2.13.2','despesasFinanceiras','outros'],
    ['2.10.6','IOF em extrato bancário','2.13.9','despesasFinanceiras','outros'],
    ['2.10.7','Pagamento de fatura de cartão','2.99.1','semDetalhamento','pendente'],
    ['2.10.8','Juros de empréstimos e financiamentos','2.13.10','despesasFinanceiras','outros'],
    ['2.13.4','Empréstimos com terceiros','2.17.2','dividas','outros'],
    ['2.13.4','Investimentos','2.16','investimentos','outros'],
    ['2.13.3.1','Parcelas de financiamento de máquinas','2.13.7.1.1','investimentos','outros'],
    ['2.2.5.4','Manutencao hidraulica predial','2.2.10.4','administrativas','despesa'],
    ['2.2.6','Devoluções e reembolsos a clientes','2.2.6','devolucoes','outros'],
    ['2.2.6','Mensalidades de associações','2.2.7','administrativas','despesa'],
    ['2.12.13','Doações','2.15.13','marketing','despesa'],
    ['2.12.1','Papel outdoor','2.12.1','variaveis','outros'],
    ['2.1.14.5','Comissão interna','2.1.26.5','variaveis','pessoal'],
    ['2.1.14.6','Bônus','2.1.26.6','pessoal','outros'],
  ]
  const contas=casos.map(([codigo,nome],i)=>titulo(i+1,{
    plano_contas:codigo+' - '+nome,
    ...(codigo==='2.1.14.5'?{origem:'Pessoa em teste',origem_tipo:'Funcionário'}:{}),
    ...(codigo==='2.1.14.6'?{origem:'Pessoa em teste',compoe_dre:'Não'}:{})
  }))
  for(const sufixo of ['', '-baixas','-emissao'])consulta('pagar'+sufixo,contas)
  executar('coletar')
  executar('validar')
  const {pagar}=ler('dados.json')
  assert.deepEqual(pagar.map(t=>[t.contaERP,t.conta,t.linha,t.tipo]),casos.map(([origem,,...resto])=>[origem,...resto]))
  assert.equal(pagar.at(-1).fornecedorId,'')
  assert.equal(JSON.stringify(pagar).includes('Pessoa em teste'),false)
})

test('catálogo privado altera apenas o nome da grande conta',t=>{
  const {executar,gravar,ler}=lote(t)
  executar('coletar')
  const anterior=ler('dados.json')
  gravar('grupos.json',[['2.12','Gastos comerciais']])
  executar('coletar')
  const atual=ler('dados.json')
  assert.equal(atual.pagar[1].grupo,'Gastos comerciais')
  anterior.pagar[1].grupo='Gastos comerciais'
  assert.deepEqual(atual,anterior)
})

test('corte divergente, paginação incompleta e título em alteração bloqueiam o lote',t=>{
  const {executar,gravar,consulta,pagar}=lote(t)
  executar('coletar','2027-01-04',1)
  gravar('pagar.json',{total:pagar.length+1,data:pagar})
  assert.match(executar('coletar',corte,1),/Paginação/)
  consulta('pagar',[{...pagar[0],status:'Cancelado'},...pagar.slice(1)])
  assert.match(executar('coletar',corte,1),/alterado/)
})

test('conciliação por ID rejeita baixas trocadas mesmo com totais mensais iguais',t=>{
  const {executar,gravar,ler}=lote(t)
  executar('coletar')
  const d=ler('dados.json')
  d.pagar[0].pagamentos[0].id='2'
  d.pagar[1].pagamentos[0].id='1'
  gravar('dados.json',d)
  assert.match(executar('validar',corte,1),/Diferença entre a baixa/)
})

test('grafias da Universo em consultas diferentes preservam o mesmo título',t=>{
  const {executar,ler,consulta}=lote(t)
  for (const tipo of ['', '-baixas','-emissao']) {
    consulta('pagar'+tipo,[titulo(31,{empresa:tipo ? 'Universo C. V. Ltda':'Universo C. V Ltda'}),
      titulo(32,{empresa:'Universo C. V. Ltda'}),titulo(33,{empresa:'Universo Holding'})])
  }
  executar('coletar')
  executar('validar')
  assert.equal(ler('dados.json').pagar.length,2)
})

test('previsão de despesa futura sem baixa não interrompe a validação do caixa', t=>{
  const {executar,ler,consulta,pagar}=lote(t)
  const prevista=titulo(9,{plano_contas:'2.4.4.1 - Compromisso',pagamentos:[],valor_pagamento:0,
    valor_saldo:100,data_despesa:'2027-02-01',data_vencimento:'2027-02-05'})
  consulta('pagar',[...pagar,prevista])
  executar('coletar')
  executar('validar')
  const compromisso=ler('dados.json').pagar.find(r=>r.id==='9')
  assert.equal(compromisso.saldo,100)
  assert.equal(compromisso.pagamentos.length,0)
  assert.equal(compromisso.vencido,false)
})
test('emissão futura com baixa ou vencimento anterior exige conferência',t=>{
  const {executar,consulta,pagar}=lote(t)
  for (const extra of [{},{pagamentos:[],valor_pagamento:0,valor_saldo:100,data_vencimento:'2027-01-10'}]){
    consulta('pagar',[...pagar,titulo(9,{data_despesa:'2027-02-01',data_vencimento:'2027-02-05',...extra})])
    executar('coletar')
    assert.match(executar('validar',corte,1),/Emissão inválida/)
  }
})
