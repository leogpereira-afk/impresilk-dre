/* Projeção mínima do cache PCP. Somente SELECT; nunca consulta nem escreve no ERP. */
const texto=(v,max=300)=>typeof v==='string'?v.slice(0,max):'';
const dataISO=v=>{const s=texto(v,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const d=new Date(s+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s?s:null;};
export function normalizarRetrabalhoPCP(row){
  const data=dataISO(row.dataRetrabalho);
  if(!data)return null;
  return {id:'pcp:'+String(row.id),pcpId:String(row.id),osNumero:texto(row.numero,80)||'Não informada',osId:null,empresa:'Empresa não informada no PCP',cliente:texto(row.cliente,200)||'Não informado',servico:texto(row.servico,200)||'Não informado',motivo:texto(row.causaRaiz)||texto(row.causa)||texto(row.problema)||'Não informado',data,status:texto(row.statusERP,100)||'Não informado',custoRegistrado:null,custoEstimado:null,contas:[],movimentosIds:[],incluidoDRE:false,fonte:'PCP · marcação da O.S.',atualizadoEm:row.atualizado_em||null};
}
export async function consultarRetrabalhos(sb,body){
  const de=dataISO(body.de),ate=dataISO(body.ate);
  if(!de||!ate||de>ate||(new Date(ate)-new Date(de))/86400000>366)throw new Error('Informe um intervalo válido de até um ano.');
  const rows=[],seen=new Set();let semData=0,lidas=0,limitada=false;
  // Projeção explícita: telefones, documentos, endereços, equipe e fotos não saem do servidor.
  const campos='id,atualizado_em,numero:registro->>numero,cliente:registro->>cliente,servico:registro->>servico,causaRaiz:registro->>causaRaiz,causa:registro->>causa,problema:registro->>problema,dataRetrabalho:registro->>dataRetrabalho,statusERP:registro->>statusERP';
  for(let offset=0;offset<5000;offset+=250){
    const {data,error}=await sb.from('pcp_registros').select(campos).eq('colecao','os').eq('apagado',false).eq('registro->>retrabalho','true').order('id').range(offset,offset+249);
    if(error)throw new Error('Não foi possível consultar o cache de retrabalhos do PCP.');
    if(!Array.isArray(data))throw new Error('Resposta incompleta do cache PCP.');
    for(const row of data){
      if(seen.has(String(row.id))){limitada=true;continue;}seen.add(String(row.id));lidas++;
      const r=normalizarRetrabalhoPCP(row);if(!r){semData++;continue;}if(r.data>=de&&r.data<=ate)rows.push(r);
    }
    if(data.length<250)break;
    if(offset===4750)limitada=true;
  }
  return {ok:true,versao:1,fonte:'PCP · cache de O.S.',consultadoEm:new Date().toISOString(),periodo:{de,ate},itens:rows,cobertura:{completa:false,lidas,semData,limitada,custoDisponivel:false,historicoOcorrenciasCompleto:false},aviso:'Marcações de O.S. disponíveis no PCP. Custos, empresa financeira, contas e pagamentos ainda não estão vinculados. Uma marcação atual não comprova o histórico completo de ocorrências.'};
}
