// Controle de cobertura do financeiro e dos vínculos comerciais antes de publicar.
// Não imprimir valores, identificadores ou contagens operacionais no CI.
import {carregarModelo, conferir, corte, executar, id, inicio, json, lerConsulta,
  operacional, ordens, cancelado, diaValido} from './interno.mjs'

const cent = v => Math.round(100*v)
const soma = (rows,get) => rows.reduce((a,b)=>a+cent(get(b)),0)

function validarLado(d, lado, skus, pedidos) {
  const titulos = d[lado], ids = new Set(), idsBaixas = new Set(), trans = new Map()
  const lote = lerConsulta(lado+'-baixas.json',d.data)
    .filter(t => !cancelado(t) && (lado==='pagar' || operacional(t)))
  conferir(titulos.length && titulos.length===d.resumo[lado], 'Total de títulos não confere.')
  for (const t of titulos) {
    conferir(t.id && !ids.has(t.id),'Título duplicado.')
    ids.add(t.id)
    // O filtro de vencimentos já traz o próximo ano. Uma provisão a pagar
    // sem baixa fica na agenda. A data de emissão real continua intacta.
    const previsao=lado==='pagar' && t.status==='Pendente' && t.emissao>d.data &&
      diaValido(t.vencimento) && t.vencimento>=t.emissao && t.vencimento<=d.resumo.ateVencimento &&
      t.saldo>0 && !t.vencido && !t.pagamentos.length && !t.abatimento && cent(t.saldo)===cent(t.valor)
    conferir(diaValido(t.emissao) && (t.emissao<=d.data || previsao),'Emissão inválida.')
    conferir(diaValido(t.vencimento) || (!t.vencimento && t.apurar && !t.vencido),'Vencimento inválido.')
    conferir(t.saldo>=0,'Saldo negativo.')
    if (t.historico) {
      conferir(cent(t.valor)-cent(t.abatimento)-soma(t.pagamentos,b=>b.principal)===cent(t.saldo),'Saldo histórico inconsistente.')
    }
    if (t.status==='Pago') conferir(!t.saldo,'Saldo residual em título pago.')
    conferir(t.vencido===(t.saldo>0 && !!t.vencimento && t.vencimento<d.data),'Vencido inconsistente.')
    if (lado==='pagar') {
      if (t.competencia) conferir(diaValido(t.competencia),'Competência inválida.')
      if (/^2\.1(?:\.|$)/.test(t.contaERP)) conferir(t.tipo!=='despesa','Pessoal em despesa não pessoal.')
      if (t.tipo==='pessoal') {
        conferir(!t.fornecedorId && t.fornecedor==='Identificação reservada','Identidade individual na visão geral.')
      }
    } else if (t.ordemId) {
      const o=skus.get(t.ordemId), pedido=pedidos.get(t.ordemId)
      conferir(o && t.pedidos.length===1 && t.pedido===id(o.numero) && t.clienteId===id(o.cid),'Vínculo comercial incorreto.')
      conferir(pedido && t.pedido===id(pedido.pedido) && t.clienteId===id(pedido.clienteId),'Divergência entre o título e a ordem comercial.')
    } else {
      conferir(!t.pedido,'Pedido não confirmado.')
    }
    for (const b of t.pagamentos) {
      conferir(!idsBaixas.has(b.id) && b.id && diaValido(b.data) && b.data<=d.data,'Baixa inválida ou repetida.')
      idsBaixas.add(b.id)
      if (b.data>=inicio) trans.set(b.id,{titulo:t.id,dia:b.data,valor:cent(b.valor)})
    }
  }
  // A consulta independente por data de pagamento precisa coincidir baixa a
  // baixa. Somente comparar totais mensais esconderia compensações entre IDs.
  for (const t of lote) {
    for (const p of t.pagamentos) {
      const dia = p.data_pagamento.slice(0,10)
      if (dia<inicio) continue
      const k=id(p.id), b=trans.get(k)
      conferir(b && b.titulo===id(t.id) && b.dia===dia && b.valor===cent(p.valor),'Diferença entre a baixa e a consulta por pagamento.')
      trans.delete(k)
    }
  }
  conferir(!trans.size,'Baixas sem correspondência na consulta por pagamento.')
}

function validarModelo(d) {
  const M=carregarModelo('inteligencia-modelo.js').SilkMetricas
  const mensal=[]
  for (let de=inicio; de<=d.data; de=M.shift(de,1)) {
    const mes=de.slice(0,7)
    mensal.push({de,ate:mes===d.data.slice(0,7)?d.data:M.end(mes)})
  }
  const recebidos=d.receber.flatMap(t=>t.pagamentos)
  const pagos=d.pagar.filter(t=>t.tipo==='despesa').flatMap(t=>t.pagamentos)
  for (const periodo of [...mensal,{de:inicio,ate:d.data}]) {
    const r=M.carteira(d.receber,periodo,d.data)
    const e=M.despesas(d.pagar,periodo,'caixa')
    const noPeriodo=t=>M.between(t.data,periodo)
    conferir(soma(recebidos.filter(noPeriodo),b=>b.valor)===cent(r.recebido),'Carteira não confere com baixas de recebimento.')
    conferir(soma(pagos.filter(noPeriodo),b=>b.valor)===cent(e.gastos),'Despesas sem pessoal não conferem com as baixas.')
    if (periodo.ate===d.data) {
      conferir(soma(d.receber,t=>t.saldo)===cent(r.saldo),'Saldo da carteira diferente da origem.')
      conferir(soma(d.receber.filter(t=>t.vencido),t=>t.saldo)===cent(r.vencido),'Vencidos diferentes da origem.')
    }
  }
}

executar(() => {
  const d=json('dados.json'), comercial=json('../comercial/dados.json')
  conferir(d.data===corte() && comercial.data===d.data && d.resumo.desde===inicio,'Datas de corte divergentes.')
  const skus=new Map(ordens().map(o=>[id(o.id),o]))
  const pedidos=new Map(comercial.ordens.map(o=>[id(o.ordemId),o]))
  for (const lado of ['receber','pagar']) validarLado(d,lado,skus,pedidos)
  validarModelo(d)
  console.log('Financeiro · vínculos, baixas, saldos, acumulado e meses do painel conferidos.')
})
