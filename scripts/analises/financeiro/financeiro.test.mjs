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
