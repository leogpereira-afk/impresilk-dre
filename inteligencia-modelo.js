
/* Um evento por chave de origem. Valores em reais, soma em centavos. */
var SilkMetricas=(()=>{
  'use strict';
  const num=Number.isFinite, cents=x=>Math.round(x*100), round=x=>cents(x)/100;
  const sum=(xs,get=x=>x)=>xs.reduce((n,x)=>n+(num(get(x))?cents(get(x)):0),0)/100;
  const known=(xs,get=x=>x)=>xs.some(x=>num(get(x)))?sum(xs,get):null;
  const ratio=(a,b)=>num(a)&&b>0?a/b:null;
  const diff=(a,b)=>num(a)&&num(b)?round(a-b):null;
  const delta=(a,b)=>ratio(diff(a,b),b);
  const group=(xs,get)=>{
    const m=new Map();
    for(const x of xs){const k=get(x);if(!m.has(k))m.set(k,[]);m.get(k).push(x);}
    return m;
  };
  const uniq=(xs,get=x=>x)=>Array.from(new Map(xs.map(x=>[get(x),x])).values());
  const between=(d,p)=>!!d&&d>=p.de&&d<=p.ate;
  const month=d=>d?.slice(0,7), day=d=>new Date(d+'T00:00:00Z');
  const days=(a,b)=>Math.round((day(a)-day(b))/86400000);
  const iso=d=>d.toISOString().slice(0,10);
  const end=m=>iso(new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7),0)));
  function shift(d,n){
    const m=iso(new Date(Date.UTC(+d.slice(0,4),+d.slice(5,7)-1+n,1))).slice(0,7);
    return m+'-'+(d.slice(8)>end(m).slice(8)?end(m).slice(8):d.slice(8));
  }
  function months(p){
    const arr=[];
    for(let d=month(p.de)+'-01';d<=p.ate&&arr.length<120;d=shift(d,1))arr.push(month(d));
    return arr;
  }
  function dates(s,today){
    const ate=end(s.mes)<today?end(s.mes):today;
    let de=month(ate)+'-01';
    if(s.janela==='ano')de=ate.slice(0,4)+'-01-01';
    if(s.janela==='tri')de=shift(de,-((+de.slice(5,7)-1)%3));
    if(s.janela==='12')de=shift(de,-11);
    const p=s.janela==='livre'?{de:s.de,ate:s.ate>today?today:s.ate}:{de,ate};
    const n=s.comparar==='ano'||s.janela==='ano'?-12:s.janela==='tri'?-3:-months(p).length;
    const q=s.janela==='livre'&&s.comparar!=='ano'?
      {de:iso(new Date(+day(p.de)-(days(p.ate,p.de)+1)*86400000)),ate:iso(new Date(+day(p.de)-86400000))}:
      {de:shift(p.de,n),ate:p.ate===end(p.ate)?end(shift(p.ate,n)):shift(p.ate,n)};
    return [p,q];
  }
  function abc(xs,key='valor',a=.80,b=.95){
    const items=xs.slice().sort((x,y)=>(y[key]??-Infinity)-(x[key]??-Infinity)||String(x.id).localeCompare(String(y.id)));
    const total=sum(items,x=>Math.max(0,x[key]??0));
    let acc=0;
    return items.map((r,i)=>{
      const v=r[key],prev=ratio(acc,total);
      const classe=!num(v)?'Sem base':v<0?'Ajuste':v===0?'Zero':prev<a?'A':prev<b?'B':'C';
      if(v>0)acc=round(acc+v);
      return {...r,classe,pos:v>0?i+1:null,part:v>0?v/total:null,acum:v>0?acc/total:null};
    });
  }
  const code=(x,key)=>JSON.stringify([x.empresa||'',x[key]]);
  const confirmed=x=>x.id!=null&&x.cancelado!==true&&x.substituido!==true;
  const itensValidos=xs=>uniq(xs.filter(x=>!x.cancelado&&!x.substituido),x=>x.id==null?x:code(x,"id"));
  function vendas(xs){
    xs=itensValidos(xs);
    const eleg=xs.filter(x=>x.bruto>0&&num(x.desconto));
    const ok=xs.filter(x=>num(x.liquido)&&num(x.custo)&&num(x.variaveis)&&(num(x.comissao)||x.comissaoIncluida===true));
    const valor=known(xs,x=>x.liquido),bruto=known(eleg,x=>x.bruto),desconto=known(eleg,x=>x.desconto);
    const contribuicao=known(ok,x=>x.liquido-x.custo-x.variaveis-(x.comissaoIncluida?0:x.comissao));
    const base=known(ok,x=>x.liquido),positiva=sum(xs,x=>Math.max(0,x.liquido));
    const coberta=sum(ok,x=>Math.max(0,x.liquido));
    const qtd=group(xs,x=>code(x,'pedido')).size;
    return {valor,bruto,desconto,taxa:ratio(desconto,bruto),contribuicao,margem:ratio(contribuicao,base),
      cobertura:ratio(coberta,positiva),semCusto:round(positiva-coberta),faltam:xs.length-ok.length,
      elegiveis:eleg.length,pedidos:qtd,clientes:group(xs.filter(x=>x.clienteId!=null),x=>x.clienteId).size,
      ticket:ratio(valor,qtd),quantidade:xs.length&&xs.every(x=>x.unidade&&x.unidade===xs[0].unidade&&num(x.quantidade))?sum(xs,x=>x.quantidade):null};
  }
  function simular(xs,pp){
    // Ajustes sem desconto elegível continuam no total da venda, com ganho zero.
    const r=itensValidos(xs);
    const elegivel=x=>x.bruto>0&&num(x.desconto)&&x.desconto>=0&&num(x.liquido);
    const novos=r.map(x=>{
      if(!elegivel(x))return x;
      const ganho=round(Math.min(x.desconto,Math.max(0,x.bruto*pp/100)));
      return {...x,desconto:round(x.desconto-ganho),liquido:round(x.liquido+ganho),
        variaveis:num(x.variaveis)?round(x.variaveis+ganho*(x.taxaProporcional||0)):null};
    });
    const antes=vendas(r),depois=vendas(novos);
    return {antes,depois,ganho:diff(depois.valor,antes.valor),itens:r.filter(elegivel).length};
  }
  const faixas=['1 a 7','8 a 15','16 a 30','31 a 60','61 a 90','Acima de 90'];
  const faixa=d=>faixas[[7,15,30,60,90,Infinity].findIndex(n=>d<=n)];
  const baixas=(x,ate)=>uniq((x.pagamentos||[]).filter(b=>b.data&&b.data<=ate&&num(b.valor)&&!b.cancelado),b=>b.id??b);
  function carteira(xs,p,corte){
    xs=uniq(xs,x=>code(x,"id"));
    const titulos=[];
    for(const x of xs){
      if(!confirmed(x)||!num(x.valor))continue;
      const pg=baixas(x,p.ate),d=x.vencimento,adiantado=x.emissao>p.ate;
      if(adiantado&&!pg.length)continue;
      const total=sum(pg,b=>b.principal??b.valor);
      const reconstruido=round(Math.max(0,x.valor-total-(x.dataAbatimento>p.ate?0:x.abatimento||0)));
      const saldo=adiantado?null:p.ate===corte&&num(x.saldo)?x.saldo:x.historico===false||!x.emissao?null:reconstruido;
      const atraso=d?days(p.ate,d):null;
      // Pontualidade usa só o abatimento comprovado até o vencimento.
      // Desconto posterior não altera a obrigação original, nem conta como dinheiro recebido.
      const abatido=x.dataAbatimento&&x.dataAbatimento<=d&&x.dataAbatimento<=p.ate&&x.abatimento>0?x.abatimento:0;
      const valorExigivel=round(Math.max(0,x.valor-abatido));
      const exigivel=!adiantado&&between(d,p)&&valorExigivel>0;
      const pontual=d?round(Math.max(0,Math.min(valorExigivel,sum(pg.filter(b=>b.data<=d),b=>b.principal??b.valor)))):null;
      const emAberto=saldo>0;
      const situacao=saldo==null?'A conferir':!emAberto?'Liquidado':!d?'Sem vencimento':atraso>0?'Vencido':atraso===0?'Vence hoje':'A vencer';
      titulos.push({...x,pg,exigivel,valorExigivel,saldo,pontual,atraso,situacao,faixa:situacao==='Vencido'?faixa(atraso):null});
    }
    const coorte=titulos.filter(t=>t.exigivel),exigido=sum(coorte,t=>t.valorExigivel),emDia=sum(coorte,t=>t.pontual);
    const abertos=titulos.filter(t=>t.saldo>0),vencidos=abertos.filter(t=>t.atraso>0);
    const disponivel=titulos.some(t=>t.saldo!=null);
    const saldo=disponivel?sum(abertos,t=>t.saldo):null,vencido=disponivel?sum(vencidos,t=>t.saldo):null;
    const pagamentos=titulos.flatMap(t=>t.pg.filter(b=>between(b.data,p)).map(b=>({...b,t})));
    const atrasados=pagamentos.filter(b=>b.t.vencimento&&b.t.vencimento<b.data);
    function prazo(xs,get,valor){
      const r=xs.filter(x=>num(get(x))&&get(x)>=0&&valor(x)>0);
      return ratio(sum(r,x=>get(x)*valor(x)),sum(r,valor));
    }
    return {titulos,exigido,emDia,pagamentos,vencido,saldo,hoje:sum(abertos.filter(t=>t.atraso===0),t=>t.saldo),
      futuro:sum(abertos.filter(t=>t.atraso<0),t=>t.saldo),vencidos,risco:ratio(vencido,saldo),
      recebido:known(pagamentos,b=>b.valor),tardio:sum(atrasados,b=>b.valor),
      pontual:ratio(emDia,exigido),pontualN:ratio(coorte.filter(t=>t.pontual===t.valorExigivel).length,coorte.length),
      coorte:coorte.length,resta:known(coorte,x=>x.saldo),inadimplentes:vencidos.length,
      atrasoMedio:prazo(atrasados,b=>days(b.data,b.t.vencimento),b=>b.principal??b.valor),
      concedido:prazo(coorte,t=>days(t.vencimento,t.emissao),t=>t.valor),efetivo:prazo(pagamentos,b=>days(b.data,b.t.emissao),b=>b.principal??b.valor)};
  }
  function despesas(xs,p,regime){
    const linhas=uniq(xs,x=>code(x,"id")).filter(confirmed).flatMap(t=>{
      if(regime==='competencia')return t.competencia&&month(t.competencia)>=month(p.de)&&month(t.competencia)<=month(p.ate)?
        [{...t,data:t.competencia}]:[];
      return baixas(t,p.ate).filter(b=>between(b.data,p)).map(b=>({...t,baixa:b.id,data:b.data,valor:b.valor}));
    });
    const por=tipo=>linhas.filter(x=>x.tipo===tipo);
    const sem=por('despesa'),pessoal=por('pessoal'),pendentes=por('pendente');
    const gastos=sum(sem,x=>x.valor),folha=sum(pessoal,x=>x.valor),pendente=sum(pendentes,x=>x.valor);
    return {linhas,sem,pessoal,pendentes,gastos,folha,pendente,total:round(gastos+folha+pendente)};
  }
  function extrato(rh,ids,p){
    const linhas=uniq(rh.pagamentos.filter(x=>ids.has(x.pessoaId)&&between(x.data,x.tipo==="pendente"&&p.fimPendencias?{de:p.de,ate:p.fimPendencias}:p)&&!x.cancelado),
      x=>code(x,'id')).sort((a,b)=>b.data.localeCompare(a.data));
    const custos=(rh.custos||[]).filter(x=>ids.has(x.pessoaId)&&x.mes>=month(p.de)&&x.mes<=month(p.ate));
    const diretos=linhas.filter(x=>['folha','outros','estorno'].includes(x.tipo));
    const reverte=x=>x.tipo==='estorno'?-Math.abs(x.valor):x.valor;
    const folha=sum(diretos.filter(x=>x.tipo==='folha'||x.tipo==='estorno'&&x.grupo!=='outros'),reverte);
    const outros=sum(diretos.filter(x=>x.tipo==='outros'||x.tipo==='estorno'&&x.grupo==='outros'),reverte);
    const pend=linhas.filter(x=>x.tipo==='pendente'),estornos=diretos.filter(x=>x.tipo==='estorno');
    return {linhas,diretos,folha,outros,pendente:known(pend,x=>x.valor),nPend:pend.length,
      pago:known(diretos,reverte),estornos:sum(estornos,x=>Math.abs(x.valor)),antes:sum(diretos.filter(x=>x.tipo!=='estorno'),x=>x.valor),
      custo:known(custos,x=>x.valor),custos,ultimo:diretos[0]?.data};
  }
  function comMovimento(x,view){
    if(view==='pessoas')
      return [x.pago,x.pend,x.custo,x.extras,x.anterior,x.os].some(v=>num(v)&&v!==0)||!!x.ultimo;
    return x.valor!==0||!!(x.vencido||x.pend||x.anterior||x.recebido||x.c?.saldo||x.classe==='Sem base');
  }
  return {between,month,days,iso,end,shift,dates,months,abc,vendas,simular,faixas,carteira,extrato,despesas,group,uniq,confirmed,code,sum,known,ratio,diff,delta,round,comMovimento};
})();
