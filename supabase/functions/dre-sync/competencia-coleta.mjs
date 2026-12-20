// Apenas agregados por conta e mês. Não receber dados de títulos, pessoas ou baixas.
import {lerFontesCompetencia} from './fontes-competencia.mjs';
import {diaSP} from './recebiveis.mjs';

const colecao='competencia-gerencial';
const chaveMes=/^20\d{2}-(0[1-9]|1[0-2])$/;
const conta=/^2(?:\.\d{1,5}){1,9}$/;
const dia=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&diaSP(d)===d;
const campos=(obj,ks)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
    Object.keys(obj).length===ks.length&&ks.every(k=>Object.hasOwn(obj,k));
// Mesmas naturezas de scripts/erp_competencia.py. Alguns títulos do plano
// trazem nomes de sócios ou endereços. Proteger a leitura e a gravação.
const reservadas=[
  ['2.14.3.4','Investimento'],['2.14.3','Dívida'],['2.14','Movimentação de sócios'],
  ['2.5.1','Ocupação e utilidades'],['2.5.2','Ocupação e utilidades'],['2.5.3','Ocupação e utilidades'],
  ['2.4.5','Tributos e taxas'],['2.13.6.1','Dívida financeira']
];
function nomePublico(codigo,nome){
  const conta=reservadas.find(([raiz])=>codigo===raiz||codigo.startsWith(raiz+'.'));
  if(conta)return conta[1];
  return /\b(?:rua|avenida|bairro)\b/i.test(nome)?'Conta reservada':nome.trim();
}

export class ErroCompetencia extends Error{
  constructor(status,mensagem){super(mensagem);this.status=status;}
}
function invalido(){throw new ErroCompetencia(400,'Confira a janela, os meses e os agregados por conta.');}
function conflito(){throw new ErroCompetencia(409,'A competência já tem corte mais recente ou foi atualizada durante a coleta.');}
function indisponivel(){throw new ErroCompetencia(503,'Não foi possível confirmar a gravação da competência.');}

// O mês anterior integra a pesquisa para cobrir títulos lançados fora do período.
// Desde e até são os limites da pesquisa, não o primeiro e o último título do mês.
function validarMes(reg,hoje){
  if(!campos(reg,['mes','desde','ate','linhas']))invalido();
  const {mes,desde,ate,linhas}=reg;
  if(typeof mes!=='string'||!chaveMes.test(mes)||!dia(desde)||!dia(ate)||ate>hoje||
     !desde.endsWith('-01')||desde.slice(0,7)>=mes||ate.slice(0,7)<mes||
     !Array.isArray(linhas)||!linhas.length||linhas.length>3000)invalido();
  const vistos=new Set();
  let soma=0,titulos=0;
  const agregados=linhas.map(x=>{
    if(!campos(x,['codigo','origem','nome','n','centavos','pendente']))invalido();
    const {codigo,origem,nome,n,centavos,pendente}=x;
    if(typeof codigo!=='string'||!conta.test(codigo)||typeof origem!=='string'||
       ((origem===''||origem==='2')?codigo!=='2.99':!conta.test(origem))||
       !Number.isSafeInteger(n)||n<=0||!Number.isSafeInteger(centavos)||centavos<0||
       typeof pendente!=='boolean'||typeof nome!=='string'||nome.length>180||
       !nome.trim()||/[@<>\p{Cc}\p{Cf}]|\d(?:[ .()\/-]*\d){7}/u.test(nome))invalido();
    const descricao=nomePublico(codigo,nome);
    const chave=JSON.stringify([pendente,origem,descricao]);
    soma+=centavos;titulos+=n;
    if(vistos.has(chave)||!Number.isSafeInteger(soma)||!Number.isSafeInteger(titulos))invalido();
    vistos.add(chave);
    return {codigo,origem,nome:descricao,n,centavos,pendente};
  });
  return {mes,desde,ate,linhas:agregados};
}

export async function gravarCompetencia(sb,body,agora=new Date()){
  const meses=body?.meses;
  if(!Array.isArray(meses)||!meses.length||meses.length>13)invalido();
  const hoje=diaSP(agora.toISOString()),lote=meses.map(m=>validarMes(m,hoje));
  const ids=lote.map(r=>r.mes);
  if(new Set(ids).size!==ids.length||lote.some(r=>r.ate!==lote[0].ate||r.desde!==lote[0].desde))invalido();
  try{
    const {data,error}=await sb.from('dre_registros').select('id,ate:registro->>ate,atualizado_em')
      .eq('colecao',colecao).in('id',ids);
    if(error||!Array.isArray(data))indisponivel();
    const anteriores=new Map(data.map(r=>[r.id,r]));
    // Validar o lote inteiro antes de gravar. Cada mês tem comparação de versão
    // independente, impedindo que um coletor atrasado reverta o corte mais novo.
    for(const r of data)if(!dia(r.ate)||r.ate>lote[0].ate||!Number.isFinite(Date.parse(r.atualizado_em)))conflito();
    for(const registro of lote){
      const id=registro.mes, anterior=anteriores.get(id);
      const stamp=anterior?Math.max(+agora,Date.parse(anterior.atualizado_em)+1):+agora;
      const linha={colecao,id,registro,atualizado_em:new Date(stamp).toISOString()};
      const res=anterior?
        await sb.from('dre_registros').update(linha).eq('colecao',colecao).eq('id',id).eq('atualizado_em',anterior.atualizado_em).select('id'):
        await sb.from('dre_registros').insert(linha).select('id');
      if(res.error?.code==='23505'||(!res.error&&res.data?.length===0))conflito();
      if(res.error||res.data?.length!==1||res.data[0].id!==id)indisponivel();
    }
    return {ok:true,meses:ids};
  }catch(e){if(e instanceof ErroCompetencia)throw e;indisponivel();}
}

export async function consultarCompetencia(sb,ano,agora=new Date()){
  const hoje=diaSP(agora.toISOString());
  if(!['number','string'].includes(typeof ano)||!/^20\d\d$/.test(String(ano))||+ano>+hoje.slice(0,4))
    throw new ErroCompetencia(400,'Informe um ano válido até o atual.');
  const meses=await lerFontesCompetencia(sb,ano,agora);
  let linhas;
  try{
    const {data,error}=await sb.from('dre_registros').select('id,registro,atualizado_em')
      .eq('colecao',colecao).in('id',Object.keys(meses));
    if(!error&&Array.isArray(data))linhas=data;
  }catch{ /* As referências independentes do PCP e do fiscal continuam válidas. */ }
  for(const [mes,ref] of Object.entries(meses)){
    ref.gastos=null;
    if(!linhas){ref.avisos.push('A consulta de gastos por competência falhou.');continue;}
    const r=linhas.find(x=>x.id===mes);
    if(!r){ref.avisos.push('Ainda não há coleta de gastos para esta competência.');continue;}
    try{
      const registro=validarMes(r.registro,hoje);
      if(registro.mes!==mes||!Number.isFinite(Date.parse(r.atualizado_em)))invalido();
      ref.gastos={...registro,em:r.atualizado_em};
    }catch{ref.avisos.push('Agregados de gastos inconsistentes. Confira a coleta.');}
  }
  return {ok:true,versao:1,meses};
}
