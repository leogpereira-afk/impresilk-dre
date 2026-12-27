// Executar com cwd no diretório temporário financeiro/, após a coleta e a
// consolidação comercial. O diretório de entrada permanece disponível para o RH.
import fs from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {carregarModelo, conferir, corte, executar, id, inicio, json, lerConsulta,
  operacional, ordens, cancelado} from './interno.mjs'

const txt = s => String(s ?? '').trim().replace(/\s+/g,' ')
const seguro = (s,padrao='') => !txt(s) || /@|[<>]|(?:\d[.() /-]*){8,}|\b(?:rua|avenida|bairro)\b/i.test(txt(s)) ||
  txt(s).length > 180 ? padrao : txt(s)
const datas = v => /^20\d{2}-\d\d-\d\d/.test(v) ? v.slice(0,10) : null
const reais = c => c/100
function cent(v) {
  const n = Math.round(Number(v)*100)
  conferir(['number','string'].includes(typeof v) && txt(v) && Number.isSafeInteger(n), 'Valor monetário inválido.')
  return n
}

function titulos(lado, dia) {
  const linhas = new Map()
  for (const sufixo of ['', '-baixas', '-vencido', '-emissao']) {
    for (const t of lerConsulta(lado + sufixo + '.json', dia)) {
      const k = id(t.id)
      conferir(!linhas.has(k) || isDeepStrictEqual(linhas.get(k),t), 'Título alterado durante a coleta. Atualize o lote completo.')
      linhas.set(k,t)
    }
  }
  return [...linhas.values()].filter(t=>!cancelado(t)).sort((a,b)=>a.id-b.id)
}

function vinculos() {
  const indicados = new Map()
  for (const o of ordens()) {
    if (o.tipo === 'Parcial' || !id(o.cid) || !id(o.numero)) continue
    const k = id(o.cid) + '/' + id(o.numero)
    indicados.set(k, indicados.has(k) ? null : id(o.id))
  }
  return indicados
}

function financeiro(t, baixasVistas, data) {
  const valor=cent(t.valor_titulo), desconto=cent(t.valor_desconto), juros=cent(t.valor_juros), multa=cent(t.valor_multa)
  const saldoOriginal=cent(t.valor_saldo)
  const valorPago=cent(t.valor_pagamento)
  const baixas=t.pagamentos.slice().sort((a,b)=>a.data_pagamento.localeCompare(b.data_pagamento)||a.id-b.id)
  conferir(baixas.reduce((a,p)=>a+cent(p.valor),0)===valorPago, 'Baixas e valor pago do título divergentes.')
  const pago=t.status==='Pago'
  const saldo=pago?0:Math.max(0,saldoOriginal)
  // O ERP conserva o desconto no saldo bruto de títulos pagos. Esse resíduo
  // não deve reaparecer como cobrança. A baixa pode conter juros e multas.
  const principal=valor-(pago?desconto:0)
  const quitado=principal-saldo
  const temAcrescimo=valorPago>quitado
  const ambigua=baixas.length>1 && (temAcrescimo||juros||multa||desconto)
  const incoerente=pago?Math.abs(valorPago-principal-juros-multa)>0:Math.abs(valorPago-quitado)>0||(!saldo&&valor>0)
  let historico=!(ambigua||incoerente||principal<0||quitado<0||(!pago&&desconto>0))
  let restante=quitado
  const pagamentos=baixas.map(p=>{
    const codigo=id(p.id), dia=datas(p.data_pagamento)
    conferir(codigo && !baixasVistas.has(codigo), 'Baixa sem ID único.')
    baixasVistas.add(codigo)
    conferir(dia && dia<=data, 'Data da baixa ausente ou futura.')
    const v=cent(p.valor)
    if(v<0)historico=false
    const abatido=Math.min(v,Math.max(0,restante))
    restante-=abatido
    return {id:codigo,data:dia,valor:reais(v),principal:reais(abatido),conciliado:p.conciliado==='Sim'}
  })
  if(restante!==0)historico=false
  const vencimento=datas(t.data_vencimento),emissao=datas(t.data_despesa)
  if(!vencimento||!emissao||emissao>vencimento||pagamentos.some(p=>p.data<emissao))historico=false
  return {id:id(t.id),parcela:String(t.parcela),empresa:t.empresa,emissao,vencimento,
    valor:reais(valor),saldo:reais(saldo),principal:reais(principal),desconto:reais(desconto),
    abatimento:pago?reais(desconto):0,dataAbatimento:pago&&desconto?pagamentos.at(-1)?.data||null:null,
    multa:reais(multa),juros:reais(juros),status:t.status,pagamentos,historico,
    vencido:!!vencimento&&vencimento<data&&saldo>0,
    apurar:!!incoerente||!!ambigua||!vencimento||(!pago&&!!desconto),
    centro:seguro(t.centro_custo)}
}
function recebivel(t, ref, vinculo) {
  const clienteId=id(t.origem_id)
  const pedidos=/^\d+(?:-\d+)*$/.test(t.despesa)?[...new Set(String(t.despesa).split('-').map(id))]:[]
  const ordemId=pedidos.length===1&&clienteId ? vinculo.get(clienteId+'/'+pedidos[0])||'':''
  const nota=/^[1-9][0-9]{0,8}$/.test(String(t.numero_nota_fiscal))&&['NFe','NFSe'].includes(t.tipo_nota_fiscal)?t.tipo_nota_fiscal+' '+String(t.numero_nota_fiscal):null
  return {...ref,nota,clienteId,cliente:seguro(t.origem,'Cliente '+clienteId),pedido:ordemId?pedidos[0]:'',
    ordemId,pedidos,vinculo:ordemId?'confirmado':pedidos.length>1?'múltiplas OS':'a conferir'}
}
const protegidos=[
  ['2.14.3.4','Investimento'],['2.14.3','Dívida'],['2.14','Movimentação de sócios'],
  ['2.5.1','Ocupação e utilidades'],['2.5.2','Ocupação e utilidades'],['2.5.3','Ocupação e utilidades'],
  ['2.4.5','Tributos e taxas'],['2.13.6.1','Dívida financeira']
]
function aPagar(t, ref, {CodigosMubisys, DRESimples, grupos, rotulos}){
  const m=txt(t.plano_contas).match(/^(2(?:\.\d+)+)\.?\s*-\s*(.*)$/)
  const original=m?.[1]||'', raiz=original.split('.').slice(0,2).join('.')
  const reserva=raiz==='2.1'
  const bruto=original?CodigosMubisys.traduzir(original,m[2]):'2.99'
  const texto=txt(t.descricao+' '+t.despesa).toUpperCase()
  let conta=bruto
  if(/^2\.13\.5(?:\.|$)/.test(conta) && texto.includes('AGUARDANDO')&&texto.includes('CART'))conta='2.99'
  const nomeConta=protegidos.find(([r])=>conta===r||conta.startsWith(r+'.'))?.[1]||
      (conta==='2.99'?'Sem detalhamento':seguro(m?.[2],'Conta reservada'))
  const regra=DRESimples.classificar(conta,c=>c===conta?nomeConta:'')
  let linha=regra.linha
  const pessoa=t.origem_tipo!=='Fornecedor'
  // Comissões continuam na linha de custos variáveis da DRE. O tipo pessoal
  // mantém os dados individuais fora do relatório de despesas sem pessoal.
  if(reserva&&linha!=='variaveis')linha='pessoal'
  // No histórico, 2.12 também continha materiais de produção.
  if(raiz==='2.12'&&conta===original&&DRESimples.ehMarketing(nomeConta))linha='marketing'
  const operacionais=['ocupacao','administrativas','veiculos','marketing','taxas']
  const inconsistente=conta==='2.99'||(!reserva&&!!regra.conferir)||['fixasOutras','semDetalhamento'].includes(linha)
  const tipo=t.compoe_dre!=='Sim'?'outros':reserva||linha==='pessoal'?'pessoal':
    inconsistente||pessoa?'pendente':operacionais.includes(linha)?'despesa':'outros'
  const grupo=raiz ? grupos.get(raiz) || [raiz,rotulos.get(linha)].filter(Boolean).join(' · ') : 'A classificar'
  const referencia=String(t.competencia ?? '')
  const competencia=/^\d{4}(0[1-9]|1[0-2])$/.test(referencia)?referencia.slice(0,4)+'-'+referencia.slice(4)+'-01':null
  const ocultar=pessoa||reserva||tipo==='pessoal'||raiz==='2.11'
  const fornecedor=ocultar?'Identificação reservada':seguro(t.origem,'Fornecedor sem identificação')
  return {...ref,competencia,fornecedor,fornecedorId:ocultar?'':id(t.origem_id),
    conta,nomeConta,contaERP:original,grupo,tipo,linha,descricao:nomeConta,
    natureza:t.tipo,compoeDre:t.compoe_dre==='Sim',
    apurar:ref.apurar||tipo==='pendente',semCompetencia:!competencia}
}

// Os nomes oficiais, se fornecidos, vêm de um arquivo privado [código, título][].
// A classificação usa sempre o modelo da DRE, independentemente dos rótulos.
function catalogo() {
  const {CodigosMubisys,DRESimples} = carregarModelo('dre-modelo.js')
  const grupos = new Map()
  if (fs.existsSync('grupos.json')) {
    for (const [codigo,nome] of json('grupos.json')) {
      if (/^2\.\d+$/.test(codigo) && seguro(nome)) grupos.set(codigo,seguro(nome))
    }
  }
  const rotulos = new Map(DRESimples.LINHAS.map(l=>[l.id, l.nome.replace(/^\(.\) /,'')]))
  return {CodigosMubisys,DRESimples,grupos,rotulos}
}

executar(() => {
  const data = corte()
  const fim = (Number(data.slice(0,4))+1)+'-12-31'
  const plano = catalogo(), vinculo = vinculos()
  const entradas = new Set(), saidas = new Set()
  const rec = titulos('receber',data)
  const receber = rec.filter(operacional).map(t=>recebivel(t,financeiro(t,entradas,data),vinculo))
  const pagar = titulos('pagar',data).map(t=>aPagar(t,financeiro(t,saidas,data),plano))
  conferir(receber.length && pagar.length, 'A carga financeira não pode substituir os dados por uma posição vazia.')
  const resumo={data,desde:inicio,ateVencimento:fim,receber:receber.length,pagar:pagar.length,
    naoOperacionais:rec.length-receber.length,baixasRecebidas:entradas.size,baixasPagas:saidas.size,
    vinculoUnico:receber.filter(t=>t.ordemId).length,multiplas:receber.filter(t=>t.pedidos.length>1).length,
    semHistorico:receber.filter(t=>!t.historico).length,aConferir:receber.filter(t=>t.apurar).length,
    grupos:Object.fromEntries(['despesa','pendente','pessoal','outros'].map(tipo=>[tipo,pagar.filter(t=>t.tipo===tipo).length]))}
  const dados = {data,fonte:'Mubisys · contas a pagar e receber',notas:[
    'Baixas e emissões de 2026 em diante, vencimentos até '+fim.slice(0,4)+' e vencidos anteriores ainda em aberto.',
    'Recebíveis operacionais. As parcelas vinculadas a várias OS não foram rateadas.',
    'O saldo atual vem do ERP. Datas ou acréscimos inconsistentes limitam a reconstituição histórica.',
    'Adicionais da equipe preservados em pessoal. Pagamentos individuais fora desse grupo ficam a conferir.'
  ],resumo,receber,pagar}
  const tmp='dados.tmp-'+process.pid
  fs.writeFileSync(tmp,JSON.stringify(dados),{flag:'wx',mode:0o600})
  fs.renameSync(tmp,'dados.json')
  console.log('Financeiro · consolidação concluída.')
})
