// Referências mensais para conferência. Não combinar os totais do PCP e do fiscal.
// Apenas o resumo sai desta função, sem dados pessoais ou identificadores de O.S.
import {diaSP} from './recebiveis.mjs';

const empresas=['impresilk','universo'];
const inteiro=n=>Number.isSafeInteger(n)&&n>=0;
const dia=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&diaSP(d)===d;
const fimMes=mes=>new Date(Date.UTC(+mes.slice(0,4),+mes.slice(5),0)).toISOString().slice(0,10);
const falha=(avisos,texto)=>{avisos.push(texto);return null;};

function instante(em,agora){
  if(typeof em!=='string'||!dia(em.slice(0,10))||
    !/^[\d-]{10}[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d(?::?\d\d)?)$/.test(em))return null;
  const t=Date.parse(em.replace(' ','T').replace(/([+-]\d\d)$/,'$1:00'));
  return Number.isFinite(t)&&t<=agora.getTime()?t:null;
}

// Mesma data de corte para as duas empresas. Um total acumulado até outra
// data não pode ser rateado por dia nem descartado como se fosse zero.
function notas(rows,mes,agora,avisos){
  if(!rows)return falha(avisos,'Não foi possível consultar as notas fiscais.');
  const pares=rows.filter(r=>r?.mes===mes&&empresas.includes(r.empresa));
  if(pares.length!==2||new Set(pares.map(r=>r.empresa)).size!==2)
    return falha(avisos,'Fiscal pendente. É necessária uma apuração de cada empresa.');
  const ate=pares[0].ate;
  if(!dia(ate)||!ate.startsWith(mes)||pares[1].ate!==ate)
    return falha(avisos,'Cortes fiscais inválidos ou diferentes entre as empresas.');
  const instantes=pares.map(r=>instante(r.atualizado_em,agora));
  if(instantes.some(t=>t===null||diaSP(new Date(t).toISOString())<ate))
    return falha(avisos,'A data de atualização fiscal não confirma o corte informado.');
  const soma={};
  for(const campo of ['producao','revenda','servicos','outras','nfe','nfse','revisar','canceladas']){
    const vs=pares.map(r=>r.dados?.[campo]);
    if(!vs.every(inteiro)||!inteiro(vs[0]+vs[1]))
      return falha(avisos,'Apuração fiscal incompleta ou com valores inválidos.');
    soma[campo]=vs[0]+vs[1];
  }
  const {producao,revenda,servicos,outras,nfe,nfse,revisar,canceladas}=soma;
  const total=producao+revenda+servicos;
  if(!inteiro(total)||!inteiro(nfe+nfse))return falha(avisos,'Totais fiscais fora da faixa de cálculo.');
  if(revisar)avisos.push('Há notas para revisar. Confira as classificações fiscais.');
  const parcial=ate<fimMes(mes);
  if(parcial)avisos.push('Corte fiscal parcial. O restante do mês ainda depende de apuração.');
  return {producao:producao/100,revenda:revenda/100,produtos:(producao+revenda)/100,
    servicos:servicos/100,outras:outras/100,valor:total/100,quantidade:nfe+nfse,
    nfe,nfse,revisar,canceladas,ate,em:new Date(Math.min(...instantes)).toISOString(),parcial};
}

function entregues(rows,mes,agora,avisos,ocorrencias){
  if(!rows)return falha(avisos,'Não foi possível consultar o histórico de entregas.');
  const pacotes=rows.filter(r=>r?.chave==='entregues:'+mes);
  if(pacotes.length!==1)return falha(avisos,'Entregas sem carga única para o mês.');
  const p=pacotes[0].valor;
  if(!inteiro(p?.v)||p.v<2||!Array.isArray(p.os)||!p.os.length||
     (p.mes!==undefined&&p.mes!==mes)||(p.total!==undefined&&p.total!==p.os.length))
    return falha(avisos,'Pacote de entregas vazio, incompleto ou incompatível com o mês.');
  const t=instante(p.em,agora);
  if(t===null||diaSP(p.em)<mes+'-01')return falha(avisos,'Data da carga de entregas inválida.');
  const fim=fimMes(mes), ate=diaSP(p.em)<fim?diaSP(p.em):fim;
  let total=0;
  const vistos=new Set();
  for(const os of p.os){
    const numero=typeof os?.numero==='string'?os.numero.trim():inteiro(os?.numero)?String(os.numero):'';
    if(!numero||vistos.has(numero))return falha(avisos,'Entregas com O.S. repetida ou sem identificação.');
    if(!dia(os.data)||!os.data.startsWith(mes)||os.data>ate)
      return falha(avisos,'Há entregas sem data válida dentro do corte do mês.');
    // O PCP envia reais após descontos. Preserve a precisão de centavos
    // mesmo quando a subtração de dois decimais deixa um resíduo binário.
    const bruto=typeof os.valor==='number'?os.valor*100:NaN, centavos=Math.round(bruto);
    if(!inteiro(centavos)||Math.abs(bruto-centavos)>1e-6||!inteiro(total+centavos))
      return falha(avisos,'Há entregas sem valor monetário válido.');
    total+=centavos;
    vistos.add(numero);
  }
  for(const numero of vistos){
    if(!ocorrencias.has(numero))ocorrencias.set(numero,[]);
    ocorrencias.get(numero).push(mes);
  }
  avisos.push('O PCP informa entregas líquidas, sem identificar o CNPJ de cada O.S. O escopo por empresa depende de conferência.');
  if(ate<fim)avisos.push('Entregas com corte parcial pela data da carga do PCP.');
  return {valor:total/100,quantidade:vistos.size,ate,em:new Date(t).toISOString(),parcial:ate<fim,escopoComprovado:false};
}

async function leitura(consulta){
  try{
    const {data,error}=await consulta();
    return !error&&Array.isArray(data)?data:null;
  }catch{return null;}
}

export async function lerFontesCompetencia(sb,ano,agora=new Date()){
  if(!/^\d{4}$/.test(String(ano))||+ano<2000||!Number.isFinite(agora?.getTime?.()))
    throw new Error('Ano ou data da consulta inválidos.');
  const hoje=diaSP(agora.toISOString());
  const meses=Array.from({length:12},(_,i)=>ano+'-'+String(i+1).padStart(2,'0')).filter(m=>m<=hoje.slice(0,7));
  if(!meses.length)return {};
  const [pcp,fiscal]=await Promise.all([
    leitura(()=>sb.from('pcp_meta').select('chave,valor').in('chave',meses.map(m=>'entregues:'+m))),
    leitura(()=>sb.from('painel_fiscal_meses').select('empresa,mes,ate,dados,atualizado_em').in('empresa',empresas).in('mes',meses))
  ]);
  const dados={},ocorrencias=new Map();
  for(const mes of meses){
    const avisos=[];
    dados[mes]={entregas:entregues(pcp,mes,agora,avisos,ocorrencias),fiscal:notas(fiscal,mes,agora,avisos),avisos};
  }
  const conflitos=new Set();
  for(const lista of ocorrencias.values())if(lista.length>1)for(const m of lista)conflitos.add(m);
  for(const mes of conflitos)dados[mes].entregas=falha(dados[mes].avisos,'O.S. em mais de um mês. Revise as datas de entrega.');
  return dados;
}
