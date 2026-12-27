// Leitura do caixa. As baixas já alimentam a DRE e a DFC, nunca somá-las outra vez.
(() => {
  'use strict';
  const grupos={entrada:'1.4.3',liquidacao:'2.13.6',juros:'2.13.4'};
  const rotulos={entrada:'Antecipação recebida',liquidacao:'Pagamento',juros:'Juros'};
  const data=iso=>iso.split('-').reverse().join('/');
  function totais(movs){
    const soma={entrada:0,liquidacao:0,juros:0};
    for(const m of movs)soma[m.tipo]+=m.centavos;
    return {...soma,efeito:soma.entrada-soma.liquidacao-soma.juros};
  }
  function apurar(regs){
    const movimentos=[],vistos=new Set(),meses=[];
    for(const r of regs){
      const a=r?.antecipacoes;
      if(!r || a?.versao!==1 || !Array.isArray(a.movimentos))return {erro:'Falta o detalhamento de pelo menos um mês. Selecione um mês com dados para consultar as baixas.'};
      for(const m of a.movimentos){
        const chave=[m.tipo==='entrada'?'receber':'pagar',m.titulo,m.baixa||m.dia].join('/');
        if(!Object.hasOwn(grupos,m.tipo)||!Number.isSafeInteger(m.centavos)||typeof m.incluido!=='boolean'||
           !/^\d{4}-\d\d-\d\d$/.test(m.dia)||m.dia<r.qualidade?.de||m.dia>r.qualidade?.ate||
           (m.baixa&&vistos.has(chave)))return {erro:'Há uma baixa repetida ou incompleta. Confira os títulos do período no Mubisys.'};
        vistos.add(chave);
        // A identificação pode ser uma conta de repasse, não a contraparte do contrato.
        const codigo=m.tipo==='liquidacao'?m.conta.replace(/^2\.13\.5\b/,'2.13.6'):m.tipo==='juros'?'2.13.4':m.conta;
        const nome=r.cells?.find(c=>c.code===codigo)?.name||'';
        const canal=nome.includes('·')?nome.split('·').at(-1).trim():'';
        movimentos.push({...m,canal});
      }
      const t=totais(a.movimentos.filter(m=>m.incluido));
      for(const [tipo,conta] of Object.entries(grupos)){
        const v=r.cells?.find(c=>c.code===conta)?.value??0;
        if(!Number.isFinite(v)||Math.round(v*100)!==t[tipo])return {erro:'O detalhamento diverge das contas da DRE em '+r.label+'. Confira as baixas no Mubisys.'};
      }
      meses.push({label:r.label,...t,fora:totais(a.movimentos.filter(x=>!x.incluido))});
    }
    movimentos.sort((a,b)=>b.dia.localeCompare(a.dia)||String(a.titulo).localeCompare(String(b.titulo)));
    const incluidos=movimentos.filter(m=>m.incluido),fora=movimentos.filter(m=>!m.incluido);
    return {movimentos,incluidos,fora,meses,dre:totais(incluidos),erp:totais(movimentos)};
  }
  function painel(c,regs){
    if(!regs?.length||!regs.some(r=>r?.antecipacoes))return {html:'',rows:[]};
    const {esc,money,table}=c,valor=v=>money(v/100),t=apurar(regs);
    const periodo=regs.length===1?regs[0].label:(regs[0]?.label||'Início')+' a '+(regs.at(-1)?.label||'fim');
    const fim=regs.at(-1)?.qualidade?.ate;
    const corte=/^\d{4}-\d\d-\d\d$/.test(fim)?' · até '+data(fim):'';
    const topo='<section class="g-box g-ant" aria-label="Antecipações de recebíveis"><div class="ga-heading"><h2>Antecipações de recebíveis</h2><span>'+esc(periodo+corte)+'</span></div>';
    if(t.erro)return {html:topo+'<p class="g-warn">'+esc(t.erro)+'</p></section>',rows:[[],['Antecipações',t.erro]]};
    const {movimentos,incluidos,fora,meses,dre,erp}=t;
    if(!movimentos.length)return {html:topo+'<p class="g-note">Sem antecipações, pagamentos ou juros registrados nestas contas no período.</p></section>',rows:[[],['Antecipações de recebíveis','Sem movimentos']]};
    const pend=movimentos.filter(x=>x.conciliado!==true);
    const q=n=>n===1?'1 baixa':n+' baixas';
    const indicadores=[['Recebido',dre.entrada,'entrada'],['Pagamentos na DRE',dre.liquidacao,'liquidacao'],['Juros identificados',dre.juros,'juros'],['Efeito no caixa da DRE',dre.efeito,'']];
    const resumo='<div class="ga-grid">'+indicadores.map(([k,v,id])=>'<div><small>'+k+'</small><strong>'+esc(valor(v))+'</strong><small>'+(id?q(incluidos.filter(m=>m.tipo===id).length):'Recebido − pagamentos − juros')+'</small></div>').join('')+'</div>';
    const explicacao='O adiantamento entra como financiamento e o pagamento reduz o caixa. Só os juros identificados afetam o resultado. As vendas já aparecem na receita.';
    const limite='A consulta não identifica qual antecipação cada pagamento quita. A diferença do período não informa a dívida em aberto.';
    const cab=['Data','Movimento','Valor','Conta no Mubisys','Empresa','Título','Baixa','Compõe DRE','Conciliado'];
    const linha=m=>[data(m.dia),rotulos[m.tipo],valor(m.centavos),m.conta+(m.canal?' · '+m.canal:''),m.empresa||'—',m.titulo||'—',m.baixa||'—',m.incluido?'Sim':'Não',m.conciliado===true?'Sim':m.conciliado===false?'Não':'Sem informação'];
    const lista=ms=>table(cab,ms.map(m=>linha(m).map(x=>esc(String(x)))));
    const abrir=(label,body)=>'<details><summary>'+esc(label)+'</summary>'+body+'</details>';
    const foraTexto=fora.map(m=>data(m.dia)+' · '+rotulos[m.tipo]+' de '+valor(m.centavos)+' · título '+m.titulo+' · '+(m.conciliado===true?'conciliado':'conciliação a confirmar')).join(' / ');
    const notaFora=(erp.liquidacao!==dre.liquidacao?'Pagamentos no Mubisys somam '+valor(erp.liquidacao)+'. ':'')+
      'O Mubisys marcou '+q(fora.length)+' como “Não compõe DRE”. '+(fora.length===1?'Essa baixa fica':'Essas baixas ficam')+' fora dos totais acima.';
    const comparativo=[['Mubisys · todas as baixas',erp],['Somente na DRE',dre]];
    const cabs=['Escopo','Recebido','Pagamentos','Juros','Efeito no caixa'];
    const vals=t=>[t.entrada,t.liquidacao,t.juros,t.efeito].map(valor);
    const porMes=[['Mês','Recebido','Pagamentos','Juros','Efeito na DRE','Pagamentos fora da DRE'],...meses.map(m=>[m.label,...vals(m),valor(m.fora.liquidacao)])];
    const ambos=comparativo.map(([n,t])=>[n,...vals(t)]);
    let html=topo+resumo;
    if(fora.length)html+='<div class="ga-alert"><b>Fora da DRE</b> · '+esc(foraTexto)+'<p>'+esc(notaFora)+'</p></div>'+abrir('Comparar os totais do Mubisys e da DRE',table(cabs,ambos.map(row=>row.map(esc))));
    html+='<p class="g-note">'+esc(explicacao)+' '+esc(limite)+'</p>';
    if(pend.length)html+=abrir(q(pend.length)+' sem conciliação confirmada',lista(pend));
    if(meses.length>1)html+=abrir('Conferir mês a mês',table(porMes[0],porMes.slice(1).map(row=>row.map(esc))));
    html+=abrir('Ver por título e data · '+q(movimentos.length),lista(movimentos))+'</section>';
    return {html,rows:[[],['Antecipações de recebíveis',periodo],cabs,...ambos,[],[limite],[],...porMes,[],cab,...movimentos.map(linha)]};
  }
  window.AntecipacoesDRE={painel,apurar};
})();
