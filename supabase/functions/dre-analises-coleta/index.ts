// Uso exclusivo da rotina de Análises em main. Sem CORS, sem entrada de URL ou SQL livre.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import { consultarCompetencia } from "../dre-sync/competencia-coleta.mjs";

const db=createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  {auth:{persistSession:false,autoRefreshToken:false}});
const repo='leogpereira-afk/impresilk-dre';
const issuer="https://token.actions.githubusercontent.com";
const chaves=createRemoteJWKSet(new URL(issuer+"/.well-known/jwks"));
const ref='refs/heads/main';
const arquivo=repo+'/.github/workflows/analises-diarias.yml@'+ref;
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(code:string,status=422)=>reply({erro:code},status);
async function autenticada(req:Request) {
  const tk=req.headers.get('x-token');
  if(!tk || (tk!==Deno.env.get('DRE_COLLECTOR_TOKEN')&&tk!==Deno.env.get('DRE_TOKEN')))return false;
  const token=req.headers.get('x-rotina');
  if(!token)return false;
  try {
    const {payload:p}=await jwtVerify(token,chaves,{issuer,audience:'impresilk-dre-analises',algorithms:['RS256'],maxTokenAge:'6m'});
    return p.repository_id==='1277163251' && p.repository===repo && p.ref===ref && p.workflow_ref===arquivo &&
      (!p.job_workflow_ref || p.job_workflow_ref===arquivo) && ['schedule','workflow_dispatch'].includes(String(p.event_name))
      && typeof p.exp==='number' && p.runner_environment==='github-hosted';
  } catch {return false;}
}
const dia=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const chavesOS='id tipo sequencial_ordem sequencial_orcamento status cliente_id cliente empresa data_aprovacao data_cadastro data_entregue data_faturamento data_cancelamento vendedor vendedor_id valor_total valor_desconto valor_margem valor_custo valor_comissao_interna valor_comissao_externa valor_fixo_rateado valor_tributos valor_materia_prima valor_terceiros valor_outros valor_processos_previstos valor_processos_realizados valor_frete';
const chavesFin='id empresa origem origem_id origem_tipo descricao despesa plano_contas status competencia data_pagamento data_vencimento valor_pagamento valor_titulo valor_saldo forma_pagamento tipo compoe_dre centro_custo numero_nota_fiscal tipo_nota_fiscal valor_desconto valor_multa valor_juros data_despesa parcela';
const selecionar=(r:any,campos:string)=>Object.fromEntries(campos.split(' ').filter(k=>k in r).map(k=>[k,r[k]]));
function item(x:any):any {
  const out=selecionar(x,'id item modelo modelo_id produto_id quantidade tipo sub_total valor_final valor_unitario valor_custo unidade unidade_medida status');
  if(x.itens_agrupados?.length)out.itens_agrupados=x.itens_agrupados.map(item);
  return out;
}
async function minimizar(x:any,os:boolean,sal:string) {
  if(os)return {...selecionar(x,chavesOS),itens:x.itens.map(item)};
  const o=selecionar(x,chavesFin);
  o.pagamentos=x.pagamentos.map((p:any)=>selecionar(p,'id data_pagamento valor conciliado tipo'));
  const doc=String(x.origem_cnpj||'').replace(/\D/g,'');
  if(doc.length===11){
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sal+doc));
    o.origem_chave=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
  }
  return o;
}
async function erp(b:any) {
  const key=Deno.env.get('MUBI_PUBLIC_KEY'),token=Deno.env.get('MUBI_TOKEN');
  if(!key || !token)return fail('configuracao',503);
  const os=b.recurso==='ordem-servico';
  const limite=String(Number(b.corte.slice(0,4))+2)+'-01-01';
  const valido=(d:string)=>/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  if(!['contas-pagar','contas-receber','ordem-servico'].includes(b.recurso) ||
     !Number.isInteger(b.page)||b.page<1||b.page>5000 || ![50,100,200,250,500].includes(b.n) ||
     !(os?['APROVACAO']:['EMISSAO','PAGAMENTO','VENCIMENTO']).includes(b.filtro) ||
     !valido(b.inicio)||!valido(b.fim)||b.fim<=b.inicio||b.fim>limite||
     (b.inicio<'2026-01-01'&&(b.filtro!=='VENCIMENTO'||b.fim>'2026-01-01')))return fail('janela');
  const q=new URLSearchParams({status:b.inicio<'2026-01-01'?'VENCIDO':'TODOS',filtrodata:b.filtro,
    datainicial:b.inicio,datafinal:b.fim,page:String(b.page),per_page:String(b.n)});
  const r=await fetch('https://api.mubisys.com/api/'+encodeURIComponent(key)+'/'+b.recurso+'?'+q,
    {headers:{'Access-Token':token,'Accept':'application/json'},redirect:'error',signal:AbortSignal.timeout(100000)});
  if(!r.ok){await r.body?.cancel();return reply({erp:r.status,aguardar:Number(r.headers.get('Retry-After'))||0});}
  const json=await r.json(),pg=json.pagination||json.meta;
  if(!Array.isArray(json.data)||!pg||pg.total==null||!pg.last_page)return fail('paginacao');
  return reply({rows:await Promise.all(json.data.map((x:any)=>minimizar(x,os,b.sal))),
    total:Number(pg.total),ultima:Number(pg.last_page),pagina:Number(pg.current_page||b.page)});
}
async function aceitar(b:any) {
  if(typeof b.pacote!=='string'||b.pacote.length>8500000)return fail('tamanho');
  const gz=Uint8Array.from(atob(b.pacote),v=>v.charCodeAt(0));
  const pacote=await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  const d=pacote.fonte;
  if(pacote.ok!==true||d?.data!==b.corte||d?.inicio!=='2026-01-01' || !d.rh?.pessoas?.length ||
    !d.financeiro?.receber?.length||!d.financeiro?.pagar?.length||!d.comercial?.itens?.length||
    !d.rhResumo?.meses?.length|| !d.adicional?.mapa || !d.meses?.[b.corte.slice(0,7)] ||
    [d.rh,d.comercial,d.financeiro].some(x=>x.data!==b.corte) ||
    !(Math.abs(Date.now()-Date.parse(d.atualizadoEm))<900000))return fail('incompleto');
  const {data,error}=await db.from('dre_analises_diarias').update({pacote:b.pacote,corte:b.corte,atualizado_em:d.atualizadoEm})
    .eq('id',true).or('atualizado_em.is.null,atualizado_em.lt.'+new Date(d.atualizadoEm).toISOString()).select('corte').maybeSingle();
  if(error||!data)return fail('gravacao',409);
  return reply({ok:true,corte:data.corte});
}
Deno.serve(async(req:Request)=>{
  if(req.method!=='POST'||!(await autenticada(req)))return fail('acesso',403);
  try {
    const b=await req.json();
    if(b.action==='relogio')return reply({corte:dia()});
    if(b.corte!==dia()||!/^[a-f0-9]{64}$/.test(b.sal))return fail('corte');
    if(b.action==='publicar')return await aceitar(b);
    if(b.action==='erp')return await erp(b);
    if(b.action==='competencia'&&Number.isInteger(b.ano)&&b.ano>=2026&&b.ano<=Number(b.corte.slice(0,4)))
      return reply(await consultarCompetencia(db,b.ano));
    if(b.action==='lote'){
      const {data,error}=await db.rpc('dre_analises_lote',{p_corte:b.corte,p_fonte:b.fonte,p_offset:b.offset,p_sal:b.sal});
      return error||!Array.isArray(data)?fail('lote',503):reply({rows:data});
    }
    return fail('acao',400);
  }catch{return fail('processamento',502);}
});
