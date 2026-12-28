/* Análises da Direção. O estado privado permanece na sessão. */
var SilkAnalises=(()=>{
  'use strict';

  const M=SilkMetricas,{sum,known,group,between,month,ratio,diff,delta,round}=M;
  const views={
    geral:['Visão executiva','O que mudou no resultado e onde agir primeiro?'],
    clientes:['Clientes ABC','Quem compra, quem paga em dia e quanto ainda está em aberto?'],
    produtos:['Produtos ABC','Quais produtos concentram as vendas e quais têm custo comprovado?'],
    despesas:['Despesas sem funcionários','Quais contas e fornecedores explicam a variação dos gastos?'],
    pessoas:['Funcionários','Quanto cada pessoa recebeu e o que ainda precisa de conferência?'],
    receitas:['Receitas','Quanto foi aprovado, faturado, entregue e recebido?'],
    equipe:['Vendedoras','Como cada carteira combina vendas, descontos e recebimentos?']
  };
  const num=Number.isFinite, moneyFmt=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  const money=n=>num(n)?moneyFmt.format(n):'—',fmt=(n,d=0)=>num(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
  const pct=x=>num(x)?fmt(x*100,1)+'%':'—',sign=x=>x>0?'+':'',dat=d=>d?d.slice(0,10).split('-').reverse().join('/'):'—';
  const size=n=>num(n)?Math.abs(n)>=1e6?'R$ '+fmt(n/1e6,2)+' mi':Math.abs(n)>=1e3?'R$ '+fmt(n/1e3,1)+' mil':money(n):'—';
  const br=m=>PT_MON[+m.slice(5,7)-1]+'/'+m.slice(0,4),label=p=>dat(p.de)+' a '+dat(p.ate);
  const E=x=>esc(String(x??'')),safe=x=>E(x??'—'),norm=DREAnalise.normal;
  const id=x=>String(x??'∅'),root=()=>document.getElementById('iaRoot');
  let D,s,p,q,items,titles,cards,graphs,alerts,report,rows,actions=[],drawActions=[],custom={},presets={},epoch=0,request=null,error='',sub=false;
  let drawing=false,previous,opened=new Set(),timer;
  const validade=5*60*1000;
  // Só a tela e o período são públicos. Buscas, identificadores e filtros ficam na sessão.
  let rotaPendente;
  function lerRota(params){
    const view=params.get('analise'),janela=params.get('janela'),mes=params.get('ref');
    const dia=k=>{
      const d=params.get(k);
      return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d)&&d<=M.end(d)?d:null;
    };
    rotaPendente={
      view:Object.hasOwn(views,view)?view:'geral',
      base:params.get('base')==='competencia'?'competencia':'caixa',
      janela:['tri','ano','12','livre'].includes(janela)?janela:'mes',
      mes:/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)?mes:null,
      comparar:params.get('contra')==='ano'?'ano':'anterior',de:dia('de'),ate:dia('ate')
    };
  }
  function escreverRota(params){
    const r=rotaPendente||s;
    params.delete('mes');params.delete('comparar');
    if(!r)return;
    params.set('analise',r.view);params.set('base',r.base);
    if(r.janela!=='mes')params.set('janela',r.janela);
    if(r.janela==='livre'&&r.de&&r.ate){params.set('de',r.de);params.set('ate',r.ate);}
    else if(r.mes)params.set('ref',r.mes);
    if(r.comparar==='ano')params.set('contra','ano');
  }
  function aplicarRota(){
    if(!rotaPendente)return;
    const r=rotaPendente;rotaPendente=null;
    if(!r.mes||r.mes<month(D.inicio)||r.mes>month(D.data))r.mes=month(D.data);
    if(r.janela!=='livre'||!r.de||!r.ate||r.de<D.inicio||r.ate>D.data||r.de>r.ate){
      if(r.janela==='livre')r.janela='mes';
      r.de=r.mes+'-01';r.ate=M.end(r.de)<D.data?M.end(r.de):D.data;
    }
    if(s.view!==r.view)Object.assign(s,{query:'',filtros:{},ordem:'',curva:'valor',ocultar:false,pags:20},criterios(custom[r.view]||padrao()));
    Object.assign(s,r);opened.clear();
  }
  let sessao,vence=0,renovacao;
  function credencial(){
    try{return AUTH.cracha()||'';}catch{return '';}
  }
  const mudou=()=>sessao!==undefined&&sessao!==credencial();
  const expirou=()=>!!D&&Date.now()>=vence;
  function coleta(d){
    const t=Date.parse(d.atualizadoEm),agora=Date.now(),zona='America/Sao_Paulo';
    const corte=new Intl.DateTimeFormat('sv-SE',{timeZone:zona}).format(new Date(agora-86400000));
    const conhecido=num(t)&&t<=agora+300000;
    const hora=conhecido?new Date(t).toLocaleString('pt-BR',{timeZone:zona,day:'2-digit',month:'2-digit',
      year:'numeric',hour:'2-digit',minute:'2-digit'})+' · Brasília':'horário não informado';
    // A atualização é diária, com duas horas de tolerância para a fila de coleta.
    const aviso=!conhecido?'Atualização não confirmada':d.data<corte||agora-t>26*3600000?'Dados desatualizados':'';
    return {hora,aviso};
  }
  const padrao=()=>({cols:[],cards:[],swap:false,abcA:80,abcB:95,dias:90,limite:0});
  const criterios=({abcA,abcB,dias,limite})=>({abcA,abcB,dias,limite});
  function reset(){
    s={view:'geral',janela:'mes',mes:month(D.data),de:month(D.data)+'-01',ate:D.data,
      comparar:'anterior',base:'caixa',query:'',curva:'valor',...criterios(padrao()),ordem:'',filtros:{},
      por:'pessoa',categoria:'conta',pags:20,ocultar:false,modo:'Direção',revisados:[]};
    opened.clear();custom={};
  }
  function descartarDados(){
    ++epoch;D=p=q=items=titles=cards=graphs=alerts=rows=report=request=null;
    clearTimeout(timer);clearTimeout(renovacao);vence=0;actions=[];drawActions=[];opened.clear();
    document.getElementById('iaDialog')?.remove();
    const el=root();
    if(el){
      el.onclick=el.onchange=null;
      el.setAttribute('aria-busy','true');
      el.innerHTML='<p role="status">Conferindo o acesso da Direção…</p>';
    }
  }
  function limpar(){
    descartarDados();sessao=undefined;s=previous=null;
    custom={};presets={};error='';sub=false;
    for(const k of ['iaMenu','iaRetorno'])document.getElementById(k)?.remove();
  }
  function revalidar(){
    if(mudou())limpar();
    else if(expirou())descartarDados();
    if(!D&&!request&&root()?.getAttribute('aria-busy')==='true'&&!document.hidden)montar();
  }
  if(typeof window!=='undefined'){
    window.addEventListener('storage',revalidar);
    window.addEventListener('pageshow',revalidar);
    window.addEventListener('focus',revalidar);
    window.addEventListener('pagehide',()=>{if(D||request)descartarDados();});
    document.addEventListener('visibilitychange',revalidar);
  }
  function menu(v){
    if(mudou())limpar();
    if(v!=='inteligencia'&&(D||request))descartarDados();
    const b=document.querySelector('#viewTabs [data-view="inteligencia"]');
    if(!b)return;
    let el=document.getElementById('iaMenu');
    if(!el){
      el=document.createElement('div');el.id='iaMenu';b.after(el);
      b.setAttribute('aria-controls',el.id);
      b.onclick=()=>{
        if(state.view==='inteligencia'){sub=!sub;menu(state.view);}
        else {sub=true;state.view='inteligencia';render();}
      };
    }
    if(v!=='inteligencia'){sub=false;document.getElementById('iaDialog')?.remove();}
    el.hidden=!sub;
    b.setAttribute('aria-expanded',String(sub));
    b.setAttribute('aria-current',v==='inteligencia'&&!sub?'page':'false');
    const icons={geral:'inicio',clientes:'pessoas',produtos:'orcamento',despesas:'pagar',pessoas:'lancamentos',receitas:'receber',equipe:'alvo'};
    el.innerHTML=Object.keys(views).map(k=>`<button type="button" data-secao="${k}" aria-current="${sub&&v==='inteligencia'&&k===(s?.view||'geral')?'page':'false'}">${Gerencia.ic(icons[k])}${views[k][0]}</button>`).join('');
    el.onclick=e=>{if(mudou()||expirou())return revalidar();const k=e.target.closest('[data-secao]')?.dataset.secao;if(k&&D)switchView(k);};
    const ret=document.getElementById('iaRetorno');
    if(v==='inteligencia')ret?.remove();
    else if(previous&&!ret){
      const a=document.createElement('button');a.id='iaRetorno';a.textContent='← Voltar às análises';
      a.onclick=()=>{state.view='inteligencia';sub=true;render();};document.querySelector('.topbar').append(a);
    }
  }
  function pagina(){return '<div id="iaRoot" class="ia" tabindex="-1" aria-busy="true"><p role="status">Conferindo as fontes da Direção…</p></div>';}
  async function montar(force=false){
    if(!root())return;
    if(mudou())limpar();
    else if(force||expirou())descartarDados();
    sub=true;menu('inteligencia');
    if(!D){
      const e=epoch;
      sessao=credencial();
      request??=apiFn('dre-analises','painel',{},60000).catch(()=>null);
      const r=await request;
      if(epoch!==e)return;
      request=null;
      if(mudou())return revalidar();
      if(!root())return;
      if(r?.restrito||r?.semSessao){limpar();error='Esta consulta exige acesso da Direção.';}
      else if(!r?.ok||!r.fonte?.data||!r.fonte.comercial?.itens?.length||!r.fonte.financeiro?.receber?.length||
        !Array.isArray(r.fonte.financeiro.pagar)||!r.fonte.rh?.pessoas?.length||!Array.isArray(r.fonte.rh.pagamentos)||!r.fonte.adicional?.mapa){
        error='Fontes incompletas ou indisponíveis. Tente novamente com a sessão da Direção.';
      }else{
        error='';D=r.fonte;
        vence=Date.now()+validade;
        clearTimeout(renovacao);renovacao=setTimeout(revalidar,validade+50);
        if(!s)reset();
        for(const x of D.financeiro.pagar)x.rotuloConta=[x.contaERP||x.conta,x.nomeConta||x.grupo].filter(Boolean).join(' · ');
        items=M.uniq(D.comercial.itens.filter(M.confirmed),x=>M.code(x,'id'));
        titles=M.uniq(D.financeiro.receber.filter(M.confirmed),x=>M.code(x,'id'));
      }
      if(!root())return;
      if(!D){root().setAttribute('aria-busy','false');root().innerHTML=`<p>${E(error)}</p><button type="button">Consultar novamente</button>`;root().querySelector('button').onclick=()=>montar(true);return;}
    }
    aplicarRota();draw();
    if(previous){const y=previous.y;previous=null;requestAnimationFrame(()=>document.querySelector('.workspace')?.scrollTo(0,y));}
  }
  function go(v){
    const l=br(month(p.ate)),ano=p.ate.slice(0,4);
    if(!state.records.some(x=>x.label===l))
      return modal('Período indisponível',()=>note('A DRE ainda não tem dados de '+l+'. Selecione outro período nas análises.'));
    const fim=p.ate===D.data||p.ate===M.end(p.ate);
    const anual=v==='dre'&&s.base==='caixa'&&s.janela==='ano'&&fim&&p.de===ano+'-01-01'&&l===fimDoAno(ano);
    const abrir=()=>{
      close();previous={y:document.querySelector('.workspace')?.scrollTop || 0};state.periodo=l;ligarAno(anual);
      dreUI.base=s.base;Gerencia.go(v,v==='lancamentos'?p:{});
    };
    if(anual||v==='lancamentos'||(fim&&p.de===month(p.ate)+'-01'))return abrir();
    modal('Escolher período da DRE',()=>note('Sua análise cobre '+label(p)+'. Esta tela abre por mês. Ao voltar, você recupera o intervalo original.')+
      btn('Abrir '+l,abrir,'sel')+btn('Continuar na análise',close));
  }
  function switchView(k,filters={}){
    if(!views[k])return;
    s={...s,view:k,query:'',filtros:filters,ordem:'',pags:20,curva:'valor',ocultar:false,...criterios(custom[k]||padrao())};
    opened.clear();sub=true;close();draw();
    if(document.getElementById('menuToggle')?.getAttribute('aria-expanded')==='true')document.getElementById('menuToggle').click();
    document.querySelector('.workspace')?.scrollTo(0,0);
    document.getElementById('pageTitle').focus({preventScroll:true});
  }
  const bind=fn=>(drawing?drawActions:actions).push(fn)-1;
  const btn=(text,fn,cls='',extra='')=>`<button type="button" class="${cls}" data-ia="${bind(fn)}" ${extra}>${E(text)}</button>`;
  const select=(text,opts,val,fn,cls='')=>`<label class="${cls}"><span>${E(text)}</span><select aria-label="${E(text)}" data-change="${bind(fn)}">${opts.map(o=>{const [v,t]=Array.isArray(o)?o:[o,o];return `<option value="${E(v)}" ${String(v)===String(val)?'selected':''}>${E(t)}</option>`;}).join('')}</select></label>`;
  const input=(text,type,val,fn,extra='')=>`<label><span>${E(text)}</span><input aria-label="${E(text)}" type="${type}" value="${E(val)}" data-change="${bind(fn)}" ${extra}></label>`;
  const pill=(t,cl='')=>`<span class="iaTag ${cl}">${E(t)}</span>`;
  const note=t=>`<p class="iaNote">${E(t)}</p>`,empty=t=>`<div class="iaEmpty">${E(t)}</div>`;
  const disclosure=(t,html,open=false)=>`<details class="iaFold" ${open?'open':''}><summary>${E(t)}</summary>${html}</details>`;
  const table=(head,body)=>`<div class="iaScroll" tabindex="0"><table><thead><tr>${head.map(h=>`<th scope="col">${E(h)}</th>`).join('')}</tr></thead><tbody>${body.map(row=>`<tr>${row.map((v,i)=>`<td data-caption="${E(head[i])}">${v??'—'}</td>`).join('')}</tr>`).join('')}</tbody></table>${!body.length?empty('Sem registros neste recorte.'):''}</div>`;
  function wire(el,arr){
    el.onclick=ev=>{if(mudou()||expirou())return revalidar();const t=ev.target.closest('[data-ia]');if(t&&el.contains(t))arr[t.dataset.ia]?.(t);};
    el.onchange=ev=>{if(mudou()||expirou())return revalidar();const t=ev.target;if(t.dataset.change!=null)arr[t.dataset.change]?.(t.value,t);};
  }
  const close=()=>document.getElementById('iaDialog')?.close();
  function modal(title,html){
    let dlg=document.getElementById('iaDialog');
    if(!dlg){
      dlg=document.createElement('dialog');dlg.id='iaDialog';dlg.className='ia';
      dlg.setAttribute('aria-labelledby','iaTitle');document.body.append(dlg);
      dlg.onclose=()=>{if(!dlg.open)dlg.remove();};
    }
    drawActions=[];drawing=true;
    try{dlg.innerHTML=`<div class="iaTop"><h2 id="iaTitle">${E(title)}</h2>${btn('Fechar ×',close)}</div><div class="iaInside">${html()}</div>`;}
    finally{drawing=false;}
    wire(dlg,drawActions);if(!dlg.open)dlg.showModal();dlg.scrollTop=0;
  }
  function update(changes){Object.assign(s,changes);s.pags=20;opened.clear();draw();}
  const setFilter=(key,v)=>{if(v)s.filtros[key]=v;else delete s.filtros[key];update({});};
  const options=(xs,key,name=key)=>[...new Map(xs.filter(x=>x[key]!=null&&x[key]!=='').map(x=>[id(x[key]),x[name]||x[key]])).entries()].sort((a,b)=>String(a[1]).localeCompare(String(b[1]),'pt-BR'));
  function contextFilters(){
    const controls=[];
    const add=(text,xs,key,name)=>{
      const list=options(xs,key,name);
      if(list.length)controls.push(select(text,[['','Todos'],...list],s.filtros[key]||'',v=>setFilter(key,v)));
    };
    if(['clientes','equipe','produtos','receitas'].includes(s.view)){
      add('Vendedora',items,'vendedoraId','vendedora');add('Família',items,'familia');add('Produto',items,'produtoId','produto');
      add('Cliente',items,'clienteId','cliente');
      if(['clientes','equipe'].includes(s.view))controls.push(select('Situação do título',['Todos','Vencido','Vence hoje','A vencer','Liquidado','A conferir'],s.filtros.situacao||'Todos',v=>setFilter('situacao',v==='Todos'?'':v)));
      if(s.view==='produtos')add('Unidade',items,'unidade');
    }else if(s.view==='pessoas'){
      add('Setor',D.rh.pessoas,'setor');add('Cargo',D.rh.pessoas,'cargo');add('Empresa do vínculo',D.rh.pessoas,'empresa');
      add('Funcionário',D.rh.pessoas,'id','nome');
    }else if(s.view==='despesas'){
      const xs=D.financeiro.pagar.filter(x=>x.tipo==='despesa');
      add('Grupo',xs,'grupo');add('Conta',xs,'contaERP','rotuloConta');add('Fornecedor',xs,'fornecedor');add('Centro de custo',xs,'centro');
    }
    return controls.length?`<div class="iaTools iaFilters">${controls.join('')}${btn('Limpar filtros',()=>update({filtros:{},query:''}),'iaLink')}</div>`:'';
  }
  function match(x,skip=[]){return Object.entries(s.filtros).every(([k,v])=>!v||skip.includes(k)||id(x[k])===v);}
  const filtroItem=x=>match(x,['situacao']);
  const kPedido=x=>JSON.stringify([String(x.clienteId),String(x.pedido),String(x.ordemId)]);
  function carteira(xs,pe){
    const situacao=s.filtros.situacao;
    const dados=M.carteira(xs,pe,D.financeiro.data);
    return situacao?M.carteira(dados.titulos.filter(t=>t.situacao===situacao),pe,D.financeiro.data):dados;
  }
  function vinculos(xs,ts=titles){
    // A mesma OS pode ser cobrada pela outra empresa do consolidado.
    // Só títulos de uma OS inteira podem compor uma carteira filtrada.
    const ks=new Set();
    for(const [chave,arr] of group(xs,kPedido)){
      const x=arr[0],ref=D.adicional.mapa[x.ordemId];
      if(!x.pedido||x.clienteId==null||!ref||ref.quantidade!==arr.length)continue;
      if((s.filtros.produtoId&&!ref.produto)||(s.filtros.familia&&!ref.familia))continue;
      ks.add(chave);
    }
    return ts.filter(t=>t.pedido&&t.clienteId!=null&&ks.has(kPedido(t)));
  }
  function scope(xs,pe){
    const selectOrder=['produtoId','familia','unidade','vendedoraId'].some(k=>s.filtros[k]);
    const ts=selectOrder?vinculos(xs):titles.filter(t=>!s.filtros.clienteId||id(t.clienteId)===s.filtros.clienteId);
    return carteira(ts,pe);
  }
  function dre(pe){
    const labels=M.months(pe).map(br);
    if(!pe.de.endsWith('-01')||pe.ate!==M.end(pe.ate)&&pe.ate!==D.data||!labels.length)return {};
    if(s.base==='competencia'){
      const rs=labels.map(l=>CompetenciaERP.montar(l,D.meses?.[l.slice(-4)+'-'+String(PT_MON.indexOf(l.slice(0,3))+1).padStart(2,'0')],'fiscal').gerencial);
      return Object.fromEntries(Object.keys(rs[0]).map(k=>[k,DREAnalise.soma(rs.map(r=>r[k]))]));
    }
    return DREAnalise.fotografia(state.records,state.cfg,labels.at(-1),'caixa',labels).valores;
  }
  const periodoValido=pe=>pe.de>=D.inicio&&pe.ate<=D.data;
  function series(n=6){
    return Array.from({length:n},(_,i)=>{
      const m=month(M.shift(p.ate,i+1-n));
      return {de:m+'-01',ate:m===month(p.ate)?p.ate:M.end(m),nome:br(m).slice(0,3)};
    });
  }
  const seriesData=(fn,n=6)=>series(n).map(pe=>({nome:pe.nome,dados:periodoValido(pe)?fn(pe):[]}));


  function card(name,value,old,hint='',color=0,type='money',jump=null,bad=false){
    cards.push({name,value,old,hint,color,type,jump,bad});
  }
  function metric(c){
    const {name,value,old,hint,color,type,jump,bad}=c;
    const valid=periodoValido(q)&&num(old)&&num(value),pctType=type==='pct';
    const text=pctType?pct(value):type==='n'?fmt(value):money(value);
    const change=valid?(pctType?sign(value-old)+fmt((value-old)*100,1)+' p.p.':
      sign(value-old)+(type==='n'?fmt(value-old):size(diff(value,old)))+(old>0?' · '+sign(value-old)+pct(delta(value,old)):' · sem base %')):'';
    const ic=Gerencia.ic;
    return `<${jump?'button type="button" data-ia="'+bind(jump)+'"':'div'} class="iaCard cr${color}"><span class="iaMetric"><i>${ic(['caixa','valor','alvo','pessoas','pendencia','diario'][color])}</i>${E(name)}</span><strong title="${E(text)}">${E(text)}</strong><small class="${valid&&value!==old&&bad!==null?((value>old)!==bad?'iaGood':'iaBad'):''}">${E(change||hint||'Sem base comparável')}</small>${change&&hint?`<small>${E(hint)}</small>`:''}</${jump?'button':'div'}>`;
  }
  function alert(title,desc,action,fn,n=0,impact=Infinity){
    const key=JSON.stringify([s.view,p.de,p.ate,s.base,title,desc]);
    if(!s.revisados.includes(key)&&Math.abs(impact)>=s.limite)
      alerts.push({key,title,desc,action,fn,n});
  }
  function pular(id){
    const el=document.getElementById(id);
    el?.focus({preventScroll:true});el?.scrollIntoView({block:'start'});
  }
  function attention(){
    const lista=alerts.map(a=>`<div class="iaAlert cr${a.n}"><b>${E(a.title)}</b>${note(a.desc)}<div>${btn(a.action,a.fn,'iaLink')}${btn('Revisado',()=>{s.revisados.push(a.key);draw();},'iaRead',`aria-label="Marcar como revisado · ${E(a.title)}"`)}</div></div>`);
    return `<aside class="iaReview" aria-label="Pontos de atenção"><div class="iaFlex"><h3>O que merece atenção ${pill(fmt(lista.length))}</h3>
      <div>${s.revisados.length?btn('Reexibir revisados',()=>update({revisados:[]}),'iaLink'):''}${btn('Ver tabela ↓',()=>pular('iaList'),'iaLink')}</div></div>
      <div class="iaPrioridades">${lista.slice(0,3).join('')||note('Sem alertas para o limite selecionado.')}</div>
      ${lista.length>3?disclosure('Ver mais pontos de atenção ('+(lista.length-3)+')','<div class="iaPrioridades">'+lista.slice(3).join('')+'</div>'):''}</aside>`;
  }
  const colors=['#3657ce','#0b9d81','#f1ad42','#9162cb','#e06264','#7baada'];
  function graph(title,subtitle,labels,data,kind='cols',format=money){graphs.push({title,subtitle,labels,data,kind,format});}
  function plot(g){
    const {kind,data,labels,format}=g;
    const vals=data.flatMap(x=>x.dados).filter(num),max=Math.max(1,...vals.map(Math.abs));
    if(!vals.length)return empty('Sem base comprovada para este gráfico.');
    if(kind==='rank'||kind==='delta'){
      return `<div class="iaRanks">${data.slice(0,6).map(x=>{
        const v=x.dados[0],delta=kind==='delta';
        return `<${x.fn?'button type="button" data-ia="'+bind(x.fn)+'"':'div'} class="iaBar"><span>${E(x.nome)}</span><i><em style="width:${Math.abs(v||0)*100/max}%;background:${delta?(v>0?'#d97733':'#0d9b83'):colors[x.cor??0]}"></em></i><b>${delta?sign(v):''}${format(v)}</b></${x.fn?'button':'div'}>`;
      }).join('')}</div>`;
    }
    const W=600,H=184,top=12,x0=65;
    const stacked=kind==='stack',pareto=kind==='pareto',line=kind==='line',scatter=kind==='scatter';
    const hi=Math.max(1,...(stacked?data.map(x=>sum(x.dados,v=>Math.max(0,v||0))):pareto?data.map(x=>x.dados[0]||0):scatter?data.map(x=>x.dados[1]||0):vals));
    const lo=Math.min(0,...(scatter?data.map(x=>x.dados[1]||0):vals));
    const y=n=>top+(hi-n)*H/(hi-lo),step=(W-x0-24)/data.length,cx=i=>x0+step*(i+.5);
    let body='';
    for(let i=0;i<=4;i++){
      const v=lo+i*(hi-lo)/4;
      body+=`<path d="M${x0} ${y(v)}H${W-12}" stroke="currentColor" opacity=".12" stroke-dasharray="4 3"/><text x="${x0-7}" y="${y(v)+4}" text-anchor="end">${scatter?pct(v):size(v).replace('R$','').replace(',00','').trim()}</text>`;
    }
    const tip=x=>`<title>${E(x.info||x.nome)} · ${E(x.dados.map((v,i)=>labels[i]+' '+(pareto&&i===1||scatter?pct(v):format(v))).join(' · '))}</title>`;
    if(scatter){
      const ceiling=Math.max(.01,...data.map(x=>x.dados[0]));
      for(const x of data)body+=`<circle ${x.fn?`data-ia="${bind(x.fn)}"`:''} cx="${x0+x.dados[0]/ceiling*(W-x0-30)}" cy="${y(x.dados[1])}" r="5" fill="${colors[0]}">${tip(x)}</circle>`;
      body+=`<text x="${x0}" y="219">0%</text><text x="578" y="219" text-anchor="end">${pct(ceiling)}</text>`;
    }else{
      data.forEach((x,i)=>{
        let base=0;
        body+=`<text x="${cx(i)}" y="219" text-anchor="middle">${E(x.nome)}</text>`;
        if(!x.dados.some(num))body+=`<text x="${cx(i)}" y="116" text-anchor="middle">—</text>`;
        x.dados.forEach((v,j)=>{
          if(!num(v)||(pareto&&j))return;
          const width=Math.min(58,step*.67)/(stacked||pareto?1:labels.length),left=cx(i)-(stacked||pareto?.5:labels.length/2-j)*width;
          if(!line)body+=`<rect ${x.fn?`data-ia="${bind(x.fn)}"`:''} x="${left}" y="${y(base+Math.max(0,v))}" width="${width-1}" height="${Math.abs(y(base+v)-y(base))}" rx="3" fill="${colors[x.cor??j]}">${tip(x)}</rect>`;
          if(stacked)base+=v;
        });
      });
      labels.forEach((_,j)=>{
        if(!line&&!(pareto&&j===1))return;
        let prev=null;
        data.forEach((x,i)=>{
          const v=x.dados[j];
          if(!num(v)){prev=null;return;}
          const pt=`${cx(i)} ${pareto?top+(1-v)*H:y(v)}`;
          if(prev)body+=`<path d="M${prev} L${pt}" fill="none" stroke="${colors[j]}" stroke-width="3"/>`;
          body+=`<circle cx="${cx(i)}" cy="${pt.split(' ')[1]}" r="4.5" fill="${colors[j]}" stroke="white" stroke-width="1.5">${tip(x)}</circle>`;
          prev=pt;
        });
      });
    }
    return `<svg class="iaPlot" role="img" aria-label="${E(g.title)}" viewBox="0 0 ${W} 232">${body}</svg><div class="iaLegend">${labels.map((l,i)=>`<span><i style="background:${colors[i]}"></i>${E(l)}</span>`).join('')}</div>`;
  }
  function plotTable(g){
    return table(['Referência',...g.labels],g.data.map(r=>[r.fn?btn(r.info||r.nome,r.fn,'iaLink'):E(r.info||r.nome),...g.labels.map((_,j)=>g.kind==='pareto'&&j||g.kind==='scatter'?pct(r.dados[j]):g.format(r.dados[j]))]));
  }
  function renderGraph(g){
    return `<section class="iaPanel iaChart"><div class="iaFlex"><h3>${E(g.title)}</h3><div>${btn('Tabela',()=>modal(g.title,()=>plotTable(g)),'iaLink')}${btn('⤢',()=>modal(g.title,()=>note(g.subtitle)+plot(g)+plotTable(g)),'iaLink','aria-label="Ampliar gráfico"')}</div></div>${note(g.subtitle)}${plot(g)}</section>`;
  }
  function tab(title,cols,list,detail,blurb='',extras=''){
    report={title,cols,list,detail,blurb,extras};
  }
  const cell=(x,type)=>type==='pct'?pct(x):type==='data'?dat(x):type==='n'?fmt(x):type==='t'?safe(x):type==='classe'?pill(x,'abc'+(x==='A'||x==='B'?x:'C')):money(x);
  const facts=xs=>`<div class="iaFacts">${xs.map(([t,v])=>`<div><small>${E(t)}</small><b>${E(v)}</b></div>`).join('')}</div>`;
  const top=(xs,k,n=6)=>xs.filter(x=>num(x[k])).sort((a,b)=>b[k]-a[k]).slice(0,n);
  const breakdown=(xs,key,valor='valor')=>[...group(xs,x=>x[key]||'A identificar')].map(([nome,arr])=>({nome,valor:sum(arr,x=>x[valor]),arr})).sort((a,b)=>b.valor-a.valor);
  const treport=(xs,fn)=>top(xs,'valor').map(r=>({nome:r.nome,dados:[r.valor],fn:()=>fn(r)}));
  const mini=(xs,get)=>table(['Grupo','Registros','Valor'],xs.map(r=>[get?btn(r.nome,()=>get(r),'iaLink'):E(r.nome),fmt(r.arr.length),money(r.valor)]));


  const porIds=(ps,pe=p)=>M.extrato(D.rh,new Set(ps.map(x=>x.id)),{
    ...pe,fimPendencias:pe.ate===D.data&&s.janela!=='livre'?M.end(pe.ate):pe.ate
  });
  const participacoes=(ps,pe=p)=>D.rh.entregas.filter(x=>between(x.data,pe)&&ps.some(u=>x.pessoaIds.includes(u.id)));
  function producao(ps,pe=p){
    const os=participacoes(ps,pe);
    return disclosure('Participações no PCP · '+os.length+' OS finalizadas',
      note('A data é de finalização no PCP. Cada ordem coletiva aparece uma vez por recorte. Não há divisão do valor entre pessoas ou comprovação de entrega ao cliente nesta leitura.')+
      table(['OS','Finalização','Equipe','Retrabalho','Valor da ordem'],os.map(x=>[safe(x.numero),dat(x.data),fmt(x.tamanhoEquipe),x.retrabalho?'Sim':'Não',money(x.valor)])));
  }
  function conferirRH(){
    const meses=D.rhResumo.meses.filter(x=>x.mes>=month(p.de)&&x.mes<=month(p.ate));
    return disclosure('Da conta de pessoal aos pagamentos individuais · consolidado',
      note('Meses da consulta até a última carga, antes dos filtros de pessoa. Os registros sem favorecido individual, inclusive despesas coletivas, ficam de fora. Repasses diretos em outras contas são exibidos à parte.')+
      table(['Mês','Pessoal no ERP','Sem baixa direta','Pessoal direto','Outras contas','Total pago','Diferença'],meses.map(x=>[br(x.mes),money(x.pessoalFinanceiro),money(x.pessoalForaExtratoDireto),money(x.pessoalDireto),money(x.diretoOutrasLinhas),money(x.pagamento),money(x.diferenca)])));
  }
  const valorRH=x=>x.tipo==='estorno'?-Math.abs(x.valor):x.valor;
  function detalhePessoa(u,pe=p,filtro={}){
    const pq=pe===p?q:M.dates({...s,janela:'mes',mes:month(pe.ate)},D.data)[1];
    const r=porIds([u],pe),anterior=porIds([u],pq);
    modal(u.nome,()=>{
      const fi=r.linhas.filter(x=>Object.entries(filtro).every(([k,v])=>!v||v===id(x[k])));
      const custo=r.custos,fil=(k,t)=>select(t,[['','Todas'],...options(r.linhas,k)],filtro[k]||'',v=>detalhePessoa(u,pe,{...filtro,[k]:v}));
      const lista=table(['Data¹','Pagamento','Valor','Empresa','Competência','Situação','Documento'],fi.map(x=>[
        dat(x.data),disclosure(x.descricao||'Ver composição',facts([['Meio',x.meio||'Sem registro'],['Origem',x.origem],['Vínculo',x.vinculo],['Conta',x.conta],['Competência no ERP',x.competenciaErp||'—'],['Referência da baixa',x.id]])),
        `<b class="${x.tipo==='pendente'?'iaBad':x.tipo==='terceiro'?'':'iaGood'}">${money(valorRH(x))}</b>`,safe(x.empresa),x.competencia?br(x.competencia):'—',safe(x.situacao),safe(x.documento)]));
      const graf={kind:'stack',title:'Pagamentos identificados por mês',labels:['Folha','Outros repasses'],format:money,
        data:series(12).map(m=>{const a=porIds([u],m);return {nome:m.nome,dados:a.pago!=null?[a.folha,a.outros]:[],fn:periodoValido(m)?()=>detalhePessoa(u,m):null};})};
      return `<div class="iaFlex">${pill('RH · '+label(pe))}${btn('Voltar à lista',close,'iaLink')}</div>`+
        note([u.matricula?'Matrícula '+u.matricula:'',u.cargo,u.setor,u.empresa,u.gestor?'Gestor(a) '+u.gestor:'',u.situacao].filter(Boolean).join(' · '))+
        `<div class="iaHero"><span>Total pago à pessoa</span><strong>${money(r.pago)}</strong><span>${r.pago==null?'Sem baixa confirmada neste recorte':fmt(r.diretos.length)+' baixas · '+money(r.antes)+' antes de estornos − '+money(r.estornos)+' estornados'}</span></div>`+
        facts([['Pagamentos de folha',money(r.pago==null?null:r.folha)],['Fora da folha',money(r.pago==null?null:r.outros)],['Pendente',money(r.pendente)],['Custo identificado¹',money(r.custo)]])+
        note('¹ Pagamento pela data da baixa e pendência pelo vencimento. Custo parcial pela competência da rubrica. Situação, gestor e setor no cadastro atual. Sem confirmação bancária independente.')+
        `<h3>Extrato de pagamentos</h3><div class="iaTools">${fil('descricao','Natureza')}${fil('origem','Origem')}${fil('situacao','Situação')}</div>`+lista+
        note('Abra uma descrição para conferir a referência do ERP. Encargos a terceiros e pendências ficam fora do total pago à pessoa.')+
        disclosure('Custo por competência · '+money(r.custo),mini(breakdown(custo,'rubrica'))+note('Apenas rubricas documentadas. O total não inclui estimativas de provisões ou de encargos.'),s.base==='competencia')+
        disclosure('Comparar pagamentos · '+label(pq)+' · '+money(anterior.pago),mini(breakdown(anterior.diretos,'descricao'))+note('Diferença identificada entre os recortes de referência e atual de '+money(diff(r.pago,anterior.pago))))+
        producao([u],pe)+disclosure('Histórico de 12 meses',plot(graf)+plotTable(graf),true);
    });
  }
  function equipeRH(){
    const ps=D.rh.pessoas.filter(u=>match(u)),setores=s.por==='setor';
    const r=porIds(ps),a=porIds(ps,q),abertos=D.rh.aConferir.filter(x=>between(x.data,p));
    const conjunto=(arr,nome)=>{
      const x=porIds(arr),b=porIds(arr,q),u=arr[0];
      return {nome,pago:x.pago,anterior:b.pago,pend:x.pendente,custo:x.custo,ultimo:x.ultimo,
        os:participacoes(arr).length,n:arr.length,efetivos:group(x.diretos,z=>z.pessoaId).size,extras:known(x.diretos.filter(z=>/hora.*extra/.test(norm(z.descricao))),z=>z.valor),
        arr,info:setores?arr.map(z=>[z.nome,z.matricula].join(' ')).join(' '):[u.matricula,u.setor,u.cargo].join(' '),setor:u.setor,situacao:u.situacao};
    };
    const sec=[...group(ps,u=>u.setor||'Sem setor')].map(([n,v])=>conjunto(v,n));
    const lista=ps.map(x=>conjunto([x],x.nome)).sort((a,b)=>(b.pago??-1)-(a.pago??-1));
    const abrir=x=>x.arr.length===1?detalhePessoa(x.arr[0]):modal(x.nome,()=>table(['Pessoa','Cargo','Pago','Pendente'],lista.filter(l=>x.arr.includes(l.arr[0])).map(l=>[btn(l.nome,()=>detalhePessoa(l.arr[0]),'iaLink'),safe(l.arr[0].cargo),money(l.pago),money(l.pend)])));
    const check=()=>modal('Pagamentos a conferir',()=>note('Sem atribuição automática. Podem incluir encargos, lotes e valores sem identidade confirmada. Não somar ao pago individual.')+table(['Data','Origem','Documento','Motivo','Valor'],abertos.map(x=>[dat(x.data),E(x.empresa),E(x.documento),E(x.motivo),money(x.valor)])));
    const detalhePend=()=>modal('Pendências por vencimento',()=>table(['Pessoa','Data','Rubrica','Saldo'],r.linhas.filter(x=>x.tipo==='pendente').map(x=>[btn(ps.find(u=>u.id===x.pessoaId)?.nome,()=>detalhePessoa(ps.find(u=>u.id===x.pessoaId)),'iaLink'),dat(x.data),E(x.descricao),money(x.valor)])));
    const n=group(r.diretos,x=>x.pessoaId).size;
    card('Pago às pessoas',r.pago,periodoValido(q)?a.pago:null,n+' pessoas · '+r.diretos.length+' baixas',1,'money',null,null);
    card('Folha paga',r.pago==null?null:r.folha,a.pago==null?null:a.folha,'Pela data da baixa',0,'money',null,null);
    card('Outros repasses',r.pago==null?null:r.outros,a.pago==null?null:a.outros,'Direto à pessoa',3,'money',null,null);
    card('Pendente',r.pendente,null,r.nPend?r.nPend+' títulos · inclui a vencer':'Sem pendência vinculada',4,'money',detalhePend,true);
    card('Custo identificado',r.custo,null,'Parcial · competência',2);
    graph('Pagamentos por mês','Últimos seis meses · folha e demais repasses diretos',['Folha','Outros repasses'],seriesData(pe=>{const t=porIds(ps,pe);return t.pago!=null?[t.folha,t.outros]:[];}),'stack');
    graph('Quanto cada setor recebeu?','Cadastro atual do RH · abra um setor para ver a equipe',['Pago'],top(sec,'pago').map(x=>({nome:x.nome,dados:[x.pago],cor:1,fn:()=>abrir(x)})),'rank',size);
    if(r.nPend)alert('Há '+r.nPend+' títulos pendentes',money(r.pendente)+' no período. Confira a data antes de considerar atraso.','Ver pendências',detalhePend,4,r.pendente);
    if(abertos.length)alert(abertos.length+' registros a conferir','Total da operação sem atribuição individual suficiente ou com divergência.','Conferir documentos',check,2);
    alert('Custo parcial por competência','Rubricas com vínculo confirmado. Encargos sem identificação individual e provisões ficam separados.','Abrir rubricas',()=>modal('Rubricas identificadas',()=>mini(breakdown(r.custos,'rubrica'))),3);
    const por=btn('Por funcionário',()=>update({por:'pessoa'}),!setores?'sel':'')+btn('Por setor',()=>update({por:'setor'}),setores?'sel':'');
    const resultado=setores?sec.sort((a,b)=>(b.pago||0)-(a.pago||0)):lista;
    const head=setores?[['nome','Setor','t'],['efetivos','Com baixa','n'],['pago','Pago'],['custo','Custo parcial'],['extras','Horas extras'],['pend','Pendente'],['os','OS no PCP','n']]:
      [['nome','Funcionário','t'],['pago','Total pago'],['ultimo','Última baixa','data'],['pend','Pendente'],['custo','Custo parcial'],['setor','Setor','t'],['os','OS no PCP','n'],['situacao','Situação','t']];
    const mesRH=series(6).map(m=>{const x=porIds(ps,m),d=dre(m);return [br(month(m.ate)),money(x.custo),money(d.receitaLiquida),pct(ratio(x.custo,d.receitaLiquida))];});
    const detalhar=(setores?analisarEquipe(ps,sec,r):'')+conferirRH()+producao(ps)+disclosure('Composição por competência e participação na receita',
      mini(breakdown(r.custos,'rubrica'))+table(['Mês','Custo parcial','Receita líquida','Participação'],mesRH)+note('O histórico de lotação e a autoria operacional individual não estão comprovados. Não rateamos entregas coletivas, nem vinculamos nomes de vendedores ao RH.'));
    tab('Extrato da equipe',head,resultado,abrir,'Busque por nome ou matrícula. O traço indica ausência de confirmação. O filtro mantém pagamentos, estornos, pendências, custos, OS e pagamentos do período comparado.',`<div class="iaTools">${por}</div>`+detalhar);
  }


  function resumo(xs,item=false){
    const v=M.vendas(xs);
    const familias=item==='familia';
    const arr=[...group(xs,kPedido).values()].map(linhas=>{
      const x=linhas[0],vinculo=D.adicional.mapa[x.ordemId];
      const completa=vinculo&&linhas.length===vinculo.quantidade;
      const valido=completa&&(!item||vinculo[familias?'familia':'produto']);
      return {...x,valorOS:sum(linhas,z=>z.liquido),custoOS:valido?x.custoOS:null};
    });
    const ok=arr.filter(x=>!x.revisar&&x.custoOS>0&&num(x.fixoOS)&&x.fixoOS>=0&&x.custoOS>=x.fixoOS);
    const liq=x=>x.valorOS;
    const base=known(ok,liq),margem=known(ok,x=>liq(x)-x.custoOS+x.fixoOS),final=known(ok,x=>liq(x)-x.custoOS);
    const positivo=sum(arr,x=>Math.max(0,liq(x))),coberto=sum(ok,x=>Math.max(0,liq(x)));
    return {...v,base,contribuicao:margem,margem:ratio(margem,base),final,cobertura:ratio(coberto,positivo),faltam:arr.length-ok.length,semCusto:round(positivo-coberto)};
  }
  const porItem=()=>s.view==='produtos'||s.filtros.produtoId||s.filtros.unidade?true:s.filtros.familia?'familia':false;
  const vendasEm=(xs,pe)=>xs.filter(x=>between(x.data,pe));
  const metodo='Contribuição comercial estimada pela venda líquida de desconto menos o custo da OS, excluindo o fixo rateado. Comissão e tributos já integram o custo. Margem sobre vendas cobertas. Sem rateio de custo entre produtos de uma mesma ordem.';
  function listaTitulos(c){
    return facts([['Saldo em aberto',money(c.saldo)],['Vencido',money(c.vencido)],['Vence hoje',money(c.hoje)],['A vencer',money(c.futuro)],['Recebido no recorte',money(c.recebido)],['Pago em dia',money(c.emDia)],['Pago em atraso',money(c.tardio)],['Prazo concedido',fmt(c.concedido,1)+' dias'],['Prazo efetivo',fmt(c.efetivo,1)+' dias'],['Atraso ponderado',fmt(c.atrasoMedio,1)+' dias']])+
      note('Pontualidade sobre '+money(c.exigido)+' exigíveis no período, descontados os abatimentos comprovados até o vencimento. Em valor '+pct(c.pontual)+' e em parcelas '+pct(c.pontualN)+'. Saldos históricos parciais quando falta a composição.')+
      table(['Título / parcela','Vencimento','Principal','Saldo','Situação','OS','Baixas'],[...c.titulos].sort((a,b)=>(b.saldo||0)-(a.saldo||0)).map(t=>[
        disclosure(String(t.id)+' / '+(t.parcela??'—'),note([t.empresa,t.cliente,t.vinculo].join(' · '))+
          facts([['Emissão',dat(t.emissao)],['Nota no título',t.nota||'Sem referência'],['Juros',money(t.juros)],['Multa',money(t.multa)],['Desconto financeiro',money(t.desconto)],['Exigível no vencimento',money(t.exigivel?t.valorExigivel:null)]])),
        dat(t.vencimento),money(t.valor),money(t.saldo),pill(t.situacao+(t.faixa?' · '+t.atraso+' d':''),t.faixa?'iaBad':''),safe(t.pedido||t.pedidos?.join(', ')),
        t.pg.length?disclosure(fmt(t.pg.length)+' baixas',t.pg.map(b=>note(`${dat(b.data)} · ${money(b.valor)} · ${b.id}`)).join('')):'—']));
  }
  const mostrarTitulos=(c,t='Títulos e baixas')=>modal(t,()=>note(label(p))+listaTitulos(c));
  function ordem(x){
    const arr=items.filter(i=>kPedido(i)===kPedido(x)),c=carteira(vinculos(arr),p);
    modal('OS '+x.pedido+' · '+x.cliente,()=>note([x.empresa,x.vendedora,'Aprovação '+dat(x.data),'Entrega '+dat(x.entrega),'Faturamento da OS '+dat(x.faturamento)].join(' · '))+
      facts([['Bruto',money(x.brutoOS)],['Desconto',money(x.descontoOS)],['Venda',money(x.valorOS)],['Custo ERP',money(x.custoOS)],['Materiais',money(x.materiaPrimaOS)],['Terceiros',money(x.terceirosOS)],['Comissão',money(x.comissaoOS)],['Tributos',money(x.tributosOS)],['Fixos rateados',money(x.fixoOS)],['Contribuição estimada',money(resumo(arr).contribuicao)]])+
      note(metodo)+table(['Família','Produto','Modelo','Qtd.¹','Bruto','Desconto','Líquido'],arr.map(i=>[safe(i.familia),safe(i.produto),safe(i.modelo),fmt(i.quantidade,2),money(i.bruto),money(i.desconto),money(i.liquido)]))+note('¹ Unidade física sem confirmação. O valor da OS não comprova o valor fiscal.')+
      '<h3>Parcelas com vínculo único</h3>'+listaTitulos(c));
  }
  const tabelaItens=arr=>table(['Pedido','Data','Cliente','Produto','Vendedora','Desconto','Venda'],arr.map(x=>[btn('OS '+x.pedido,()=>ordem(x),'iaLink'),dat(x.data),safe(x.cliente),safe(x.produto),safe(x.vendedora),money(x.desconto),money(x.liquido)]));
  function abrirItens(arr,title='Itens vendidos'){
    modal(title,()=>note(fmt(arr.length)+' linhas · '+money(known(arr,x=>x.liquido))+' · abra o pedido para conferir seus títulos.')+tabelaItens(arr));
  }
  function simular(xs){
    function cena(pp){
      const model=M.simular(xs,pp),a=resumo(xs,porItem());
      const valid=[...group(xs,kPedido).values()].filter(z=>resumo(z,porItem()).contribuicao!=null).flat();
      const plus=M.simular(valid,pp).ganho;
      const taxa=num(plus)&&a.base!=null?ratio(a.contribuicao+plus,a.base+plus):null;
      modal('Simular redução de desconto',()=>note('Cenário local · limite de desconto mínimo de 0%. Volume, custo e componentes da OS constantes. Sem alíquotas marginais comprovadas. A simulação não altera o ERP.')+
        input('Reduzir em pontos percentuais','number',pp,v=>cena(Math.min(100,Math.max(0,+v||0))),'min="0" max="100" step="0.5"')+
        facts([['Venda atual',money(a.valor)],['Venda simulada',money(model.depois.valor)],['Diferença',money(model.ganho)],['Margem atual',pct(a.margem)],['Margem simulada',pct(taxa)],['Cobertura do custo',pct(a.cobertura)]]));
    }
    cena(2);
  }
  function fichaComercial(r){
    const xs=r.arr,c=r.c,os=M.uniq(xs,kPedido),produto=s.view==='produtos';
    const cols=k=>breakdown(xs,k,'liquido');
    const detalhe=(name,k)=>disclosure(name,mini(cols(k),x=>abrirItens(x.arr,x.nome)));
    const porFamilia=[...new Set(xs.map(x=>x.familia))].map(nome=>{
      const arr=xs.filter(x=>x.familia===nome),v=resumo(arr,'familia'),ant=resumo(r.ant.filter(x=>x.familia===nome),'familia');
      return {nome,arr,...v,anterior:ant.valor,margemAntes:ant.margem};
    }).sort((a,b)=>b.valor-a.valor);
    const ficha=()=>modal(r.nome,()=>note([label(p),r.relacao,r.classe?'Classe '+r.classe:null,r.classeAnt?'Anterior '+r.classeAnt+' · posição '+r.posAnt:null].filter(Boolean).join(' · '))+
      facts([['Vendas',money(r.valor)],['Pedidos',fmt(r.pedidos)],['Ticket médio',money(r.ticket)],['Desconto',money(r.desconto)+' · '+pct(r.taxa)],['Contribuição estimada',money(r.contribuicao)],['Margem estimada',pct(r.margem)],['Margem anterior',pct(r.margemAnt)],['Venda sem custo',money(r.semCusto)],['Após fixos',money(r.final)],['Última compra',dat(xs.map(x=>x.data).sort().at(-1))],['Maior OS',money(top(os,'valorOS',1)[0]?.valorOS)],['Clientes',fmt(r.clientes)]])+
      note(metodo)+`<div class="iaTools">${btn('Abrir pedidos',()=>abrirItens(xs))}${btn('Maiores descontos',()=>abrirItens(top(xs,'desconto',20),'Maiores descontos'))}${btn('Simular desconto',()=>simular(xs))}${!produto?btn('Ver títulos',()=>mostrarTitulos(c)):''}</div>`+
      (s.view==='equipe'?carteiraVendedora(r):'')+
      '<h3>Venda e margem por família</h3>'+table(['Família','Venda','Anterior','Desconto','Margem est.','Anterior','Cobertura'],porFamilia.map(x=>[btn(x.nome,()=>modal(x.nome,()=>mini(breakdown(x.arr,'produto','liquido'),z=>modal(z.nome,()=>mini(breakdown(z.arr,'cliente','liquido'),u=>abrirItens(u.arr,u.nome))))),'iaLink'),money(x.valor),money(x.anterior),pct(x.taxa),pct(x.margem),pct(x.margemAntes),pct(x.cobertura)]))+
      detalhe('Produtos por venda','produto')+detalhe('Clientes','cliente')+detalhe('Vendedoras','vendedora')+
      disclosure('Histórico de vendas',mini(breakdown(r.hist.map(x=>({...x,mes:month(x.data)})),'mes','liquido'),z=>abrirItens(z.arr)))+
      disclosure('Itens e pedidos',tabelaItens(xs))+(!produto?disclosure('Títulos e baixas',listaTitulos(c)):note('Não atribuímos a dívida de um pedido a um único produto.')));
    ficha();
  }
  function comercial(){
    const cliente=s.view==='clientes',produto=s.view==='produtos',vendedora=s.view==='equipe';
    const nome=cliente?'cliente':produto?'produto':'vendedora',chave=nome+'Id';
    const all=items.filter(filtroItem),xs=vendasEm(all,p),an=vendasEm(all,q),v=resumo(xs,porItem()),ant=resumo(an,porItem());
    const hist=group(all.filter(x=>x.data<=p.ate),x=>id(x[chave]));
    const c=scope(all,p),ct=group(c.titulos,t=>id(t.clienteId));
    if(cliente)for(const [k,ts] of ct)if(!hist.has(k)&&ts.some(t=>t.saldo>0||t.exigivel||t.pg.some(b=>between(b.data,p))))hist.set(k,[]);
    const arr=[];
    for(const [key,h] of hist){
      const atual=vendasEm(h,p),antiga=vendasEm(h,q),last=h.filter(x=>x.data<p.de).map(x=>x.data).sort().at(-1);
      const tx=cliente?ct.get(key)||[]:vendedora?vinculos(h):[];
      const conta=carteira(tx,p);
      if(!atual.length&&!antiga.length&&!conta.saldo&&!conta.exigido&&!conta.recebido)continue;
      const b=resumo(antiga,porItem()),r=resumo(atual,porItem()),nomeLinha=h[0]?.[nome]||tx[0]?.cliente||'A identificar';
      const relacao=!cliente?'':!atual.length?'Sem compra no período':!last?'Primeira compra observada':M.days(p.de,last)>s.dias?'Reativado':'Recorrente';
      arr.push({id:key,nome:nomeLinha,...r,c:conta,arr:atual,hist:h,ant:antiga,relacao,anterior:b.valor,contribAnt:b.contribuicao,margemAnt:b.margem,taxaAnt:b.taxa,
        recebido:conta.recebido,vencido:conta.vencido,pontual:conta.pontual,pontualN:conta.pontualN,
        atraso:Math.max(0,...conta.vencidos.map(z=>z.atraso)),info:atual[0]?.familia});
    }
    const curva=(xs,k)=>M.abc(xs,k,s.abcA/100,s.abcB/100);
    const previa=new Map(curva(arr,s.curva==='valor'?'anterior':'contribAnt').map(x=>[x.id,x]));
    const classes=new Map(curva(arr,'contribuicao').map(x=>[x.id,x.classe]));
    const fora=[...group(xs,kPedido).values()].filter(z=>resumo(z,porItem()).contribuicao==null).flat();
    const lista=curva(arr,s.curva).map(x=>({...x,classeAnt:previa.get(x.id)?.classe,posAnt:previa.get(x.id)?.pos,classeMC:classes.get(x.id)}));
    const venda=()=>card('Venda após desconto',v.valor,ant.valor,fmt(v.pedidos)+' pedidos',0,'money',()=>abrirItens(xs));
    const margem=()=>card('Margem estimada',v.margem,ant.margem,pct(v.cobertura)+' com custo',1,'pct');
    const divida=()=>card('Saldo vencido',c.vencido,null,pct(c.risco)+' do saldo aberto',4,'money',()=>mostrarTitulos(c),true);
    const base=lista.filter(x=>x[s.curva]>0),classeA=base.filter(x=>x.classe==='A');
    const classePct=k=>ratio(sum(base.filter(x=>x.classe===k),x=>x[s.curva]),sum(base,x=>x[s.curva]));
    const valorA=top(lista.filter(x=>x.vencido>0&&x.classe==='A'),'vencido',1)[0];
    const abrir=x=>fichaComercial(x);
    const verCaso=(x,txt)=>alert(x.nome,txt,'Ver ficha',()=>abrir(x),2);
    if(cliente){
      card('Clientes com venda',v.clientes,an.length?ant.clientes:null,fmt(v.pedidos)+' pedidos',3,'n');
      card('Dez maiores',ratio(sum(top(lista,'valor',10),x=>x.valor),v.valor),null,'Das vendas do recorte',0,'pct');
      card('Pontualidade',c.pontual,null,pct(c.pontualN)+' por parcela',5,'pct',()=>mostrarTitulos(c));
      divida();margem();
      if(valorA)verCaso(valorA,money(valorA.vencido)+' vencidos na classe A. Maior atraso de '+valorA.atraso+' dias.');
      const atraso=top(lista,'vencido',1)[0];
      if(atraso?.vencido>0&&atraso!==valorA)verCaso(atraso,'Maior saldo vencido de '+money(atraso.vencido)+'.');
      const buckets=M.faixas.map(nome=>{
        const ts=c.vencidos.filter(t=>t.faixa===nome);
        return {nome:nome+' dias',dados:[sum(ts,t=>t.saldo)],cor:4,fn:()=>mostrarTitulos(carteira(ts,p),nome+' dias de atraso')};
      });
      graph('Há quanto tempo está vencido?','Saldo na data de corte · clique para ver os títulos',['Vencido'],buckets,'rank',size);
    }else if(produto){
      venda();card('Contribuição estimada',v.contribuicao,ant.contribuicao,'Ordens de produto único',1);margem();
      card('Participação A',classePct('A'),null,'Sobre a base positiva',3,'pct');
      card('Sem custo individual',v.semCusto,ant.semCusto,fmt(v.faltam)+' ordens sem divisão',4,'money',()=>abrirItens(fora),true);
      graph('Contribuição por família','OS de família única · sem divisão de custos',['Contribuição'],treport([...group(xs,x=>x.familia)].map(([nome,arr])=>({nome,arr,valor:resumo(arr,'familia').contribuicao})),z=>abrirItens(z.arr,z.nome)),'rank',size);
      const a=lista.find(x=>x.classe==='A'&&x.classeMC==='C');if(a)verCaso(a,'Classe A na base selecionada e C em contribuição documentada. Verifique a cobertura de custo.');
    }else{
      venda();card('Desconto ponderado',v.taxa,ant.taxa,money(v.desconto)+' concedidos',2,'pct',()=>simular(xs),true);margem();
      const cc=carteira(vinculos(all),p);
      card('Recebido com OS',cc.recebido,null,'Baixas no período',5,'money',()=>mostrarTitulos(cc));
      card('Vencido com OS',cc.vencido,null,pct(cc.risco)+' da carteira vinculada',4,'money',()=>mostrarTitulos(cc));
      graph('Vendas por carteira','Abra a vendedora para explorar famílias e pedidos',['Venda'],treport(lista,abrir),'rank',size);
      graph('Desconto e margem estimada','Pedidos com custo · eixo horizontal mostra desconto',['Desconto','Margem'],[...group(xs,kPedido).values()].map(z=>({x:z[0],m:resumo(z,porItem()).margem})).filter(({x,m})=>x.brutoOS>0&&x.descontoOS>=0&&m!=null).map(({x,m})=>({nome:'OS '+x.pedido,dados:[x.descontoOS/x.brutoOS,m],fn:()=>ordem(x)})),'scatter');
      const perdeu=lista.find(x=>x.anterior>0&&x.valor>x.anterior&&num(x.margem)&&num(x.margemAnt)&&x.margem<x.margemAnt);
      if(perdeu)verCaso(perdeu,'Venda cresceu '+pct(delta(perdeu.valor,perdeu.anterior))+' e a margem estimada caiu '+fmt((perdeu.margemAnt-perdeu.margem)*100,1)+' p.p.');
      for(const [k,t] of [['desconto','Maior desconto em reais'],['taxa','Maior taxa ponderada']]){
        const x=top(lista,k,1)[0];if(x)verCaso(x,t+' de '+(k==='taxa'?pct(x[k]):money(x[k]))+'.');
      }
    }
    if(!vendedora){
      const graf={title:'Curva ABC por '+(s.curva==='valor'?'venda':'contribuição'),subtitle:['A','B','C'].map(k=>k+' · '+pct(classePct(k))).join('     /     ')+' · primeiras 12 posições',labels:['Valor','Acumulado'],kind:'pareto',format:money,
        data:base.slice(0,12).map((x,i)=>({nome:String(i+1),info:x.nome,cor:x.classe==='A'?0:x.classe==='B'?2:3,dados:[x[s.curva],x.acum],fn:()=>abrir(x)}))};
      graphs.unshift(graf);
      const negativo=top(lista.filter(r=>r.margem<0),'valor',1)[0];if(negativo)verCaso(negativo,'Margem comercial estimada de '+pct(negativo.margem)+' com cobertura de '+pct(negativo.cobertura)+'.');
      if(v.faltam)alert('Cobertura de custo parcial',money(v.semCusto)+' sem custo individual utilizável. Esses valores não entram na margem.','Ver itens',()=>abrirItens(fora),2);
    }
    const extra=vendedora?btn('Simular desconto',()=>simular(xs),'sel'):select('Curva ABC',[['valor','Venda'],['contribuicao','Contribuição']],s.curva,v=>update({curva:v}));
    const matrix=()=>cliente?table(['Classe','Clientes','Exigível','Pago no prazo','Pontualidade','Vencido'],['A','B','C','Sem base'].map(k=>{
      const cls=lista.filter(x=>x.classe===k),t=carteira(cls.flatMap(x=>x.c.titulos),p);
      return [k,fmt(cls.length),money(t.exigido),money(t.emDia),pct(t.pontual),money(t.vencido)];})):
      table(['Carteira / produto','Venda','Contribuição','Margem','Cobertura'],lista.filter(x=>x.valor>0).map(x=>[btn(x.nome,()=>abrir(x),'iaLink'),money(x.valor),money(x.contribuicao),pct(x.margem),pct(x.cobertura)]));
    const cols=[['nome',cliente?'Cliente':produto?'Produto':'Vendedora','t'],...vendedora?[]:[['classe','ABC','classe']],['valor','Venda'],
      ...cliente?[['vencido','Vencido'],['pontual','Em dia','pct'],['atraso','Dias','n']]:[['taxa','Desc.','pct'],['margem','Margem','pct']],
      ['contribuicao','Contribuição'],['cobertura','Cobertura','pct'],['desconto','Desconto'],['pedidos','Pedidos','n'],['anterior','Anterior'],
      ...vendedora?[['recebido','Recebido'],['vencido','Vencido']]:[['acum','Acum.','pct'],['classeAnt','ABC ant.','t'],['posAnt','Pos. ant.','n'],['classeMC','ABC contrib.','t']],
      ...cliente?[['margem','Margem','pct'],['pontualN','Em dia por parcela','pct'],['relacao','Frequência','t']]:[]];
    tab(vendedora?'Carteiras comerciais':produto?'Produtos e serviços':'Carteira de clientes',cols,lista,abrir,
      cliente?'O filtro de situação afeta apenas os títulos. Filtros comerciais restringem os títulos a ordens completas com vínculo único.':
      vendedora?'Recebido e vencido só consideram ordens completas com uma OS por título. O custo comercial inclui comissão e tributos uma única vez.':'A estimativa usa apenas itens com custo comprovado. A unidade física não veio no cadastro.',
      `<div class="iaTools">${extra}${btn('Ver matriz',()=>modal(cliente?'Pontualidade por classe':'Venda e rentabilidade',matrix))}</div>`+disclosure('Critérios e cobertura',note(metodo)+note('Base positiva '+money(sum(base,x=>x[s.curva]))+' · ajustes '+money(sum(lista.filter(x=>x[s.curva]<0),x=>x[s.curva]))+' · sem base '+fmt(lista.filter(x=>!num(x[s.curva])).length)+' registros. A faixa usa o acumulado anterior a cada linha.')));
  }


  const comparavel=pe=>s.base==='caixa'||pe.de.endsWith('-01')&&(pe.ate===D.data||pe.ate===M.end(pe.ate));
  function gastos(pe,filter=false){
    const t=filter?D.financeiro.pagar.filter(x=>match(x)):D.financeiro.pagar;
    return M.despesas(t,pe,s.base);
  }
  function documentos(xs,title='Documentos',pe=p){
    modal(title,()=>note(`${label(pe)} · ${s.base==='caixa'?'Data da baixa':'Competência'} · ${money(known(xs,x=>x.valor))}`)+
      table(['Data','Fornecedor','Plano de contas','Título','Origem','Valor'],xs.map(x=>[dat(x.data),safe(x.fornecedor),
        disclosure(x.nomeConta||x.grupo,note([x.conta,x.contaERP,x.centro,x.natureza,x.descricao].filter(Boolean).join(' · '))),
        disclosure(x.id+' / '+(x.parcela??'—'),note('Vencimento '+dat(x.vencimento)+' · baixa '+(x.baixa||'—')+' · saldo '+money(x.saldo))),safe(x.empresa),money(x.valor)])));
  }
  function compararGastos(xs,old,k){
    const a=breakdown(xs,k),b=periodoValido(q)&&comparavel(q)?breakdown(old,k):[];
    return [...new Set([...a,...b].map(x=>x.nome))].map(nome=>{
      const x=a.find(r=>r.nome===nome),y=b.find(r=>r.nome===nome),arr=x?.arr||[],ant=y?.arr||[];
      const valor=x?.valor??0,anterior=periodoValido(q)&&comparavel(q)?y?.valor??0:null;
      return {nome,valor,anterior,arr,ant,mudou:diff(valor,anterior),taxa:delta(valor,anterior),n:group(arr,r=>M.code(r,'id')).size,part:ratio(valor,sum(xs,r=>r.valor))};
    }).sort((a,b)=>b.valor-a.valor);
  }
  function despesas(){
    const a=gastos(p,true),b=gastos(q,true),d=dre(p),comp=s.base==='competencia';
    const desvios=compararGastos(a.sem,b.sem,'rotuloConta').sort((a,b)=>b.mudou-a.mudou);
    const grupos=breakdown(a.sem,'grupo').slice(0,4).map(x=>x.nome);
    const recorrente=new Set();
    const hist=series(6).map(pe=>periodoValido(pe)?gastos(pe,true).sem:[]);
    const par=x=>JSON.stringify([x.fornecedorId||x.fornecedor,x.conta]);
    for(const [id,arr] of group(hist.flat(),par))if(group(arr,x=>month(x.data)).size>=3)recorrente.add(id);
    const rec=a.sem.filter(x=>recorrente.has(par(x)));
    const possiveis=[...group(a.sem,x=>JSON.stringify([par(x),x.empresa,x.data,x.valor])).values()].filter(arr=>new Set(arr.map(x=>x.id)).size>1).flat();
    function abrir(x){
      const z=compararGastos(x.arr,x.ant,s.categoria==='fornecedor'?'rotuloConta':'fornecedor');
      modal(x.nome,()=>facts([['Atual',money(x.valor)],['Anterior',money(x.anterior)],['Variação',money(x.mudou)],['Participação',pct(x.part)]])+
        table([s.categoria==='fornecedor'?'Conta':'Fornecedor','Documentos','Atual','Anterior','Variação','Part.'],z.map(u=>[btn(u.nome,()=>documentos(u.arr,u.nome),'iaLink'),fmt(u.n),money(u.valor),money(u.anterior),pct(u.taxa),pct(u.part)]))+
        `<div class="iaTools">${btn('Documentos atuais',()=>documentos(x.arr,x.nome))}${btn('Documentos anteriores',()=>documentos(x.ant,x.nome,q))}</div>`);
    }
    const chave=s.categoria==='conta'?'rotuloConta':s.categoria;
    const linhas=compararGastos(a.sem,b.sem,chave);
    const ma=desvios.find(x=>x.mudou>0);
    card('Sem pessoal',a.linhas.length?a.gastos:null,periodoValido(q)&&comparavel(q)&&b.linhas.length?b.gastos:null,comp?'Por competência':'Por baixa',0,'money',()=>documentos(a.sem),true);
    card('Sobre a receita',ratio(a.gastos,d.receitaLiquida),null,comp?'Sem receita líquida apurada':'Receita líquida da DRE',3,'pct');
    card('Recorrentes',known(rec,x=>x.valor),null,'Em ≥ 3 dos últimos 6 meses',5,'money',()=>documentos(rec));
    card('Maior aumento',ma?.mudou,null,ma?.nome||'Sem alta comprovada',2,'money',ma?()=>abrir(ma):null);
    card('A classificar',known(a.pendentes,x=>x.valor),null,fmt(a.pendentes.length)+' registros separados',4,'money',()=>documentos(a.pendentes));
    graph('Despesas por grupo','Últimos seis meses · exclui folha, produção e movimentos financeiros',[...grupos,'Outros'],series().map((pe,i)=>{
      const arr=hist[i];return {nome:pe.nome,dados:arr.length?[...grupos.map(g=>sum(arr.filter(x=>x.grupo===g),x=>x.valor)),sum(arr.filter(x=>!grupos.includes(x.grupo)),x=>x.valor)]:[]};
    }),'stack');
    graph('Quais contas mais mudaram?',label(q)+' · variação absoluta em reais',['Variação'],[...desvios].sort((a,b)=>Math.abs(b.mudou)-Math.abs(a.mudou)).map(x=>({nome:x.nome,dados:[x.mudou],fn:()=>abrir(x)})),'delta',size);
    if(ma)alert(ma.nome,'Aumento de '+money(ma.mudou)+' no recorte. Abra a composição por fornecedor para conferir as notas.','Comparar fornecedores',()=>abrir(ma),2,ma.mudou);
    if(possiveis.length)alert('Repetições para revisar',possiveis.length+' registros com valor, data, empresa, fornecedor e conta iguais.','Conferir títulos',()=>documentos(possiveis),4);
    if(a.pendentes.length)alert('Classificação pendente',money(a.pendente)+' separados das despesas confirmadas.','Ver documentos',()=>documentos(a.pendentes),2,a.pendente);
    const ponte=()=>facts([['Sem pessoal',money(a.gastos)],['Pessoal',money(a.folha)],['A classificar',money(a.pendente)],['Soma do recorte',money(a.total)]])+
      note('Classificação pelo plano de contas do Mubisys. Pessoal inclui a raiz de funcionários, adicionais e horas extras. Recorrência considera a mesma conta e fornecedor em pelo menos três dos seis meses. Sem orçamento aprovado comparável.')+
      mini(breakdown(a.linhas.filter(x=>x.tipo==='outros'),'grupo'),x=>documentos(x.arr,x.nome));
    tab('Composição das despesas',[['nome','Descrição','t'],['valor','Atual'],['anterior','Anterior'],['mudou','Diferença'],['taxa','Variação','pct'],['n','Títulos','n'],['part','Part.','pct']],linhas,abrir,
      'Abra uma linha para comparar fornecedores e consultar os documentos. A recorrência usa os seis meses até a data de corte.',
      `<div class="iaTools">${select('Agrupar por',[['conta','Conta'],['grupo','Grande conta'],['fornecedor','Fornecedor'],['natureza','Natureza'],['centro','Centro de custo']],s.categoria,x=>update({categoria:x}))}${btn('Conferir composição',()=>modal('Perímetro das despesas',ponte))}</div>`+disclosure('Total e grupos fora das despesas',ponte()));
  }
  function fiscal(pe){
    if(!pe.de.endsWith('-01')||pe.ate!==M.end(pe.ate)&&pe.ate!==D.data)return null;
    return DREAnalise.soma(M.months(pe).map(m=>D.meses[m]?.fiscal?.valor));
  }

  function conferirCaixa(c,soAviso=false){
    const eventos=state.records.flatMap(r=>r.eventos||[]).filter(x=>x.natureza==='entrada'&&between(x.data,p));
    const meses=new Set(eventos.map(x=>month(x.data)));
    if(!meses.size)return note('Sem eventos individuais da DRE para conferir este intervalo.');
    const k=(titulo,baixa)=>JSON.stringify([String(titulo),String(baixa)]);
    const m=new Map(eventos.map(e=>[k(e.tituloId,e.pagamentoId),e]));
    const disponiveis=c.pagamentos.filter(b=>meses.has(month(b.data)));
    const fora=disponiveis.filter(b=>{
      const ref=m.get(k(b.t.id,b.id));
      return !ref||ref.data!==b.data||Math.round(ref.valor*100)!==Math.round(b.valor*100);
    });
    const semPar=new Set(fora),soma=sum(fora,b=>b.valor),comum=sum(disponiveis.filter(x=>!semPar.has(x)),b=>b.valor);
    const ficha=()=>modal('Baixas a conferir com a DRE',()=>note('O coletor de caixa da DRE busca títulos pagos. O financeiro também registra baixas parciais em títulos que continuam em aberto. Confira o mesmo título e o ID de cada baixa antes de ajustar a classificação.')+
      table(['Título','Baixa','Data','Cliente','Recebido','Saldo atual','Estado no ERP'],fora.map(b=>[btn(b.t.id,()=>mostrarTitulos(carteira([b.t],p),b.t.cliente),'iaLink'),safe(b.id),dat(b.data),safe(b.t.cliente),money(b.valor),money(b.t.saldo),safe(b.t.status)])));
    if(fora.length)alert(fmt(fora.length)+(fora.length===1?' baixa a conferir':' baixas a conferir'),money(soma)+' do financeiro sem correspondência integral nos eventos da DRE.','Conferir baixas',ficha,2,soma);
    if(soAviso)return;
    return disclosure('Recebimentos e carga da DRE · '+money(soma)+' a conferir',
      facts([['Baixas na consulta',money(c.recebido)],['Correspondência confirmada',money(comum)],['A conferir',money(soma)],['Sem eventos do mês',money(diff(c.recebido,round(soma+comum)))]])+
      note('Vínculo por título, baixa, valor e data. Só os meses com eventos individuais entram na conferência. Nenhuma diferença altera o resultado automaticamente.')+(fora.length?btn('Conferir baixas',ficha):''),false);
  }


  function receitas(){
    const all=items.filter(filtroItem),xs=vendasEm(all,p),a=M.vendas(xs),b=M.vendas(vendasEm(all,q)),c=scope(all,p);
    const cohort=carteira(vinculos(xs),p),filtrado=Object.keys(s.filtros).length>0;
    const ft=pe=>filtrado?null:fiscal(pe);
    const orcs=(D.comercial.orcamentos||[]).filter(o=>between(o.data,p)&&match(o));
    const ev=(k,pe=p)=>all.filter(x=>between(x[k],pe));
    const event=(k,pe=p)=>known(ev(k,pe),x=>x.liquido);
    const cancel=(D.comercial.canceladas||[]).filter(x=>between(x.data,p)&&match(x));
    const d=dre(p),ant=dre(q);
    card('Vendas aprovadas',a.valor,b.valor,a.pedidos+' ordens',0,'money',()=>abrirItens(xs));
    card('Faturamento fiscal',ft(p),ft(q),filtrado?'Só no consolidado':'Notas de venda e serviço',5,'money',()=>go('dre'));
    card('OS entregues',event('entrega'),event('entrega',q),'Por data de entrega',3,'money',()=>abrirItens(ev('entrega')));
    card('Recebido',c.recebido,periodoValido(q)?scope(all,q).recebido:null,'Baixas operacionais',1,'money',()=>mostrarTitulos(c));
    card('A receber',c.saldo,null,'Saldo na data de corte',2,'money',()=>mostrarTitulos(c));
    graph('Como cada evento evoluiu?','Cada série segue sua própria data · períodos mensais',['Aprovação','Fiscal','Entrega','Baixa'],seriesData(m=>[event('data',m),ft(m),event('entrega',m),scope(all,m).recebido]),'line');
    const cats=breakdown(xs,'familia','liquido');
    graph('Vendas por família','Valor após descontos · clique para abrir os itens',['Venda'],treport(cats,x=>abrirItens(x.arr,x.nome)),'rank',size);
    const vendaRec=new Set(xs.map(kPedido)),ordens=new Set(all.map(kPedido));
    const pagos=tipo=>c.pagamentos.filter(b=>(vendaRec.has(kPedido(b.t))?1:ordens.has(kPedido(b.t))?2:3)===tipo);

    const base=[
      ['Orçamentos emitidos',known(orcs,x=>x.liquido),()=>modal('Orçamentos',()=>mini(breakdown(orcs,'situacao','liquido')))],
      ['Vendas por aprovação',a.valor,()=>abrirItens(xs)],['OS com faturamento',event('faturamento'),()=>abrirItens(ev('faturamento'))],
      ['Faturamento fiscal',ft(p),()=>go('dre')],['Entrega de OS',event('entrega'),()=>abrirItens(ev('entrega'))],
      ['Receita líquida da DRE',filtrado?null:d.receitaLiquida,()=>go('dre')],['Recebimentos operacionais',c.recebido,()=>mostrarTitulos(c)]
    ];
    const safras=facts([['Aprovado',money(a.valor)],['OS c/ faturamento até o corte',money(known(xs.filter(x=>x.faturamento&&x.faturamento<=p.ate),x=>x.liquido))],['Entregue até o corte',money(known(xs.filter(x=>x.entrega&&x.entrega<=p.ate),x=>x.liquido))],['Recebido até o corte',money(known(cohort.titulos.flatMap(t=>t.pg),z=>z.valor))],['Saldo vinculado',money(cohort.saldo)],['Canceladas à parte',money(known(cancel,x=>x.liquido))]])+
      note('A data de faturamento da OS identifica a etapa. Entregas e faturamento de OS cobrem aprovações desde janeiro de 2026. O total fiscal vem das notas agregadas. As séries se sobrepõem e não devem ser somadas.')+
      facts([['Baixas de OS deste recorte',money(known(pagos(1),x=>x.valor))],['Outras safras',money(known(pagos(2),x=>x.valor))],['Sem vínculo único',money(known(pagos(3),x=>x.valor))]]);
    const cx=conferirCaixa(c);
    if(pagos(3).length)alert('Recebimentos sem OS única',money(sum(pagos(3),x=>x.valor))+' em '+pagos(3).length+' baixas ficam separados da conversão.','Ver títulos',()=>mostrarTitulos(carteira(M.uniq(pagos(3).map(x=>x.t),x=>M.code(x,'id')),p)),2);
    alert('Carteira das vendas aprovadas',fmt(a.pedidos)+' ordens e '+cohort.titulos.length+' títulos com vínculo único.','Ver conversão',()=>modal('Da aprovação ao recebimento',()=>safras),0);
    if(orcs.length)alert('Propostas do período',fmt(orcs.filter(o=>o.situacao==='ganho').length)+' ganhas e '+fmt(orcs.filter(o=>o.situacao==='aberto').length)+' abertas entre '+fmt(orcs.length)+' propostas.','Abrir propostas',base[0][2],1);
    tab('Eventos do período',[['nome','Evento','t'],['valor','Valor'],['regra','Referência','t']],base.map(([nome,valor,abrir],i)=>({nome,valor,abrir,regra:['Emissão','Aprovação','OS · data fiscal','Nota fiscal','Entrega','DRE · '+s.base,'Baixa'][i]})),x=>x.abrir(),
      'A consulta fiscal e a receita da DRE exigem um recorte consolidado mensal. As baixas podem incluir vendas de períodos anteriores.',cx+disclosure('Conversão da mesma carteira de pedidos',safras,true));
  }

  function gerenciais(){
    const hoje=vendasEm(items,p),antes=vendasEm(items,q);
    const titulos=carteira(titles,p),historico=periodoValido(q)?carteira(titles,q):null;
    const porCliente=group(titulos.titulos,x=>x.clienteId);
    function variacoes(k,nome,produto){
      const old=group(antes,x=>x[k]);
      return [...group(hoje,x=>x[k])].map(([codigo,arr])=>{
        const a=resumo(arr,produto),b=resumo(old.get(codigo)||[],produto);
        return {id:codigo,nome:arr[0][nome],arr,a,b,valor:a.valor,perda:num(a.margem)&&num(b.margem)?a.margem-b.margem:null};
      });
    }
    function perguntar(tipo){
      const cliente=tipo==='atraso',produto=tipo==='queda',vendas=tipo==='desconto';
      const key=cliente?'clienteId':produto?'produtoId':'vendedoraId';
      const list=variacoes(key,key.slice(0,-2),produto);
      if(cliente){
        const prev=group(historico?.titulos||[],x=>x.clienteId);
        const l=M.abc(list,'valor',s.abcA/100,s.abcB/100).filter(x=>x.classe==='A').map(x=>{
          const r=carteira(porCliente.get(x.id)||[],p),b=carteira(prev.get(x.id)||[],q);
          return {...x,r,b,maior:Math.max(0,...r.vencidos.map(t=>t.atraso))};
        }).filter(x=>x.r.vencido>0).sort((a,b)=>b.r.vencido-a.r.vencido);
        modal('Clientes A com atraso',()=>note('Classe A por venda. Pontualidade pelo principal exigível. Confira a evolução e abra os títulos antes de cobrar.')+
          table(['Cliente','Venda','Em dia','Em dia antes','Maior atraso','Vencido'],l.map(x=>[btn(x.nome,()=>mostrarTitulos(x.r,x.nome),'iaLink'),money(x.valor),pct(x.r.pontual),pct(x.b.pontual),x.maior+' dias',money(x.r.vencido)])));
        return;
      }
      const r=list.filter(x=>x.b.valor>0&&(vendas?x.a.valor>x.b.valor&&x.a.taxa<x.b.taxa:x.perda<0&&(produto||x.a.valor>x.b.valor)));
      modal(produto?'Produtos com queda de margem':vendas?'Mais vendas com menor desconto':'Mais venda e menor margem',()=>note(label(p)+' em relação a '+label(q)+'. '+metodo)+
        table([produto?'Produto':'Carteira','Atual','Anterior','Margem','Antes','Desc. atual','Antes','Cobertura'],r.map(x=>[btn(x.nome,()=>switchView(produto?'produtos':'equipe',{[key]:x.id}),'iaLink'),money(x.a.valor),money(x.b.valor),pct(x.a.margem),pct(x.b.margem),pct(x.a.taxa),pct(x.b.taxa),pct(x.a.cobertura)])));
    }
    return '<div class="iaTools">'+btn('Clientes A em atraso',()=>perguntar('atraso'))+
      btn('Produtos que perderam margem',()=>perguntar('queda'))+btn('Mais venda e menor margem',()=>perguntar('carteira'))+
      btn('Quem vendeu com menos desconto?',()=>perguntar('desconto'))+btn('Ver DRE',()=>go('dre'))+'</div>';
  }
  function carteiraVendedora(r){
    const ordens=M.uniq(r.arr,kPedido),propostas=D.comercial.orcamentos.filter(x=>id(x.vendedoraId)===r.id&&between(x.data,p)&&match(x,['situacao']));
    const completas=vinculos(r.arr),c=carteira(completas,p);
    const atuais=ordens.filter(x=>x.faturamento&&x.faturamento<=p.ate);
    const concluido=ordens.filter(x=>x.entrega&&x.entrega<=p.ate);
    const grupos=[...group(r.arr,x=>x.produtoId)].map(([k,ar])=>({nome:ar[0].produto,arr:ar,...resumo(ar,true)}));
    const porCusto=top(grupos,'contribuicao',5);
    const verPropostas=()=>modal('Orçamentos · '+r.nome,()=>note('Situação atual da safra por emissão. Somente uma versão por proposta.')+
      table(['Orçamento','Empresa','Emissão','Situação','Valor líquido','OS'],propostas.map(z=>[E(z.numero),E(z.empresa),dat(z.data),E(z.situacao),money(z.liquido),safe(z.pedido)])));
    const receb=carteira(vinculos(r.hist),p);
    return disclosure('Da venda ao recebimento · '+r.nome,
      facts([['OS com faturamento',money(known(atuais,x=>x.valorOS))],['OS entregues',money(known(concluido,x=>x.valorOS))],['A receber da safra',money(c.saldo)],['Vencido da safra',money(c.vencido)],['Vencido da carteira',money(receb.vencido)],['Comissões das OS',money(known(ordens,x=>x.comissaoOS))]])+
      note('Faturamento, entrega e comissão se referem às ordens inteiras. Os títulos precisam de vínculo único.')+
      (propostas.length?facts([['Propostas',fmt(propostas.length)],['Em aberto',fmt(propostas.filter(x=>x.situacao==='aberto').length)],['Conversão por quantidade',pct(ratio(propostas.filter(x=>x.situacao==='ganho').length,propostas.length))]])+btn('Ver orçamentos',verPropostas):note('Sem propostas comparáveis para este filtro.'))+
      btn('Quanto falta receber da safra?',()=>mostrarTitulos(c,'Pedidos aprovados no período'))+
      '<h3>Produtos com maior contribuição estimada</h3>'+table(['Produto','Venda','Contribuição','Cobertura'],porCusto.map(z=>[btn(z.nome,()=>abrirItens(z.arr,z.nome),'iaLink'),money(z.valor),money(z.contribuicao),pct(z.cobertura)])),false);
  }
  function analisarEquipe(ps,sec,r){
    const total=M.days(p.ate,p.de)+1;
    const efetivo=ps.filter(x=>x.admissao&&x.admissao<=p.ate&&(!x.desligamento||x.desligamento>=p.de));
    const dias=efetivo.reduce((n,x)=>n+Math.max(0,M.days(x.desligamento&&x.desligamento<p.ate?x.desligamento:p.ate,x.admissao>p.de?x.admissao:p.de)+1),0);
    const media=dias/total;
    const receita=dre(p).receitaLiquida;
    return facts([['Quadro médio¹',fmt(media,1)],['Custo médio parcial',money(ratio(r.custo,media))],['Horas extras pagas',money(known(sec,x=>x.extras))],['Custo / receita',pct(ratio(r.custo,receita))]])+
      note('¹ Dias de vínculo sobre dias do período, só para cadastros com datas válidas. A distribuição considera a lotação de hoje. Custo parcial por competência.');
  }


  function geral(){
    const d=dre(p),b=dre(q),c=carteira(titles,p),g=gastos(p),old=gastos(q),rh=porIds(D.rh.pessoas),comp=s.base==='competencia';
    const vendas=M.vendas(vendasEm(items,p)),ant=M.vendas(vendasEm(items,q));
    const raw=comp?'vendas':'receitaLiquida',mc=comp?'saldoParcial':'margemContribuicao';
    const rec=comp?'Faturamento fiscal':'Receita líquida',margem=comp?'Saldo parcial':'Contribuição';
    card(rec,d[raw],b[raw],comp?'Notas fiscais':'DRE de caixa',0,'money',()=>switchView('receitas'));
    card(margem,d[mc],b[mc],num(ratio(d[mc],d[raw]))?pct(ratio(d[mc],d[raw]))+' da receita':'Sem base mensal equivalente',1,'money',()=>go('dre'));
    card('Saldo vencido',c.vencido,null,pct(c.risco)+' da carteira em aberto',4,'money',()=>switchView('clientes'));
    card('Sem pessoal',g.linhas.length?g.gastos:null,periodoValido(q)&&comparavel(q)&&old.linhas.length?old.gastos:null,comp?'Por competência':'Despesas por baixa',2,'money',()=>switchView('despesas'),true);
    card('Pago às pessoas',rh.pago,porIds(D.rh.pessoas,q).pago,rh.diretos.length+' baixas vinculadas',3,'money',()=>switchView('pessoas'),null);
    graph('Como evoluiu o resultado?',(comp?'Competência fiscal · prévia':'Caixa gerencial')+' · seis meses até '+br(month(p.ate)),[rec,margem],seriesData(z=>{const d=dre(z);return [d[raw],d[mc]];}),'line');
    const compDRE=comp?[['vendas','Fiscal',1],['gastos','Gastos',-1]]:[['vendas','Receita bruta',1],['deducoes','Deduções',-1],['variaveis','Custos variáveis',-1],['fixas','Despesas fixas',-1],['receitasFinanceiras','Receita financeira',1],['despesasFinanceiras','Despesa financeira',-1]];
    const ponte=compDRE.map(([k,nome,sinal])=>({nome,valor:d[k],anterior:b[k],efeito:num(diff(d[k],b[k]))?sinal*diff(d[k],b[k]):null,abrir:()=>go('dre')}));
    const resultado=comp?'saldoParcial':'resultado',efeito=diff(d[resultado],b[resultado]);
    if(num(efeito)){
      const residuo=diff(efeito,sum(ponte,x=>x.efeito));
      if(residuo)ponte.push({nome:'Diferença a explicar',efeito:residuo,abrir:()=>go('auditoria')});
    }
    if(num(efeito))graph('O que mudou o resultado?',money(efeito)+' em relação ao recorte anterior',['Efeito'],ponte.map(x=>({nome:x.nome,dados:[x.efeito],cor:x.efeito<0?4:1,fn:x.abrir})),'rank',size);
    else graph('Onde está o risco de atraso?','Saldo vencido por cliente · posição em '+dat(p.ate),['Vencido'],treport(breakdown(c.vencidos,'cliente','saldo'),x=>mostrarTitulos(carteira(x.arr,p),x.nome)).map(x=>({...x,cor:4})),'rank',size);
    const rows=ponte.concat([{nome:comp?'Saldo parcial':'Resultado',valor:d[resultado],anterior:b[resultado],efeito,abrir:()=>go('dre')},
      {nome:'Vendas aprovadas',valor:vendas.valor,anterior:ant.valor,efeito:diff(vendas.valor,ant.valor),abrir:()=>switchView('receitas')}]);
    if(c.vencido)alert('Cobrança a revisar',money(c.vencido)+' em '+fmt(c.vencidos.length)+' títulos vencidos.','Abrir vencidos',()=>switchView('clientes',{situacao:'Vencido'}),4,c.vencido);
    if(!comp)conferirCaixa(c,true);
    const desp=compararGastos(g.sem,old.sem,'rotuloConta').sort((x,y)=>y.mudou-x.mudou)[0];
    if(desp?.mudou>0&&desp.arr.length)alert(desp.nome,'Aumento de '+money(desp.mudou)+' frente ao período anterior.','Conferir despesas',()=>switchView('despesas',{contaERP:id(desp.arr[0]?.contaERP)}),2,desp.mudou);
    if(rh.nPend)alert('Pendências da equipe',money(rh.pendente)+' em '+rh.nPend+' registros ainda em aberto.','Ver funcionários',()=>switchView('pessoas'),3,rh.pendente);
    tab('Resultado e composição',[['nome','Rubrica','t'],['valor','Atual'],['anterior','Anterior'],['efeito','Efeito em R$']],rows,x=>x.abrir(),
      'A DRE mensal só permite comparar meses completos. A linha de vendas aprovadas é independente do resultado. O traço indica falta de base equivalente.',
      gerenciais());
  }


  function fontes(){
    modal('Fontes, cobertura e conferência',()=>{
      const c=D.comercial,f=D.financeiro,h=D.rh,{hora,aviso}=coleta(D);
      return note(`Posição de ${dat(D.data)} · Coleta de ${hora}. ${aviso?aviso+'. ':''}Impresilk + Universo · acesso restrito à Direção.`)+
        table(['Leitura','Fonte e chave','Cobertura','Situação'],[
          ['Vendas','Mubisys · ordem e item',fmt(c.ordens.length)+' OS desde '+dat(D.inicio),'Disponível'],
          ['Recebimentos','Título e baixa',fmt(f.receber.length)+' títulos operacionais','Disponível'],
          ['Carteira por OS','Cliente, número e ID da ordem',fmt(f.resumo.vinculoUnico)+' títulos únicos · '+fmt(f.resumo.multiplas)+' com várias OS','Parcial'],
          ['Contribuição comercial','Custo variável da ordem',pct(D.adicional.resumo.produto.coberturaPct/100)+' da venda positiva atribuível ao produto','Parcial'],
          ['Despesas','Mubisys · título, conta e baixa',fmt(f.pagar.length)+' títulos','Parcial'],
          ['Equipe','RH e financeiro · pessoa e baixa',fmt(h.pessoas.length)+' fichas · '+fmt(D.rhResumo.totais?.baixasRH??h.pagamentos.filter(x=>['folha','outros'].includes(x.tipo)).length)+' pagamentos diretos','Parcial'],
          ['Produção','PCP · pessoa e ordem',fmt(h.entregas.length)+' OS com participação identificada','Parcial'],
          ['Vendedora → RH','Identificador da pessoa','A origem comercial retorna nomes','Sem vínculo'],
          ['Comprovantes','Extrato bancário independente','Sem comprovante anexado','Indisponível']
        ])+
        [c,f,h].map(x=>disclosure(x.fonte+' · '+dat(x.data),x.notas.map(note).join(''),true)).join('')+
        note('Consolidado por evento. A origem do pagamento pode diferir da empresa que vendeu. Os vínculos comerciais únicos usam os três identificadores conferidos. Sem divisão de lotes ou deduções por semelhança de nome.')+
        btn('Reler posição disponível',()=>{close();montar(true);});
    });
  }
  const pref=()=>custom[s.view]??=padrao();
  function config(){
    modal('Personalizar análise',()=>{
      const cf=structuredClone(pref());
      const aplicar=(salvar=false)=>{
        const erro=document.getElementById('iaConfigErro');
        if(!Number.isInteger(cf.abcA)||!Number.isInteger(cf.abcB)||cf.abcA<1||cf.abcB>99||cf.abcA>=cf.abcB){
          erro.textContent='Use percentuais inteiros de 1 a 99. O limite de B deve ser maior que o de A.';return;
        }
        if(!Number.isInteger(cf.dias)||cf.dias<1||!num(cf.limite)||cf.limite<0){
          erro.textContent='Informe dias inteiros acima de zero e um impacto mínimo igual ou maior que zero.';return;
        }
        custom[s.view]=cf;Object.assign(s,criterios(cf));
        if(cf.cols.includes(s.ordem))s.ordem='';
        if(salvar)presets[s.view]={estado:structuredClone(s),preferencias:structuredClone(cf)};
        close();draw();
      };
      const restaurar=()=>{
        delete custom[s.view];Object.assign(s,criterios(padrao()));close();draw();
      };
      const choose=(opts,group)=>opts.map(([k,t])=>`<label class="iaCheck"><input type="checkbox" data-change="${bind((v,el)=>{cf[group]=el.checked?cf[group].filter(x=>x!==k):[...cf[group],k];})}" ${cf[group].includes(k)?'':'checked'}>${E(t)}</label>`).join('');
      return note('As preferências valem para esta análise durante a sessão. Restaurar padrão preserva o período e os filtros.')+'<h3>Indicadores</h3><div class="iaTools">'+choose(cards.map(c=>[c.name,c.name]),'cards')+'</div><h3>Colunas da tabela</h3><div class="iaTools">'+choose(report.cols.slice(1),'cols')+'</div>'+
        `<div class="iaTools">${input('Classe A até (%)','number',cf.abcA,v=>cf.abcA=+v)}${input('Classe B até (%)','number',cf.abcB,v=>cf.abcB=+v)}${input('Reativação (dias)','number',cf.dias,v=>cf.dias=+v)}${input('Impacto mínimo (R$)','number',cf.limite,v=>cf.limite=+v)}</div>`+
        `<div class="iaTools">${select('Gráfico em destaque',graphs.map((x,i)=>[i,x.title]),cf.swap?1:0,v=>cf.swap=v==='1')}${btn('Aplicar',()=>aplicar(),'sel')}${btn('Salvar recorte',()=>aplicar(true))}${btn('Restaurar padrão',restaurar)}</div><div id="iaConfigErro" class="iaBad" role="alert"></div>`;
    });
  }
  const visibleCols=()=>report.cols.filter((x,i)=>!i||!pref().cols.includes(x[0]));
  function recorteLista(){
    const busca=norm(s.query.trim());
    const recorte=report.list.filter(x=>(!busca||norm([x.nome,x.info,x.relacao,x.setor].join(' ')).includes(busca))&&(!s.ocultar||M.comMovimento(x,s.view)));
    if(s.ordem&&visibleCols().some(([k])=>k===s.ordem)){
      const k=s.ordem;
      recorte.sort((a,b)=>a[k]==null?(b[k]==null?0:1):b[k]==null?-1:typeof a[k]==='number'?b[k]-a[k]:String(a[k]).localeCompare(String(b[k]),'pt-BR'));
    }
    return recorte;
  }
  function renderList(){
    const {detail,title,blurb,extras}=report,cols=visibleCols();
    rows=recorteLista();
    const page=rows.slice(0,s.pags),all=page.length&&page.every(r=>opened.has(r));
    const lista=page.map(r=>{
      const open=opened.has(r);
      const title=btn(r.nome,()=>detail(r),'iaLink iaOpen');
      return [btn(open?'−':'+',()=>{open?opened.delete(r):opened.add(r);refreshList();},'iaExpand',`aria-label="${open?'Recolher':'Expandir'} ${E(r.nome)}" aria-expanded="${open}"`)+title+
        (open?`<div class="iaExtra">${r.relacao?pill(r.relacao):''}${r.info&&s.view==='pessoas'?note(r.info):''}${facts(report.cols.slice(1).map(([key,n,t])=>[n,t==='pct'?pct(r[key]):t==='data'?dat(r[key]):t==='n'?fmt(r[key]):t?r[key]??'—':money(r[key])]))}${btn('Ver documentos →',()=>detail(r),'iaLink')}</div>`:''),
        ...cols.slice(1).map(([k,n,t])=>cell(r[k],t))];
    });
    return `<div class="iaFlex"><h3>${E(title)} ${pill(fmt(rows.length)+(rows.length===1?' linha':' linhas'))}</h3>${btn('Voltar aos filtros ↑',()=>pular('iaRoot'),'iaLink')}</div>${extras||''}<div class="iaTools">
      <input id="iaSearch" aria-label="Buscar na tabela" type="search" value="${E(s.query)}" placeholder="${s.view==='pessoas'?'Nome ou matrícula':'Buscar na tabela'}">
      ${select('Ordenar',[['','Padrão'],...cols.map(([k,n])=>[k,n])],s.ordem,v=>{s.ordem=v;refreshList();})}
      ${btn(all?'Recolher':'Expandir tudo',()=>{opened=all?new Set():new Set(rows);refreshList();})}
      ${btn(s.view==='pessoas'?(s.ocultar?'Mostrar sem movimento':'Ocultar sem movimento'):(s.ocultar?'Mostrar zeradas':'Ocultar zeradas'),()=>{s.ocultar=!s.ocultar;refreshList();},s.ocultar?'sel':'')}</div>`+
      note(blurb)+table(cols.map(x=>x[1]),lista)+(rows.length>s.pags?btn('Mostrar mais',()=>{s.pags+=50;refreshList();},'iaLink'):'');
  }
  function refreshList(){
    const el=document.getElementById('iaList');
    if(!el)return;
    const active=document.activeElement?.id==='iaSearch',pos=document.getElementById('iaSearch')?.selectionStart;
    el.innerHTML=renderList();
    const field=document.getElementById('iaSearch');
    field.oninput=()=>{s.query=field.value;s.pags=20;clearTimeout(timer);timer=setTimeout(refreshList,160);};
    if(active){field.focus({preventScroll:true});field.setSelectionRange(pos,pos);}
  }
  async function exportar(tipo){
    // Capturar antes de carregar as bibliotecas, inclusive durante a espera da busca.
    const cols=visibleCols(),head=cols.map(x=>x[1]),view=s.view,recorte=recorteLista();
    const meta=[['Impresilk + Universo',views[view][0]],['Período',label(p)],['Comparação',label(q)],['Base',s.base],['Posição',dat(D.data)],['Extraído em',new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})],['Filtros',Object.values(s.filtros).join(' · ')||'Consolidado'],['Busca na lista',s.query||'Todas as linhas'],['Cobertura',report.blurb]];
    const ks=cards.filter(x=>!pref().cards.includes(x.name));
    const file='Impresilk-Universo-'+view+'-'+p.ate;
    meta.push(['Linhas exportadas',recorte.length],[view==='pessoas'?'Ocultar sem movimento':'Ocultar zeradas',s.ocultar?'Sim':'Não'],['Escopo','Busca e ocultação afetam só a tabela. Indicadores seguem os filtros.']);
    const captura=epoch;
    try{
      if(tipo==='Excel'){
        const data=recorte.map(r=>cols.map(([k,n,t])=>t==='data'&&r[k]?new Date(r[k]+'T12:00:00'):r[k]??null));
        await garantirXLSX();if(captura!==epoch||mudou()||expirou())return;
        const wb=XLSX.utils.book_new();
        const ws=XLSX.utils.aoa_to_sheet([head,...data],{cellDates:true});
        cols.forEach(([,n,t],i)=>{for(let r=1;r<=data.length;r++){const c=ws[XLSX.utils.encode_cell({r,c:i})];if(c&&c.t==='n')c.z=t==='pct'?'0.00%':t==='n'?'0':'"R$" #,##0.00';}});
        ws['!cols']=head.map((v,i)=>({wch:i?22:44}));XLSX.utils.book_append_sheet(wb,ws,'Análise');
        const res=XLSX.utils.aoa_to_sheet([...meta,[],['Indicadores','Valor','Base'],...ks.map(k=>[k.name,k.value,k.hint])]);
        ks.forEach((x,i)=>{const c=res['B'+(meta.length+3+i)];if(c)c.z=x.type==='pct'?'0.00%':x.type==='n'?'0':'"R$" #,##0.00';});
        res['!cols']=[{wch:36},{wch:70},{wch:32}];XLSX.utils.book_append_sheet(wb,res,'Resumo');XLSX.writeFile(wb,file+'.xlsx');
      }else{
        const PDF=await PDFCFO.carregar();if(captura!==epoch||mudou()||expirou())return;
        const doc=new PDF({orientation:'landscape',format:'a3'});
        doc.text('Impresilk + Universo   /   '+views[view][0],14,15);
        doc.autoTable({body:[...meta.slice(1),...ks.map(k=>[k.name,cell(k.value,k.type==='money'?null:k.type).replace(/\u00a0/g,' '),k.hint])],startY:20,styles:{fontSize:9}});
        doc.autoTable({head:[head],body:recorte.map(r=>cols.map(([k,n,t])=>t==='data'?dat(r[k]):t==='pct'?pct(r[k]):t?String(r[k]??'—'):money(r[k]))),startY:doc.lastAutoTable.finalY+6,styles:{fontSize:8,cellPadding:2},headStyles:{fillColor:[34,67,148]}});
        doc.save(file+'.pdf');
      }
    }catch{modal('Exportação indisponível',()=>note('Não foi possível montar o arquivo nesta sessão. Verifique o acesso e tente novamente.'));}
  }
  function draw(){
    if(!root()||!D)return;
    clearTimeout(timer);actions=[];cards=[];graphs=[];alerts=[];report=null;
    [p,q]=M.dates(s,D.data);
    const el=root(),v=s.view;
    if(typeof gravarRota==='function'&&state.view==='inteligencia')gravarRota();
    menu('inteligencia');
    document.getElementById('pageTitle').textContent=views[v][0];document.getElementById('pageDesc').textContent=views[v][1];
    document.title=views[v][0]+' · Análises Impresilk';
    const opc=(k,v)=>update({[k]:v});
    const periodos=M.months({de:D.inicio,ate:D.data}).reverse().map(m=>[m,br(m)]);
    const nav=select('Análises',Object.entries(views).map(([k,x])=>[k,x[0]]),v,x=>switchView(x),'iaMobile')+
      select('Período',[['mes','Mês'],['tri','Trimestre'],['ano','Ano'],['12','Últimos 12 meses'],['livre','Intervalo livre']],s.janela,x=>opc('janela',x))+
      (s.janela==='livre'?['de','ate'].map(k=>input(k==='de'?'De':'Até','date',s[k],x=>{if(x&&x>=D.inicio&&x<=D.data){s[k]=x;if(s.ate<s.de)s[k==='de'?'ate':'de']=x;draw();}},`min="${D.inicio}" max="${D.data}"`)).join(''):select('Referência',periodos,s.mes,x=>opc('mes',x)))+
      select('Comparar',[['anterior','Período anterior'],['ano','Ano anterior']],s.comparar,x=>opc('comparar',x))+
      (['geral','pessoas','despesas','receitas'].includes(v)?select('Base DRE',[['caixa','Caixa'],['competencia','Competência']],s.base,x=>opc('base',x)):'')+
      select('Visão',['Direção','Financeiro','Comercial'],s.modo,x=>{s.modo=x;switchView(x==='Direção'?'geral':x==='Financeiro'?'despesas':'equipe');})+
      btn('Personalizar',config)+btn('Excel',()=>exportar('Excel'))+btn('PDF',()=>exportar('PDF'))+
      (presets[v]?btn('Recorte salvo',()=>{const saved=structuredClone(presets[v]);custom[v]=saved.preferencias;s={...saved.estado,revisados:s.revisados};opened.clear();draw();}):'');
    ({geral,clientes:comercial,produtos:comercial,equipe:comercial,pessoas:equipeRH,receitas,despesas})[v]();
    const cf=pref(),gs=cf.swap?[...graphs].reverse():graphs;
    const status=label(p)+(p.ate!==M.end(p.ate)?' · parcial':'')+'   /   '+(periodoValido(q)?'Comparação com '+label(q):'Sem base equivalente em '+label(q));
    const {hora,aviso}=coleta(D);
    el.innerHTML=`<div class="iaTools iaControls">${nav}</div>${contextFilters()}<div class="iaFlex iaStatus${aviso?' iaStale':''}"><span>${E(status)}</span><span>${aviso?'<b class="iaBad" role="status">'+E(aviso)+' · </b>':''}Coleta · ${E(hora)}</span>${btn('Fontes · '+dat(D.data),fontes,'iaLink')}</div>`+
      (error?note(error):'')+
      (porItem()&&['clientes','equipe','receitas'].includes(v)?note('A carteira inclui somente ordens inteiras do produto ou família selecionada. As parcelas de ordens mistas ficam fora deste recorte.'):'')+
      (s.base==='competencia'&&['geral','despesas','pessoas','receitas'].includes(v)?note('Competência por mês civil até a última carga. Comparações com frações de outros meses ficam indisponíveis. Pagamentos seguem a data da baixa.'):'')+
      (p.ate<D.data&&['geral','clientes','equipe','receitas'].includes(v)?note('Saldos históricos parciais. Títulos sem reconstituição confiável ficam a conferir. As baixas seguem as datas do financeiro.'):'')+(!periodoValido(p)?note('Histórico parcial. A coleta começa em '+dat(D.inicio)+'.'):'')+
      `<div class="iaCards">${cards.filter(c=>!cf.cards.includes(c.name)).map(metric).join('')}</div>
      ${attention()}<div class="iaGrid">${gs.map(renderGraph).join('')}</div>
      <section id="iaList" class="iaPanel" tabindex="-1"></section>`;
    el.setAttribute('aria-busy','false');wire(el,actions);refreshList();
  }
  return {pagina,limpar,menu,montar,lerRota,escreverRota};

})();
