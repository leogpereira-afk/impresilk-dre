/* Energia em kWh. Cada lote representa a relação de uma geradora com suas
   recebedoras em um único ciclo da Cemig. Não altera a escrituração da DRE. */
var CemigModelo=(()=>{
  'use strict';
  const cent=x=>Math.round(x*100);
  const somar=(a,k)=>a.reduce((s,t)=>s+cent(t[k]),0)/100;
  const unicos=a=>[...new Set(a)];
  const chaves=(dados,k)=>unicos(dados.map(t=>t[k])).sort();
  const meses=dados=>chaves(dados,'mes');
  const usinas=dados=>chaves(dados,'usina');
  const ant=(mes,n=1)=>new Date(Date.UTC(+mes.slice(0,4),+mes.slice(5)-1-n,1)).toISOString().slice(0,7);
  function periodo(dados,mes,usina=''){
    const ids=usina?[usina]:usinas(dados);
    const lotes=dados.filter(r=>r.mes===mes&&ids.includes(r.usina));
    const validos=lotes.filter(r=>r.completo);
    const faltam=ids.filter(id=>!validos.some(l=>l.usina===id));
    const completo=ids.length>0&&!faltam.length;
    const map=new Map();
    for(const l of validos){
      for(const c of l.contas){
        if(!map.has(c.uc))map.set(c.uc,[]);
        map.get(c.uc).push({...c,usina:l.usina});
      }
    }
    const contas=[...map].map(([uc,origens])=>{
      // Cada fonte repete a linha da própria UC. Só os créditos são aditivos.
      const item={uc,origens,recebido:somar(origens,'recebido')};
      for(const k of ['consumo','compensacao','saldo','anterior','expirar','vencimento']){
        const vs=unicos(origens.map(r=>r[k]));
        item[k]=vs.length===1?vs[0]:null;
      }
      item.leitura=item.consumo>0;
      item.conflito=['consumo','compensacao','saldo'].some(k=>item[k]===null);
      return item;
    }).sort((a,b)=>b.recebido-a.recebido||a.uc.localeCompare(b.uc));
    const p={mes,ids,validos,lotes,contas,faltam,completo};
    for(const k of ['geracao','transferido','compensacao'])p[k]=validos.length?somar(validos,k):null;
    p.consumo=completo&&validos.every(g=>Number.isFinite(g.consumo)&&g.consumo>=0)?somar(validos,'consumo'):null;
    return p;
  }
  function ultimo(dados,usina=''){
    const ms=meses(dados);
    return ms.slice().reverse().find(m=>periodo(dados,m,usina).completo)||ms.at(-1);
  }
  // O histórico de demanda deve usar os mesmos ciclos nas contas beneficiárias.
  function referencia(dados,p){
    if(!p.completo||!p.contas.length||p.contas.some(t=>t.conflito))return null;
    for(let n=0;n<5;n++){
      const fim=ant(p.mes,n),inicio=ant(fim);
      const a=periodo(dados,inicio),b=periodo(dados,fim);
      if(!a.completo||!b.completo)continue;
      const ucs={};
      for(const t of p.contas){
        const l=a.contas.find(x=>x.uc===t.uc),r=b.contas.find(x=>x.uc===t.uc);
        if(!l?.leitura||!r?.leitura||l.conflito||r.conflito)break;
        ucs[t.uc]={media:Math.round((cent(l.consumo)+cent(r.consumo))/2)/100,saldo:r.saldo};
      }
      if(Object.keys(ucs).length===p.contas.length)return {inicio,fim,ucs};
    }
    return null;
  }
  const chave=(u,c)=>u+'/'+c;
  const base=p=>Object.fromEntries(p.validos.flatMap(g=>g.contas.map(c=>[chave(g.usina,c.uc),c.quota])));
  const peso=v=>Math.round(v*1e5);
  function simular(p,cotas){
    if(!p.completo||!p.contas.length)return {erro:'Selecione um ciclo com todas as geradoras conferidas.'};
    const resultado=[];
    for(const g of p.validos){
      const alvos=g.contas.map(c=>({uc:c.uc,usina:g.usina,quota:cotas[chave(g.usina,c.uc)],antes:c.recebido}));
      if(alvos.some(t=>!Number.isFinite(t.quota)||t.quota<0||t.quota>100))return {erro:'Preencha os percentuais entre 0 e 100.'};
      const total=alvos.reduce((s,t)=>s+peso(t.quota),peso(g.quota));
      if(total!==peso(100))return {erro:'O rateio da usina •'+g.usina+' soma '+(total/1e5).toLocaleString('pt-BR',{maximumFractionDigits:5})+'%. Ajuste para 100%.'};
      const denom=peso(100)-peso(g.quota);
      if(denom===0&&g.transferido===0)continue;
      if(denom<=0||!alvos.length)return {erro:'Não há percentual disponível para rateio.'};
      // Transferido já exclui a parcela retida. Ratear centésimos por maior resto.
      let falta=cent(g.transferido);
      const originais=g.contas.every((c,i)=>peso(c.quota)===peso(alvos[i].quota));
      for(const t of alvos){
        const n=cent(g.transferido)*peso(t.quota);
        t.q=originais?cent(t.antes):Math.floor(n/denom);
        t.resto=n%denom;falta-=t.q;
      }
      if(falta<0||falta>alvos.length)return {erro:'Confira o excedente e os recebimentos na origem.'};
      alvos.sort((a,b)=>b.resto-a.resto||a.uc.localeCompare(b.uc));
      alvos.forEach((t,i)=>{t.recebido=(t.q+(i<falta?1:0))/100;resultado.push(t);});
    }
    return {linhas:resultado,contas:p.contas.map(t=>{
      const previsto=somar(resultado.filter(r=>r.uc===t.uc),'recebido');
      return {uc:t.uc,antes:t.recebido,previsto,delta:(cent(previsto)-cent(t.recebido))/100};
    })};
  }
  function sugerir(dados,p){
    const ref=referencia(dados,p),cotas=base(p),passos=[];
    if(!ref)return {ref,cotas,passos};
    // Cenário prudente de um mês. Não desloca saldo acumulado nem relaciona
    // novas UCs. O limite de 10 p.p. é só uma hipótese para o simulador.
    for(const g of p.validos.slice().sort((a,b)=>a.usina.localeCompare(b.usina))){
      if(!g.transferido||g.quota>0)continue;
      const atual=simular(p,cotas);
      if(atual.erro)break;
      const opcoes=g.contas.map(c=>{
        const u=ref.ucs[c.uc];
        const valor=atual.contas.find(r=>r.uc===c.uc).previsto;
        return {...c,folga:u.saldo+valor-u.media,reserva:u.saldo-u.media};
      }).sort((a,b)=>b.folga-a.folga);
      const origem=opcoes.find(t=>t.quota>0&&t.reserva>=0),destino=opcoes.at(-1);
      if(!origem||!destino||destino.folga>=0||origem.uc===destino.uc)continue;
      const pontos=Math.floor(Math.min(10,origem.quota,100*(-destino.folga)/g.transferido,100*origem.folga/g.transferido));
      if(pontos<=0)continue;
      const de=chave(g.usina,origem.uc),para=chave(g.usina,destino.uc);
      cotas[de]=(peso(cotas[de])-peso(pontos))/1e5;
      cotas[para]=(peso(cotas[para])+peso(pontos))/1e5;
      passos.push({usina:g.usina,de:origem.uc,para:destino.uc,pontos});
    }
    return {ref,cotas,passos};
  }
  // Duração indicativa. Não se somam saldos entre origens ou competências.
  // A UC pode ter saldo positivo publicado antes da leitura do seu consumo.
  function reservas(dados,mes,cotas){
    const mesesHist=Array.from({length:7},(_,i)=>periodo(dados,ant(mes,i)));
    const p=mesesHist[0],q=cotas||base(p),res={};
    const fonte=mesesHist.slice(0,3);
    const ok=fonte.every(t=>t.completo)&&!simular(p,q).erro;
    const media=(a,k)=>Math.round(somar(a,k)*100/a.length)/100;
    const cobertura=(saldo,ritmo)=>saldo==null||ritmo==null?null:saldo===0?0:ritmo<=0?Infinity:saldo/ritmo;
    for(const uc of [...p.ids,...p.contas.map(c=>c.uc)]){
      const usina=p.ids.includes(uc);
      const hist=mesesHist.map(t=>{const l=usina?t.validos.find(x=>x.usina===uc):t.contas.find(x=>x.uc===uc);return l&&{...l,mes:t.mes};});
      const atual=hist[0],pendente=!atual?.consumo&&!usina;
      const util=l=>l&&!l.conflito&&l.consumo>0;
      const ultimo=hist.find(util);
      const l=atual?.conflito?null:(usina||atual?.consumo>0||atual?.saldo>0?atual:ultimo);
      const provisorio=!!(pendente&&atual?.saldo>0&&!atual?.conflito);
      const saldo=l?.saldo??null;
      const inicio=hist.findIndex(util),ref=hist.slice(inicio,inicio+3);
      const medido=inicio>=0&&inicio<=1&&ref.length===3&&ref.every(util);
      const consumo=medido?media(ref,'consumo'):null;
      let entrada=null,demanda=consumo;
      if(usina&&hist.slice(0,3).every(Boolean)){
        const a=hist.slice(0,3);
        entrada=media(a.map(t=>({livre:t.geracao-t.transferido})),'livre');
        demanda=media(a,'compensacao');
      }else if(!usina&&ok){
        // Projeta com as cotas escolhidas e com o excedente real das três
        // competências mais recentes. Preserva o percentual retido na geradora.
        entrada=Math.round(100*p.validos.reduce((s,g)=>{
          const taxa=q[chave(g.usina,uc)];
          if(!taxa||g.quota===100)return s;
          const a=fonte.map(t=>t.validos.find(x=>x.usina===g.usina));
          return s+somar(a,'transferido')/3*taxa/(100-g.quota);
        },0))/100;
      }
      const ritmo=entrada==null||!medido?null:Math.round((demanda-entrada)*100)/100;
      const sem=cobertura(saldo,consumo),com=cobertura(saldo,ritmo);
      res[uc]={uc,usina,pendente,provisorio,conflito:!!atual?.conflito,mes:l?.mes,saldo,ultimo:ultimo?.saldo,mesUltimo:ultimo?.mes,
        expirar:l?.expirar,vencimento:l?.vencimento,consumo,entrada,demanda,ritmo,sem,com,
        inicio:medido?ref[2].mes:null,fim:medido?ref[0].mes:null,hist:hist.slice(0,6).filter(Boolean)};
    }
    return res;
  }
  // Compara a mesma carteira nos dois anos. Uma medição avulsa só completa
  // lacunas de geração e nunca entra no cálculo dos saldos ou do rateio.
  function compararAnos(dados,mes,filtro='',historico=[]){
    const ano=mes.slice(0,4),anterior=String(Number(ano)-1);
    const ids=filtro?[filtro]:usinas(dados.length?dados:historico);
    function indexar(lista){
      const valores=new Map();
      for(const {usina,mes,geracao} of lista){
        if(!Number.isFinite(geracao)||geracao<0)continue;
        const id=chave(usina,mes),v=cent(geracao);
        // Duas leituras incompatíveis da mesma fonte não dão uma soma confiável.
        valores.set(id,valores.has(id)&&valores.get(id)!==v?null:v);
      }
      return valores;
    }
    const lotes=indexar(dados.filter(l=>l.completo)),avulsas=indexar(historico);
    function total(m){
      if(!ids.length)return null;
      let soma=0;
      for(const id of ids){
        const k=chave(id,m),v=lotes.has(k)?lotes.get(k):avulsas.get(k);
        if(v==null)return null;
        soma+=v;
      }
      return soma/100;
    }
    function comparar(atual,base){
      const d=atual==null||base==null?null:cent(atual)-cent(base);
      return {atual,base,delta:d==null?null:d/100,variacao:d==null||!base?null:100*d/cent(base)};
    }
    const linhas=Array.from({length:Number(mes.slice(5))},(_,i)=>{
      const mm=String(i+1).padStart(2,'0'),m=ano+'-'+mm;
      return {mes:m,...comparar(total(m),total(anterior+'-'+mm))};
    });
    const pares=linhas.filter(l=>l.delta!==null),n=pares.length;
    return {ano,anterior,linhas,n,...comparar(n?somar(pares,'atual'):null,n?somar(pares,'base'):null)};
  }
  // Base móvel da própria instalação, sem incluir o mês sob avaliação.
  function desempenho(dados,mes,usina){
    const hist=new Map(dados.filter(l=>l.usina===usina&&l.completo&&Number.isFinite(l.geracao)).map(l=>[l.mes,l.geracao]));
    function comparar(m){
      const periodo=Array.from({length:12},(_,i)=>hist.get(ant(m,i+1))).filter(Number.isFinite);
      const n=periodo.length,g=hist.get(m)??null;
      const total=periodo.reduce((a,b)=>a+cent(b),0);
      const media=n>=3?total/100/n:null;
      const dif=g===null||!n||media===null?null:(cent(g)*n-total)/(100*n);
      const variacao=dif===null||media===0?null:100*dif/media;
      return {n,media,atual:g,diferenca:dif,variacao};
    }
    const r=comparar(mes);
    let seguidos=0;
    while(seguidos<hist.size&&comparar(ant(mes,seguidos)).variacao<0)seguidos++;
    const nivel=r.atual===null?'pendente':r.atual===0?'zerada':r.variacao===null?'insuficiente':
      r.variacao<=-15||seguidos>=2?'revisar':r.variacao<0?'abaixo':'normal';
    return {...r,mes,usina,anterior:hist.get(ant(mes))??null,homologo:hist.get(ant(mes,12))??null,seguidos,nivel};
  }
  // Equivalência em tarifa convencional da Cemig-D, B1 normal/B3, bandeira
  // verde, sem tributos. Referência no primeiro dia do mês (R$/kWh).
  // REH 2877/3040, 3046, 3202, 3328, 3459 e 3589. Sem extrapolar a vigência.
  function tarifa(m){
    if(m<'2022-01'||m>'2027-05')return null;
    return m<'2022-07'?0.61805:m<'2023-06'?0.65313:m<'2024-06'?0.74906:
      m<'2025-06'?0.79969:m<'2026-06'?0.85858:0.90329;
  }
  const valorKWh=(kwh,taxa)=>kwh==null||taxa==null?null:Math.round(cent(kwh)*Math.round(taxa*1e5)/1e5)/100;
  function valorGeracao(dados,mes,filtro='',medicoes=[],investimentos={}){
    const ids=filtro?[filtro]:usinas(dados);
    const disponivel=v=>Number.isFinite(v)&&v>=0;
    const porId=ids.map(usina=>{
      const linhas=Array.from({length:60},(_,n)=>{
        const m=ant(mes,n),taxa=tarifa(m);
        const lotes=dados.filter(g=>g.usina===usina&&g.mes===m&&g.completo);
        const faturas=medicoes.filter(f=>f.usina===usina&&f.mes===m);
        const valores=unicos([...lotes,...faturas].filter(f=>disponivel(f.geracao)).map(f=>cent(f.geracao)));
        const conflito=valores.length>1;
        const geracao=valores.length===1?valores[0]/100:null;
        const credito=unicos(faturas.filter(f=>disponivel(f.credito)).map(f=>cent(f.credito)));
        // Uma medição por usina e ciclo. Crédito em fatura é informação à parte.
        const valor=valorKWh(geracao,taxa);
        return {mes:m,usina,geracao,taxa,valor,conflito,credito:!conflito&&credito.length===1?credito[0]/100:null};
      });
      const validas=linhas.filter(l=>l.valor!=null);
      const valor=validas.length?somar(validas,'valor'):null;
      const aporte=disponivel(investimentos[usina])&&investimentos[usina]>0?investimentos[usina]:null;
      const ano=linhas.slice(0,12);
      const referencia12=ano.every(l=>l.valor!=null)?somar(ano,'valor'):null;
      return {usina,linhas,valor,aporte,n:validas.length,referencia12,
        proporcao:aporte&&valor!=null?100*valor/aporte:null,
        anos:aporte&&referencia12>0?aporte/referencia12:null};
    });
    const juntar=(lista,k)=>lista.length&&lista.every(t=>t[k]!=null)?somar(lista,k):null;
    const linhas=Array.from({length:60},(_,i)=>{
      const partes=porId.map(u=>u.linhas[i]);
      return {mes:ant(mes,i),partes,taxa:tarifa(ant(mes,i)),geracao:juntar(partes,'geracao'),valor:juntar(partes,'valor'),credito:juntar(partes,'credito')};
    });
    const validas=linhas.filter(l=>l.valor!=null);
    const valor=validas.length?somar(validas,'valor'):null;
    const aporte=juntar(porId,'aporte'),referencia12=juntar(porId,'referencia12');
    return {porId,linhas,valor,aporte,referencia12,n:validas.length,
      proporcao:aporte&&valor!=null?100*valor/aporte:null,
      anos:aporte&&referencia12>0?aporte/referencia12:null};
  }
  // Consumo do medidor é retirada da rede. Compensação local pode usar
  // créditos antigos. O transferido vem sempre do extrato fechado.
  function consumoGeradoras(dados,mes,filtro='',leituras=[]){
    const ids=filtro?[filtro]:usinas(dados);
    const campos=['consumo','geracao','compensacao','transferido','movSaldo'];
    const diferenca=(a,b)=>a==null||b==null?null:(cent(a)-cent(b))/100;
    const somarCompletos=(lista,k)=>lista.length&&lista.every(l=>Number.isFinite(l[k]))?somar(lista,k):null;
    const agregar=lista=>Object.fromEntries(campos.map(k=>[k,somarCompletos(lista,k)]));
    const taxa=tarifa(mes);
    function comparar(atual,base,comValor=true){
      const delta=diferenca(atual,base);
      const resultado={atual,base,delta,percentual:delta==null||!base?null:100*cent(delta)/cent(base)};
      if(comValor)resultado.reais=delta==null||taxa==null?null:Math.sign(delta)*valorKWh(Math.abs(delta),taxa);
      return resultado;
    }
    const mapa=new Map();
    for(const l of [...dados.filter(g=>g.completo),...leituras]){
      const key=chave(l.usina,l.mes);
      if(!mapa.has(key))mapa.set(key,[]);
      mapa.get(key).push(l);
    }
    function linha(usina,m){
      const itens=mapa.get(chave(usina,m))||[];
      let conflito=false;
      function obter(k,soGD=false){
        const vals=unicos(itens.filter(l=>(!soGD||l.completo)&&Number.isFinite(l[k])&&l[k]>=0).map(l=>cent(l[k])));
        if(vals.length>1)conflito=true;
        return vals.length===1?vals[0]/100:null;
      }
      const consumo=obter('consumo'),geracao=obter('geracao'),compensacao=obter('compensacao');
      const transferido=obter('transferido',true),movSaldo=diferenca(obter('anterior',true),obter('saldo',true));
      const dias=obter('dias');
      return {usina,mes:m,consumo,geracao,compensacao,transferido,movSaldo,dias,conflito,
        semCompensacao:diferenca(consumo,compensacao)};
    }
    const porUsina=ids.map(usina=>{
      const linhas=Array.from({length:60},(_,i)=>linha(usina,ant(mes,i)));
      const atual=linhas[0],hist=linhas.slice(1,13).filter(l=>l.consumo!=null);
      const media=hist.length>=3?Math.round(cent(somar(hist,'consumo'))/hist.length)/100:null;
      return {usina,linhas,atual,n:hist.length,media:comparar(atual.consumo,media),
        anterior:comparar(atual.consumo,linhas[1].consumo),homologo:comparar(atual.consumo,linhas[12].consumo)};
    });
    // Mesmo conjunto de usinas, mesmos meses dos dois anos. As grandezas
    // sem base completa ficam vazias, mesmo se houver consumo em uma fatura.
    const pares=[];
    for(let i=Number(mes.slice(5))-1;i>=0;i--){
      if(porUsina.length&&porUsina.every(u=>u.linhas[i].consumo!=null&&u.linhas[i+12].consumo!=null))pares.push(i);
    }
    function resumo(lista,indices=pares){
      const intervalo=n=>agregar(indices.flatMap(i=>lista.map(u=>u.linhas[i+n])));
      const a=intervalo(0),b=intervalo(12);
      return Object.fromEntries(campos.map(k=>[k,comparar(a[k],b[k])]));
    }
    for(const u of porUsina)u.comparativo=resumo([u]);
    // A leitura de consumo isolada não explica o rateio. Só comparar os
    // fluxos quando a carteira inteira tem os dois ciclos completos.
    const ciclos=pares.filter(i=>porUsina.every(u=>campos.every(k=>
      u.linhas[i][k]!=null&&u.linhas[i+12][k]!=null)));
    const ponte={meses:ciclos.map(i=>ant(mes,i)),...resumo(porUsina,ciclos)};
    const serie=Array.from({length:12},(_,pos)=>{
      const i=11-pos,m=ant(mes,i),preco=tarifa(m);
      const linhas=porUsina.map(u=>u.linhas[i]),a=agregar(linhas),b=agregar(porUsina.map(u=>u.linhas[i+12]));
      // Mesmo arredondamento por usina da consulta de equivalência em reais.
      const valor=k=>somarCompletos(linhas.map(l=>({v:valorKWh(l[k],preco)})),'v');
      const variacoes=Object.fromEntries(campos.map(k=>[k,comparar(a[k],b[k],false)]));
      return {mes:m,...a,valorConsumo:valor('consumo'),valorInjecao:valor('geracao'),variacoes};
    });
    const atual=agregar(porUsina.map(u=>u.atual)),base=agregar(porUsina.map(u=>u.linhas[12]));
    return {mes,taxa,porUsina,atual,serie,ponte,homologo:comparar(atual.consumo,base.consumo),comparativo:resumo(porUsina),
      meses:pares.map(i=>ant(mes,i))};
  }
  // Agrupa pela referência da fatura, sem deslocar o valor para o vencimento
  // ou presumir quitação de uma conta em débito automático.
  function contasMensais(portal,mes,uc=''){
    const faturas=portal?.faturas||[],encerrados=new Set(portal?.encerrados||[]);
    const ucs=uc?[uc]:unicos([...faturas.map(f=>f.uc),...(portal?.semGD||[])]).filter(id=>!encerrados.has(id)).sort();
    const porConta=new Map();
    for(const f of faturas){
      if(!ucs.includes(f.uc)||!Number.isFinite(f.valor)||f.valor<0)continue;
      const id=chave(f.uc,f.mes),antes=porConta.get(id);
      // Valores conflitantes ficam fora do total até a conferência na origem.
      if(antes===null)continue;
      if(antes&&cent(antes.valor)!==cent(f.valor))porConta.set(id,null);
      else if(!antes||(f.consulta||'')>(antes.consulta||''))porConta.set(id,f);
      else if(f.consulta===antes.consulta&&antes.status!==f.status)porConta.set(id,{...antes,status:'A conferir'});
    }
    const ano=Array.from({length:12},(_,i)=>{
      const m=mes.slice(0,4)+'-'+String(i+1).padStart(2,'0');
      const linhas=ucs.map(id=>porConta.get(chave(id,m))).filter(Boolean);
      const soma=lista=>linhas.length?somar(lista,'valor'):null;
      return {mes:m,linhas,total:soma(linhas),pago:soma(linhas.filter(f=>f.status==='Pago')),
        automatico:soma(linhas.filter(f=>f.status==='Débito automático')),
        outros:soma(linhas.filter(f=>f.status!=='Pago'&&f.status!=='Débito automático'))};
    });
    return {ucs,ano,atual:ano[Number(mes.slice(5))-1]};
  }
  // O inversor deve cobrir o mesmo intervalo e a mesma instalação do medidor.
  function consumoDireto(linha,producao){
    if(!Number.isFinite(producao)||producao<0||linha.geracao==null||linha.consumo==null||
       linha.conflito||cent(producao)<cent(linha.geracao))return null;
    const direto=cent(producao)-cent(linha.geracao),taxa=tarifa(linha.mes);
    return {direto:direto/100,total:(direto+cent(linha.consumo))/100,
      valorDireto:taxa==null?null:Math.round(direto*Math.round(taxa*1e5)/1e5)/100};
  }
  return {contasMensais,consumoGeradoras,consumoDireto,valorGeracao,compararAnos,desempenho,reservas,meses,usinas,periodo,ultimo,referencia,base,sugerir,simular,chave,somar,ant};
})();
