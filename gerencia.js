/* Interface de consulta. Dados e ações ficam na sessão autenticada, sem persistir
   nomes ou identificadores de contrapartes no histórico do navegador. */
(() => {
  'use strict';
  const guia=window.GGuia;
  // Apenas as rotas mensais adicionais. Nenhuma delas usa o ano de comparação.
  ANO_TELAS.push('lancamentos','orcamento','auditoria');

  const operacao=['lancamentos','pagar','receber','pessoas'], tesouraria=['caixa','diario','planejamento'];
  const posicao=['pagar','receber','pessoas','planejamento','config'];
  const pai={analises:'inicio',cfo:'inicio',indicadores:'inicio',custos:'inicio',retrabalho:'inicio',precos:'dre',permutas:'dre',resultado:'caixa',giro:'caixa',dfc:'caixa',balanco:'caixa',recebiveis:'receber',conferencia:'auditoria',parametros:'config',glossario:'config'};
  const caminhos={
    inteligencia:'M3 4v16h18M7 15l4-5 4 2 5-7M16 5h4v4',
    pendencia:'M12 3L2 21h20L12 3zM12 10v4m0 3v.4',
    cemig:'M6 3v2m6-4v3m6-1v2M3 9l2 1m14 0 2-1M8 11a4 4 0 0 1 8 0M4 13h16l2 7H2zM3 16.5h18M9 13l-1 7m7-7 1 7M12 20v2',
    inicio:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    lancamentos:'M7 5H4v16h16V5h-3M8 3h8v4H8zM8 12h8M8 16h5',
    caixa:'M3 16l6-6 4 4 8-9M15 5h6v6M3 20h18',
    diario:'M3 5h18v16H3zM7 3v5M17 3v5M3 10h18M8 15l3 3 5-5',
    pagar:'M3 7v13h18V7zM7 15l11-11M12 4h6v6',
    receber:'M3 5h18v15H3zM17 9l-7 7M10 10v6h6',
    dre:'M5 3h10l4 4v14H5zM14 3v5h5M9 17v-4m3 4v-7m3 7v-2',
    auditoria:'M17 11a7 7 0 1 1-14 0 7 7 0 1 1 14 0zM15 16l6 6M7 11l2 2 4-4',
    orcamento:'M3 19V5m0 14h18M7 15v-5m5 5V6m5 9v-3',
    planejamento:'M4 3v18M4 4h10l-1 3h7l-3 5 3 4h-9l1-3H4',
    detalhe:'M4 3h6v5H4zM7 8v10h6M7 11h6M13 9h7v4h-7zM13 16h7v4h-7z',
    pessoas:'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 20a7 6 0 0 1 14 0M17 5a4 4 0 0 1 0 7M19 15q3 1 3 5',
    config:'M3 6h6m4 0h8M3 12h12m4 0h2M3 18h2m4 0h12M9 4h4v4H9zM15 10h4v4h-4zM5 16h4v4H5z',
    valor:'M12 2v20m5-15c-2-4-10-3-10 1s10 3 10 8c0 4-8 5-10 1',
    alvo:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M18 12a6 6 0 1 1-12 0 6 6 0 1 1 12 0M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
    relogio:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2'
  };
  const ic=id=>'<svg class="vig-ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+caminhos[id]+'"/></svg>';
  document.querySelectorAll('#viewTabs [data-view]').forEach(b=>{b.querySelector('.ic').innerHTML=ic(b.dataset.view);});
  let session={}, cache=new Map(),current='',actions=[],params={},focus=null, compact=false;
  let observador, faixaFechada=false;
  function limpar(){
    session={};cache.clear();actions=[];params={};current='';state.gColeta=null;focus=null;
    observador?.disconnect();faixaFechada=false;
    window.GDre?.limpar();
    window.CompetenciaERP?.limpar();
    window.CemigUI?.limpar();
    window.SilkAnalises?.limpar();
    if($$('pageContent'))$$('pageContent').replaceChildren();
    if($$('detailContent'))$$('detailContent').replaceChildren();
  }
  function load(key,get){
    const old=cache.get(key);
    if(old&&(old.loading||Date.now()-old.time<300000))return old;
    const entry={loading:true,data:old?.data??null,error:null,time:Date.now()};
    cache.set(key,entry);
    Promise.resolve().then(get).then(data=>{entry.data=data;},e=>{entry.error=e?.message||'Consulta indisponível';}).finally(()=>{
      if(cache.get(key)!==entry)return;
      entry.loading=false;entry.time=Date.now();
      if(state.D&&['inicio','config',...operacao,...tesouraria].includes(state.view))refresh();
    });
    return entry;
  }
  function refresh(){
    if(!state.D)return;
    if($$('detailDialog').open){$$('detailDialog').addEventListener('close',()=>queueMicrotask(refresh),{once:true});return;}
    const el=document.activeElement;
    const fix=el?.closest?.('[data-g]'),k=fix?.dataset.g,n=fix?.getAttribute('aria-label')||fix?.textContent;
    const mark=document.querySelectorAll('#pageContent details[open]');
    const opened=[...mark].map(d=>d.querySelector('summary')?.textContent);
    render();
    if(k!=null){
      const next=document.querySelector('[data-g="'+k+'"]');
      if((next?.getAttribute('aria-label')||next?.textContent)===n)next?.focus({preventScroll:true});
    }
    document.querySelectorAll('#pageContent details').forEach(d=>{if(opened.includes(d.querySelector('summary')?.textContent))d.open=true;});
  }
  function go(id,p={}){
    if(!Object.hasOwn(METADATA_TELAS,id))return;
    if($$('detailDialog').open){
      if(history.state?.dialogo)history.replaceState({...history.state,dialogo:0},'',location.href);
      $$('detailDialog').close();
    }
    const same=id===state.view;
    params[id]={...p};state.view=id;
    if(id==='detalhe'&&p.conta){state.consulta=p.conta;state.contaSelecionada=p.conta;}
    if(id==='dre'&&p.modo)ImpresilkAnalise.modo(p.modo);
    if(same)refresh();else render();
  }
  function drawer(title,html){
    if(!$$('detailDialog').open)focus=document.activeElement;
    dialog(title,'<div class="g-body g-detail">'+html+'</div>');
    $$('detailDialog').classList.add('a-drawer');
    $$('detailContent').scrollTop=0;
    $$('detailTitle').tabIndex=-1;$$('detailTitle').focus();
  }
  $$('detailDialog').addEventListener('close',()=>{if(focus?.isConnected)focus.focus({preventScroll:true});focus=null;});
  const bind=fn=>actions.push(fn)-1;
  const btn=(label,fn,classe='')=>'<button type="button" class="g-btn '+esc(classe)+'" data-g="'+bind(fn)+'">'+esc(label)+'</button>';
  const select=(label,options,value,fn)=>'<label class="g-field">'+esc(label)+'<select aria-label="'+esc(label)+'" data-g="'+bind(fn)+'">'+options.map(([v,t])=>'<option value="'+esc(v)+'" '+(String(v)===String(value)?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
  const input=(label,value,fn,type='text')=>'<label class="g-field">'+esc(label)+'<input type="'+esc(type)+'" '+(type==='number'?'step="any"':'')+' aria-label="'+esc(label)+'" value="'+esc(value)+'" data-g="'+bind(fn)+'"></label>';
  const table=(headers,rows)=>'<div class="g-scroll" tabindex="0" role="region" aria-label="'+esc(headers.join(' · '))+'"><table class="g-table"><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((v,i)=>i?'<td'+(/^([−-]?R\$|[−+-]?[0-9.,]+%$)/.test(String(v))?' class="g-num"':'')+'>'+(v??'—')+'</td>':'<th scope="row">'+(v??'—')+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const pct=v=>Number.isFinite(v)?v.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%':'—';
  function context(id){
    const hoje=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
    let f=ImpresilkAnalise.foto();
    if(id==='lancamentos'&&params[id]?.de&&params[id]?.ate){
      // A consulta da conta pode abranger mais meses que o selecionado no topo.
      const {de,ate}=params[id], meses=[];
      for(let ano=+de.slice(0,4);ano<=+ate.slice(0,4)&&ano<=+de.slice(0,4)+10;ano++){
        PT_MON.forEach((mes,i)=>{
          const chave=ano+'-'+String(i+1).padStart(2,'0');
          if(chave>=de.slice(0,7)&&chave<=ate.slice(0,7))meses.push(mes+'/'+ano);
        });
      }
      if(meses.length)f=DREAnalise.fotografia(state.records,state.cfg,meses.at(-1),'caixa',meses);
    }
    if(!['inicio','dre'].includes(id)&&f.base!=='caixa')f=DREAnalise.fotografia(state.records,state.cfg,state.periodo,'caixa',f.labels);
    return {ic,session,f,records:state.records,cfg:state.cfg,periodo:state.periodo,ano:telaNoAno(),hoje,go,params:params[id]||{},refresh,drawer,btn,esc,money,pct,table,select,input,load};
  }
  function tratar(e){
    const b=e.target.closest?.('[data-g]');
    if(!b||b.disabled||(e.type==='click')!==b.matches('button'))return;
    actions[b.dataset.g]?.(b.value);
  }
  document.addEventListener('click',tratar);
  document.addEventListener('change',tratar);
  document.addEventListener('click',e=>{const id=e.target.closest?.('#viewTabs [data-view]')?.dataset.view;if(id)delete params[id];},true);
  const fontes={inicio:'Painel e DRE',lancamentos:'Baixas do Mubisys',caixa:'Fluxo de caixa e saldos',diario:'Movimentos do dia',pagar:'Carteira a pagar',receber:'Carteira a receber',dre:'DRE gerencial',auditoria:'Conferência da DRE',orcamento:'Orçamento cadastrado',planejamento:'Cenário de caixa',detalhe:'Contas gerenciais',pessoas:'Carteiras em aberto',config:'Estado da coleta'};
  const links={inicio:[['analises','Análise CFO'],['indicadores','Indicadores'],['retrabalho','Retrabalho'],['precos','Preço e margem']],caixa:[['dfc','DFC por atividade'],['giro','Capital de Giro'],['balanco','Balanço'],['resultado','Composição do caixa'],['permutas','Permutas']],receber:[['recebiveis','Atrasos e prazos']],auditoria:[['conferencia','Conferência e fechamento']],planejamento:[['caixa','Fluxo de Caixa'],['parametros','Parâmetros']],config:[['parametros','Parâmetros'],['glossario','Glossário']]};
  const rotuloPeriodo=c=>c.f.labels.length>1?c.f.labels[0]+' a '+c.f.label:c.f.label;
  function quadros(id,c,cards){
    const ico=id==='dre'?['valor','caixa','alvo','orcamento','pessoas']:[id,'relogio','diario','caixa','alvo'];
    const html=cards.map((item,i)=>{
      const {title,value,sub,detail,action}=item;
      const abrir=()=>{
        const guiaRegra=item.regra||guia[id][2][i];
        const conteudo=typeof detail==='function'?detail():detail;
        drawer(title,'<p class="g-note">'+esc(guia[id][1])+'</p><div class="g-valor"><strong>'+esc(value)+'</strong><span>'+esc(sub)+'</span></div>'+
        (action?btn('Ver registros',()=>action(),'g-primary'):'')+(conteudo||'')+
        '<details><summary>Como conferir este indicador</summary><p>'+esc(guiaRegra)+'</p><p>'+esc(fontes[id])+' · Impresilk + Universo'+(posicao.includes(id)?'':' · '+esc(rotuloPeriodo(c)))+'</p></details>');
      };
      return '<button type="button" class="g-kpi" data-g="'+bind(abrir)+'" aria-haspopup="dialog"><span class="g-symbol">'+ic(ico[i])+'</span><span class="g-label">'+esc(title)+'</span><strong class="'+(String(value).length>18?'g-small ':'')+(String(value).match(/^[-−]/)?'g-neg':'')+'">'+esc(value)+'</strong><small>'+esc(sub)+'</small></button>';
    }).join('');
    const reduzir=()=>{
      faixaFechada=!faixaFechada;
      const faixa=document.querySelector('.g-faixa');
      faixa.classList.toggle('g-fechada',faixaFechada);
      faixa.querySelector('button:last-child').setAttribute('aria-expanded',String(!faixaFechada));
    };
    const resumo=cards.map(k=>'<span><span>'+esc(k.title)+'</span><b>'+esc(k.value)+'</b></span>').join('');
    const faixa='<div class="g-faixa'+(faixaFechada?' g-fechada':'')+'" hidden>'+resumo+'<button type="button" data-g="'+bind(reduzir)+'" aria-expanded="'+!faixaFechada+'" aria-label="Alternar faixa de indicadores">Resumo</button></div>';
    return '<div class="g-resumo'+(compact?' g-compact':'')+'"><div class="g-cards">'+html+'</div><button class="g-fold" type="button" aria-label="Alternar resumo compacto" aria-pressed="'+compact+'" data-g="'+bind(()=>{compact=!compact;document.querySelector('.g-resumo').classList.toggle('g-compact',compact);document.querySelector('.g-fold').setAttribute('aria-pressed',compact);})+'">⌃</button></div>'+faixa;
  }
  async function exportar(c,p,id,tipo){
    const rows=[[guia[id][0]+' · Impresilk + Universo'],[posicao.includes(id)?'Posição consultada em '+c.hoje:rotuloPeriodo(c),fontes[id]],...p.cards.map(k=>[k.title,k.value,k.sub]),[],...(p.rows||[])];
    const nome='impresilk-'+id+'-'+(posicao.includes(id)?c.hoje:c.f.label.replace('/','-'));
    if(tipo==='csv')return download(nome+'.csv',DREAnalise.csv(rows),'text/csv;charset=utf-8');
    try{
      const PDF=await PDFCFO.carregar(),doc=new PDF({orientation:'landscape',format:'a3'});
      // O AutoTable define a largura pela primeira linha. Separe títulos,
      // resumo e grades para que nenhuma coluna de valor se perca no PDF.
      const blocos=[];
      let bloco=null;
      for(const row of rows.slice(2)){
        if(!row.length){bloco=null;continue;}
        if(!bloco||bloco[0].length!==row.length){bloco=[];blocos.push(bloco);}
        bloco.push(row.map(x=>String(x??'').replaceAll('−','-').replaceAll('→','>').replaceAll('\u00a0',' ')));
      }
      for(const [i,b] of blocos.entries()){
        const cabeçalho=i===0?[['Indicador','Valor','Referência']]:b.length>1?[b[0]]:[];
        if(doc.lastAutoTable&&doc.lastAutoTable.finalY>doc.internal.pageSize.getHeight()-36)doc.addPage();
        const mesmo=doc.lastAutoTable&&doc.lastAutoTable.startPageNumber+doc.lastAutoTable.pageNumber-1===doc.internal.getNumberOfPages();
        doc.autoTable({head:cabeçalho,body:i&&cabeçalho.length?b.slice(1):b,theme:'striped',startY:mesmo?doc.lastAutoTable.finalY+4:19,
          styles:{fontSize:9,overflow:'linebreak',cellPadding:2},headStyles:{fillColor:[35,65,134]},margin:{top:19,bottom:14},rowPageBreak:'avoid'});
      }
      const paginas=doc.internal.getNumberOfPages();
      for(let n=1;n<=paginas;n++){
        doc.setPage(n);doc.setFontSize(12);doc.setTextColor(24,46,92);
        doc.text('Impresilk + Universo   /   '+guia[id][0]+'   /   '+rows[1][0],14,12);
        doc.setFontSize(9);doc.text(fontes[id]+'   /   '+n+' de '+paginas,14,doc.internal.pageSize.getHeight()-7);
      }
      doc.save(nome+'.pdf');
    }catch(err){toast('Falha ao exportar PDF. '+err.message,'err');}
  }
  function pagina(id,original){
    actions=[];current=id;
    const c=context(id),mod=operacao.includes(id)?GOperacao:tesouraria.includes(id)?GTesouraria:['inicio','dre'].includes(id)?GDre:GControle;
    const p=mod.pagina(id,c);
    const externo=id==='dre'||id==='inicio';
    const barra=(links[id]||[]).map(([v,t])=>btn(t,()=>go(v))).join('');
    const base=id==='config'?'Fechamentos de '+rotuloPeriodo(c):posicao.includes(id)?'Posição atual · independente do mês da DRE':rotuloPeriodo(c)+' · '+(c.f.base==='caixa'?'Caixa gerencial':'Competência');
    const origem=btn('Impresilk + Universo',()=>GDre.escopo(c,id),'g-scope');
    const top='<div class="g-head">'+origem+(externo?'':'<span>'+esc(base)+'</span>')+(externo?'':'<div class="g-export">'+btn('↓ CSV',()=>exportar(c,p,id,'csv'))+btn('↓ PDF',()=>exportar(c,p,id,'pdf'))+'</div>')+'</div>';
    const header='<div class="g-body">'+top+(p.filters||'')+quadros(id,c,p.cards)+(barra?'<div class="g-links">'+barra+'</div>':'')+(p.html||'')+'</div>';
    if(externo){
      const h=original();
      const prefix=id==='dre'?'<details class="av-cmv"':'<div class="a-kpis';
      const idx=h.indexOf(prefix);
      return idx<0?header+h:h.slice(0,idx)+header+h.slice(idx);
    }
    const legado=['detalhe','config'].includes(id)?original():'';
    return header+legado;
  }
  function aposRender(){
    window.CompetenciaERP?.carregar(refresh);
    observador?.disconnect();
    const resumo=document.querySelector('.g-resumo'),faixa=document.querySelector('.g-faixa');
    if(resumo&&faixa&&window.IntersectionObserver){
      observador=new IntersectionObserver(([entry])=>{faixa.hidden=entry.boundingClientRect.bottom>0;});
      observador.observe(resumo);
    }
    const id=state.view,own=!!guia[id];
    for(const el of document.querySelectorAll('#viewTabs [data-view]')){
      const on=el.dataset.view===(pai[id]||id);el.classList.toggle('active',on);el.setAttribute('aria-current',on?'page':'false');
    }
    document.body.classList.toggle('g-ativa',own||id==='cemig'||id==='inteligencia');
    document.body.dataset.gView=id;
    window.SilkAnalises?.menu(id);
    if(id==='inteligencia'){
      $$('qualityBar').hidden=true;$$('cfoTools').hidden=true;$$('pageDesc').hidden=false;
      window.SilkAnalises?.montar();
    }
    if(id==='cemig'){
      $$('qualityBar').hidden=true;$$('cfoTools').hidden=true;
      $$('pageDesc').hidden=false;
      window.CemigUI?.montar();
    }
    if(!own)return;
    $$('aSubnav')?.remove();
    $$('qualityBar').hidden=true;$$('cfoTools').hidden=true;$$('periodCompare').hidden=true;
    document.querySelector('.period').hidden=id!=='config'&&posicao.includes(id);
    $$('pageDesc').hidden=false;
    document.querySelectorAll('.g-table').forEach(t=>{
      [...t.querySelectorAll('thead th')].forEach((th,i)=>{if(t.querySelector('tbody tr:first-child>*:nth-child('+(i+1)+').g-num'))th.classList.add('g-num');});
    });
    const selected=document.querySelector('#viewTabs .active');
    if(selected&&selected.getBoundingClientRect().bottom>innerHeight&&innerWidth>900)selected.scrollIntoView({block:'nearest'});
  }
  window.Gerencia={pagina,aposRender,limpar,go,context,ic};
})();
