/* Extrato de saldo GD da Cemig. A única fonte do rateio por origem é o
   relatório da geradora. Os relatórios das recebedoras espelham as mesmas
   parcelas, inclusive quando uma conta recebe de mais de uma usina. */
var CemigExtrato=(()=>{
  'use strict';
  const colunas=['modalidade','unidade consumidora','periodo','quota','posto horario',
    'saldo anterior','saldo expirado','consumo','geracao','compensacao','transferido',
    'recebimento','saldo atual','quantidade saldo a expirar','periodo saldo a expirar'];
  const vazio=x=>x==null||String(x).trim()==='';
  const normal=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .trim().toLowerCase().replace(/\s+/g,' ');
  const erro=msg=>{throw new Error(msg);};
  const cent=n=>Math.round(n*100);
  const taxas=n=>Math.round(n*100000);
  const incompatibilidade=()=>erro('Duas instalações têm o mesmo final. Confira os extratos antes de consolidar.');

  // Apenas em memória, enquanto o lote existir. Nenhum identificador completo
  // acompanha a serialização da prévia, a exportação ou as mensagens de erro.
  const origens=new WeakMap();
  function verificar(ids,final,id){
    if(ids.has(final)&&ids.get(final)!==id)incompatibilidade();
    ids.set(final,id);
  }
  function unidade(campo,ids){
    const texto=String(campo??'').split('/').pop().trim();
    if(!/^[\d.\s-]+$/.test(texto))erro('Unidade consumidora inválida no extrato.');
    const id=texto.replace(/\D/g,'');
    if(id.length<4||id.length>18)erro('Número da instalação incompleto.');
    const final=id.slice(-4);
    verificar(ids,final,id);
    return final;
  }
  function periodo(campo){
    const partes=/^(0?[1-9]|1[0-2])\/(20\d{2})$/.exec(String(campo??'').trim());
    if(!partes)erro('Confira o período da Cemig. Use mês e ano no formato MM/AAAA.');
    return partes[2]+'-'+partes[1].padStart(2,'0');
  }
  function numero(campo,quota=false){
    // A exportação original usa ponto decimal nos kWh e vírgula na quota.
    let txt=String(campo??'').trim();
    if(quota)txt=txt.replace(/\s*%$/,'');
    if(txt.includes(','))txt=txt.replace(/^(\d{1,3}(?:\.\d{3})+),/,(_,i)=>i.replace(/\./g,'')+',').replace(',','.');
    if(!/^\d+(?:\.\d+)?$/.test(txt))erro('Confira os números do extrato. Há valor ausente ou inválido.');
    let n=Number(txt);
    if(quota&&typeof campo==='number'&&n<=1)n*=100;
    if(!Number.isFinite(n)||n>(quota?100:1e10))erro('Valor fora do intervalo aceito no extrato.');
    return quota?taxas(n)/100000:cent(n)/100;
  }
  function fechamento(g,contas){
    const cotas=contas.reduce((a,c)=>a+taxas(c.quota),taxas(g.quota));
    const recebido=contas.reduce((a,c)=>a+cent(c.recebido),0);
    const fim=cent(g.anterior)+cent(g.geracao)+cent(g.recebido)-cent(g.expirado)-cent(g.compensacao)-cent(g.transferido);
    // Comprovamos o fechamento da distribuição, não a leitura de consumo de
    // cada beneficiária. Elas podem fechar em dias distintos.
    if(!g.geracao&&!g.consumo&&!g.compensacao&&!g.transferido&&!g.saldo)return false;
    if(cotas!==taxas(100)||recebido!==cent(g.transferido)||Math.abs(cent(g.saldo)-fim)>1)return false;
    const remanescente=taxas(100)-taxas(g.quota);
    if(!remanescente)return recebido===0;
    return contas.every(c=>Math.abs(cent(c.recebido)-recebido*taxas(c.quota)/remanescente)<=1.000001);
  }
  function extrair(matriz){
    if(!Array.isArray(matriz))erro('Selecione o extrato de saldo GD da Cemig.');
    const inicio=matriz.findIndex(r=>Array.isArray(r)&&r.some(x=>normal(x)==='modalidade'));
    if(inicio<0)erro('Cabeçalho de saldo GD da Cemig não encontrado.');
    const cab=matriz[inicio].map(normal);
    const ix=colunas.map(k=>cab.indexOf(k));
    if(ix.some((i,j)=>i<0||i!==cab.lastIndexOf(colunas[j])))erro('Colunas ausentes ou repetidas no extrato da Cemig.');
    const linhas=matriz.slice(inicio+1).filter(r=>Array.isArray(r)&&r.some(x=>!vazio(x))).map(r=>ix.map(i=>r[i]));
    const tipo=r=>normal(r[0]).replace(/\s+/g,'');
    if(!linhas.length)erro('O extrato da Cemig não contém leituras.');
    if(linhas.some(r=>!/^autoconsumo-(geradora|recebedora)$/.test(tipo(r))))
      erro('Confira a modalidade. A leitura aceita extratos de autoconsumo.');
    if(!linhas.some(r=>tipo(r)==='autoconsumo-geradora'))return [];
    const ids=new Map(),meses=new Map();
    let usina;
    for(const row of linhas){
      const geradora=tipo(row)==='autoconsumo-geradora';
      const uc=unidade(row[1],ids),mes=periodo(row[2]);
      if(!['foraponta/geral','geral'].includes(normal(row[4]).replace(/\s+/g,'')))
        erro('Extrato por posto horário exige conferência separada.');
      if(geradora&&usina&&usina!==uc)erro('Use um extrato por usina para identificar a origem dos créditos.');
      if(geradora)usina=uc;
      const n=i=>numero(row[i]);
      const leitura={uc,quota:numero(row[3],true),anterior:n(5),consumo:n(7),compensacao:n(9),
        recebido:n(11),saldo:n(12),expirar:n(13),vencimento:vazio(row[14])?'':periodo(row[14])};
      if(geradora)Object.assign(leitura,{expirado:n(6),geracao:n(8),transferido:n(10)});
      if(!meses.has(mes))meses.set(mes,new Map());
      const mapa=meses.get(mes),antiga=mapa.get(uc);
      if(antiga&&JSON.stringify(antiga)!==JSON.stringify(leitura))erro('Há leituras divergentes na mesma instalação e período.');
      mapa.set(uc,leitura);
    }
    const lotes=[];
    for(const [mes,mapa] of meses){
      const g=mapa.get(usina);
      if(g?.geracao==null)erro('Há créditos sem a respectiva geradora no mês.');
      const contas=[...mapa.values()].filter(c=>c!==g).sort((a,b)=>a.uc.localeCompare(b.uc));
      const {uc,recebido,expirado,...campos}=g;
      const lote={usina,mes,...campos,completo:fechamento(g,contas),contas};
      origens.set(lote,ids);
      lotes.push(lote);
    }
    return lotes.sort(ordem);
  }
  const ordem=(a,b)=>a.mes.localeCompare(b.mes)||a.usina.localeCompare(b.usina);
  const diferem=(a,b,chaves)=>chaves.some(k=>a[k]!==b[k]);
  const leitura=c=>!!(c.consumo||c.compensacao||c.saldo);
  function combinar(a,b){
    if(a.completo!==b.completo)return a.completo?a:b;
    if(!a.completo){
      // Uma segunda consulta parcial jamais é somada à primeira.
      return b.contas.length>=a.contas.length?b:a;
    }
    const conflito=()=>erro('Dois extratos fechados divergem na instalação final '+a.usina+' em '+a.mes+'. Confira a origem.');
    if(diferem(a,b,['geracao','transferido','consumo','compensacao','saldo','quota'])||
        a.contas.length!==b.contas.length)conflito();
    const porConta=new Map(b.contas.map(c=>[c.uc,c]));
    const contas=a.contas.map(c=>{
      const d=porConta.get(c.uc);
      if(!d||diferem(c,d,['quota','recebido']))conflito();
      if(leitura(c)&&leitura(d)&&diferem(c,d,['consumo','compensacao','saldo'])){
        // Uma linha com saldo mas sem consumo pode preceder a leitura.
        if(!c.consumo&&!c.compensacao&&(d.consumo||d.compensacao))return d;
        if(!d.consumo&&!d.compensacao&&(c.consumo||c.compensacao))return c;
        conflito();
      }
      return leitura(d)?d:c;
    });
    const unido={...a,contas};
    const ids=origens.get(a)||origens.get(b);
    if(ids)origens.set(unido,ids);
    return unido;
  }
  function mesclar(atuais,novos){
    const mapa=new Map(),vistos=new Set(),ids=new Map();
    for(const lote of [...atuais,...novos]){
      const origem=origens.get(lote);
      if(origem&&!vistos.has(origem)){
        for(const [final,id] of origem)verificar(ids,final,id);
        vistos.add(origem);
      }
      const chave=lote.usina+'|'+lote.mes;
      mapa.set(chave,mapa.has(chave)?combinar(mapa.get(chave),lote):lote);
    }
    return [...mapa.values()].sort(ordem);
  }
  return {extrair,mesclar};
})();
