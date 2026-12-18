/* Camada de apresentação sobre o cache e os cálculos existentes. Sem mutações no ERP. */
(() => {
  'use strict';
  const M=DREAnalise, ui={busca:'',tipo:'todos',favoritas:false,abertos:new Set(['1','2']),reBusca:'',reConta:'',reServico:'',reCliente:'',rePagina:0,pagina:0,modoDRE:'cascata',pilha:[],foco:null};
  const pcpCache=new Map(),pcpChave=()=>STORE_KEY+'|'+state.periodo.split('/')[1];
  function fontesRetrabalho(){
    const dados=pcpCache.get(pcpChave())?.dados,itens=dados?.itens||[];
    if(!itens.length)return state.records;
    const regs=state.records.map(r=>({...r,retrabalhos:[...(r.retrabalhos||r.previaERP?.retrabalhos||[])]})),map=new Map(regs.map(r=>[r.label,r]));
    for(const item of itens){const [y,m]=String(item.data).split('-'),label=PT_MON[Number(m)-1]+'/'+y;let reg=map.get(label);if(!reg){reg={label,retrabalhos:[]};map.set(label,reg);}if(!reg.retrabalhos.some(r=>r.id===item.id))reg.retrabalhos.push(item);}
    return [...map.values()];
  }
  function statusPCP(){
    const s=pcpCache.get(pcpChave()), n=s?.dados?.cobertura?.semData;
    const mensagem=!s||s.loading?'Consultando o PCP…':s.erro?'PCP indisponível. Dados locais preservados.':
      'PCP · '+dataHora(s.dados.consultadoEm)+(n?' · '+n+(n===1?' registro sem data':' registros sem data'):'');
    return `<div class="a-pcp-status" role="status">${vigIcone('relogio')}${esc(mensagem)}${s?.erro?btn('Tentar novamente','data-a-retry-pcp'):''}</div>`;
  }
  async function carregarPCP(){
    if(!['inicio','retrabalho','analises','cfo'].includes(state.view)||typeof AUTH==='undefined'||!AUTH.temCracha()||!/^\d{4}$/.test(state.periodo.split('/')[1]))return;
    const key=pcpChave();if(pcpCache.has(key))return;const ano=state.periodo.split('/')[1],entry={loading:true};pcpCache.set(key,entry);
    try{const r=await api('retrabalhos',{de:ano+'-01-01',ate:ano+'-12-31'});if(!r.ok||r.versao!==1||!Array.isArray(r.itens))throw new Error('Consulta indisponível');entry.dados=r;}
    catch{entry.erro=true;}finally{
      entry.loading=false;
      if(pcpChave()===key&&AUTH.temCracha()){
        const bloco=$$('vigRetrabalho');
        if(state.view==='inicio'&&bloco)bloco.innerHTML=resumoRetrabalho(foto());
        else if(['retrabalho','analises','cfo'].includes(state.view))render();
      }
    }
  }
  const labels=()=>telaNoAno()?PT_MON.slice(0,PT_MON.indexOf(state.periodo.split('/')[0])+1).map(m=>m+'/'+state.periodo.split('/')[1]):[state.periodo];
  const foto=(label=state.periodo,ls=labels())=>M.fotografia(state.records,state.cfg,label,dreUI.base,ls);
  const pct=v=>v==null?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';
  const br=v=>v==null?'—':money(v),dt=v=>/^\d{4}-\d{2}-\d{2}/.test(v||'')?v.slice(0,10).split('-').reverse().join('/'):'Não informada';
  const dataHora=v=>v&&Number.isFinite(+new Date(v))?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'Não registrada';
  const tom=(n,positivo=true)=>n==null||n===0?'':(n>0)===positivo?'a-positivo':'a-negativo';
  const favKey=()=>STORE_KEY+':contas-monitoradas';
  const favoritos=()=>{try{return new Set(JSON.parse(localStorage.getItem(favKey())||'[]'));}catch{return new Set();}};
  const nomeTipo=(c,f)=>M.categoria(c.code,f.reg);
  const titulo=f=>f.labels.length>1?'Ano até '+f.label:f.label;
  function status(f){
    if(!f.cobertura)return 'Sem carga do período';
    if(!f.mesmoEscopo)return 'Escopos diferentes · conferir';
    if(f.cobertura<f.esperados)return `Carga incompleta · ${f.cobertura}/${f.esperados} meses`;
    if(f.base==='caixa'&&f.valores.variacao==null)return 'Totais a conferir';
    if(f.fechado)return 'Fechado';
    if(f.parcial)return 'Parcial'+(f.corte?' até '+dt(f.corte).slice(0,5):' · a validar');
    if(f.base==='competencia')return 'Apuração preenchida · a validar';
    return f.coberturaValidada?'Cobertura registrada · a conferir':'Cobertura a conferir';
  }
  const vazio=(t,d,acao='')=>`<section class="a-vazio"><span aria-hidden="true">◌</span><h2>${esc(t)}</h2><p>${esc(d)}</p>${acao}</section>`;
  const btn=(label,attr='',cls='')=>`<button type="button" class="a-button ${cls}" ${attr}>${esc(label)}</button>`;
  const painel=(title,body,action='',icone='')=>`<section class="a-painel"><header><h2>${vigIcone(icone)}${esc(title)}</h2>${action}</header>${body}</section>`;
  const go=(v,label)=>btn(label,`data-go="${v}"`);
  function contexto(f){return `<div class="a-contexto"><span class="a-badge ${f.parcial?'a-parcial':''}">${esc(status(f))}</span><span>${esc(titulo(f))} · ${f.base==='caixa'?'Caixa gerencial':'Competência informada'}</span><span>${vigIcone('relogio')}Atualização · ${esc(dataHora(f.atualizadoEm))}</span></div>`;}
  function base(f,principal=false){return `<div class="a-toolbar"><div class="a-segment" role="group" aria-label="Base da análise">${['caixa','competencia'].map(b=>btn(b==='caixa'?'Caixa':'Competência',`data-a-base="${b}" aria-pressed="${f.base===b}"`)).join('')}</div>${principal?compararEscolha(f):''}<div class="a-export">${btn('↓ CSV','data-a-export="csv"')}${btn('↓ PDF','data-a-export="pdf"')}</div></div>`;}
  function notas(f){return `<details class="a-notas"><summary>ⓘ Como interpretar os números</summary><p>${f.base==='caixa'?'Receita e resultado seguem os recebimentos e pagamentos classificados na DRE gerencial de caixa. Compras pagas não equivalem ao custo contábil do que foi vendido.':'Competência usa a apuração revisada existente; valores ausentes permanecem sem apuração. Ela não é distribuída automaticamente pelas contas de caixa.'}</p><p>Contas pai já incluem suas filhas. A composição desconta os valores das filhas para evitar duplicidade. Fechado só aparece quando o fechamento está registrado. Dados de períodos parciais podem mudar.</p><p>Com um período parcial, o painel mostra os dois valores sem calcular a diferença. O percentual só aparece quando a referência é positiva.</p><p>Retrabalho é uma análise do custo identificado: ele não é descontado novamente da DRE. Estimativas e custos registrados aparecem separados. Valores ausentes são mostrados como “—”.</p>${!f.mesmoEscopo?'<p>Os períodos têm escopos diferentes; os totais conjuntos foram suspensos.</p>':''}</details>`;}
  function ranking(f){return M.composicao(f,'fixas').concat(M.composicao(f,'variaveis'),M.composicao(f,'deducoes'),M.composicao(f,'despesasFinanceiras')).reduce((rows,r)=>{const root=f.cells.filter(c=>r.code===c.code||r.code.startsWith(c.code+'.')).filter(c=>c.code.split('.').length===2)[0],code=root?.code||r.code;const old=rows.get(code)||{code,name:root?.name||r.name,valor:0};old.valor+=Math.round(r.valor*100);rows.set(code,old);return rows;},new Map());}
  function listaRanking(f,limite=3){const rows=[...ranking(f).values()].sort((a,b)=>b.valor-a.valor).slice(0,limite),max=Math.max(1,...rows.map(r=>r.valor));return rows.length?`<div class="a-ranking">${rows.map((r,i)=>`<button data-a-conta="${esc(r.code)}"><span class="a-rank-n">${i+1}</span><span><b>${esc(r.name)}</b><small>${esc(r.code)}</small><i style="--largura:${Math.max(0,r.valor/max*100)}%"></i></span><strong>${esc(br(r.valor/100))}</strong></button>`).join('')}</div>`:'<p class="a-muted">Sem composição por conta nesta base.</p>';}
  function ilustraArea(area){
    const azul='#002561';
    const barra=(x,y,frente,lado,topo)=>`<g transform="translate(${x} 0)">
      <path fill="${frente}" d="M0 ${y}h11V57H0Z"/>
      <path fill="${lado}" d="M11 ${y}l5-3V54l-5 3Z"/>
      <path fill="${topo}" d="M0 ${y}l5-3h11l-5 3Z"/></g>`;
    const pasta=(x,y,cor,fundo)=>`<g transform="translate(${x} ${y})">
      <path fill="${fundo}" d="M1 16V3q0-2 2-2h6l3 3h9q2 0 2 2v10Z"/>
      <path fill="#FFF" stroke="none" d="M4 6h16v5H4Z"/>
      <path fill="${cor}" d="M.8 8h22.4l-1 9q-.2 2-2.2 2H4q-2 0-2.2-2Z"/>
      <path stroke="#FFF" opacity=".8" d="M5 11h5"/></g>`;
    let dibujo;
    switch(area){
      case 'dre':
        dibujo=`<g transform="rotate(-11 40 34)"><rect x="20" y="9" width="40" height="49" rx="4" fill="#7B6BE9"/><path stroke="#B5B3FF" d="M24 16v32"/></g>
        <path fill="#FFF" d="M32 5h25l11 11v45l-5-3-5 3-5-3-5 3-5-3-5 3-5-3-5 3V9q0-4 4-4Z"/>
        <path fill="#91E1FF" d="M57 5v8q0 3 3 3h8"/>
        <path stroke="#00AEEF" stroke-width="3.5" d="M36 15h12"/>
        <path stroke-width="2.4" d="M36 24h11m7 0h6M36 31h8m10 0h6M36 38h13m5 0h6"/>
        <path stroke="#078882" stroke-width="3" d="M36 48h15"/>
        <circle cx="69" cy="46" r="14" fill="#FFBD42"/>
        <circle cx="69" cy="46" r="10" fill="#FFD96A" stroke="#FFEFA7"/>
        <path d="m63 46 4 4 8-9" stroke-width="3.2" fill="none"/>`;
        break;
      case 'detalle':
      case 'detalhe':
        dibujo=`<path stroke="#4384C1" stroke-width="3.2" fill="none" d="M48 25v18M17 44v-7q0-3 3-3h56q3 0 3 3v7"/>
        <circle cx="48" cy="34" r="3.3" fill="#FFF"/>
        <g transform="translate(31 3) scale(1.42 1.28)">${pasta(0,0,'#00AEEF','#176CBE')}</g>
        ${pasta(5,42,'#FFC447','#D4762E')}${pasta(36,42,'#A89BFF','#7161D2')}${pasta(67,42,'#36D3B5','#087B7B')}`;
        break;
      case 'caixa':
        dibujo=`<path fill="#143F8D" d="M12 29q0-5 5-6l47-11q6-1 6 5v31H12Z"/>
        <g transform="rotate(-18 48 25)"><rect x="28" y="9" width="48" height="26" rx="3" fill="#32D4B4"/>
        <rect x="33" y="13" width="38" height="18" rx="4" fill="none" stroke="#087C7D"/><circle cx="52" cy="22" r="7" fill="#98F4D3"/></g>
        <path fill="#E4F5FF" d="m26 31 46-12q4-1 5 3l2 9Z"/>
        <path fill="#00AEEF" d="M12 28q0 3 6 3h56q6 0 6 6v17q0 6-6 6H18q-6 0-6-6Z"/>
        <path stroke="#BCF1FF" stroke-dasharray="2 4" d="M19 55h42"/>
        <path fill="#22468D" d="M64 37h18q2 0 2 2v11q0 2-2 2H64a7.5 7.5 0 0 1 0-15Z"/>
        <circle cx="65" cy="44.5" r="3.5" fill="#FFD05A"/>
        <path fill="#FFC447" d="M8 12h10V7l10 9-10 9v-5H8Z"/>
        <path fill="#FB8068" d="M33 40h10v-5l10 9-10 9v-5H33Z"/>`;
        break;
      case 'analises':
        dibujo=`<path fill="#00AEEF" d="M37 6a25 25 0 0 0-21.65 37.5L37 31Z"/>
        <path fill="#796BEC" d="M15.35 43.5A25 25 0 0 0 62 31H37Z"/>
        <path fill="#FF836C" d="M41 3v24h24A24 24 0 0 0 41 3Z"/>
        <path stroke="#FFF" stroke-width="3" fill="none" d="M18 28a19 19 0 0 1 12-15"/>
        <g transform="rotate(-45 61 35)"><rect x="57" y="51" width="8" height="21" rx="4" fill="#FFBD42"/><path d="M57 57h8"/></g>
        <circle cx="61" cy="35" r="18" fill="#2087D1"/>
        <circle cx="61" cy="35" r="13.5" fill="#E4FAFF"/>
        <path fill="none" stroke="#087C7D" stroke-width="3" d="m53 39 5-6 5 4 6-8"/>
        <path stroke="#00AEEF" stroke-width="2.7" d="m79 15 3-4m0 9 5-1"/>`;
        break;
      case 'config':
        dibujo=`<rect x="11" y="9" width="53" height="47" rx="8" fill="#F3F9FF"/>
        <path stroke="#5583AF" stroke-width="3.2" d="M19 21h35M19 33h35M19 45h35"/>
        <circle cx="27" cy="21" r="5" fill="#00AEEF"/><circle cx="43" cy="33" r="5" fill="#AA99FB"/><circle cx="32" cy="45" r="5" fill="#FFC447"/>
        <g transform="translate(67 41) rotate(16)"><path fill="#28C8B0" d="M-4-21h8l1 5 3 1 5-3 5 5-3 5 1 3 5 1v8l-5 1-1 3 3 5-5 5-5-3-3 1-1 5h-8l-1-5-3-1-5 3-5-5 3-5-1-3-5-1v-8l5-1 1-3-3-5 5-5 5 3 3-1Z"/>
        <circle r="11" fill="#117977" stroke="#095E70"/><circle r="7.5" fill="#E6FCFE"/></g>
        <path stroke="#FFC447" stroke-width="2.7" d="m74 13 2-5m3 9 5-2"/>`;
        break;
      default:
        dibujo=`${barra(12,42,'#A89BFF','#7057D3','#E0D8FF')}${barra(31,32,'#00AEEF','#1866B5','#8EE6FF')}
        ${barra(50,36,'#37D3B3','#0E908E','#A2F4DB')}${barra(69,21,'#00AEEF','#1866B5','#8EE6FF')}
        <path stroke="#396FAE" stroke-width="2.8" d="M9 58h77"/>
        <path stroke="${azul}" stroke-width="6.5" fill="none" d="M12 31C26 27 28 16 42 20S61 25 78 7"/>
        <path stroke="#FFC447" stroke-width="3.3" fill="none" d="M12 31C26 27 28 16 42 20S61 25 78 7"/>
        <path fill="#FFC447" d="m67 6 15-3-3 15Z"/>
        <circle cx="37" cy="19.3" r="3.8" fill="#FFF"/><circle cx="55" cy="22" r="3.8" fill="#FFF"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" class="vig-ilustra" aria-hidden="true" focusable="false" width="96" height="68" viewBox="0 0 96 68"><ellipse cx="48" cy="60" rx="39" ry="4" fill="#305B9A" opacity=".13"/><g stroke="${azul}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round">${dibujo}</g></svg>`;
  }

  const traços={
    inicio:'M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z',
    dre:'M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6M9 16h6',
    detalhe:'M4 4h6v4H4z M7 8v11h5M7 12h5 M13 10h7v4h-7z M13 17h7v4h-7z',
    caixa:'M20 8V6H5a2 2 0 010-4h12v4 M3 4v14a2 2 0 002 2h15v-5 M21 10h-5a2.5 2.5 0 000 5h5z M16 12.5h.1',
    analises:'M10 3a7 7 0 100 14 7 7 0 000-14M15.5 15.5L21 21 M7 11l2-2 2 2 2-3',
    config:'M4 6h4m4 0h8M4 12h10m4 0h2M4 18h2m4 0h10M12 6a2 2 0 11-4 0 2 2 0 114 0M18 12a2 2 0 11-4 0 2 2 0 114 0M10 18a2 2 0 11-4 0 2 2 0 114 0',
    vendas:'M12 2v11m-5-5 5 5 5-5M4 12l-2 5v4h20v-4l-2-5M2 17h5l2 2h6l2-2h5',
    margemContribuicao:'M21 12a9 9 0 11-18 0 9 9 0 0118 0 M9 15l6-6 M9 8a1 1 0 100 2 1 1 0 000-2 M15 14a1 1 0 100 2 1 1 0 000-2',
    resultado:'M3 3h18M5 3v13h14V3M8 21l4-5 4 5 M8 12l3-3 2 2 3-4',
    variacao:'M3 7h17l-4-4m4 4-4 4 M21 17H4l4 4m-4-4 4-4',
    despesas:'M3 4v16h18M7 6h13v2H7z M7 11h9v2H7z M7 16h5v1H7z',
    retrabalho:'M4 10a8 8 0 1 1 1 7M4 4v6h6 M12 8v5m0 3h.01',
    relogio:'M21 12a9 9 0 11-18 0 9 9 0 0118 0M12 7v5l4 2',
    exportar:'M12 3v12l-5-5m5 5 5-5 M4 15v5h16v-5',
    comparar:'M8 3v17m-4-4 4 4 4-4M16 21V4l-4 4m4-4 4 4',
    ajuda:'M21 12a9 9 0 11-18 0 9 9 0 0118 0M9 9a3 3 0 116 0c0 2-3 2-3 5m0 3h.01',
    sair:'M9 4H4v16h5 M8 12h13l-4-4m4 4-4 4',
    menu:'M3 6h18M3 12h18M3 18h18',
    agenda:'M3 5h18v16H3z M7 3v4M17 3v4M3 10h18M8 15h2m4 0h2'
  };
  function vigIcone(chave){
    if(!traços[chave])return '';
    return `<svg class="vig-ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${traços[chave]}"/></svg>`;
  }
  function decorarMenu(){
    for(const b of document.querySelectorAll('#viewTabs [data-view],#helpBtn,#logoutBtn,#menuToggle')){
      const nome=b.dataset.view||(b.id==='menuToggle'?'menu':'sair'),ic=b.querySelector('.ic');
      if(ic&&traços[nome])ic.innerHTML=vigIcone(nome);
    }
  }
  function decorarTopo(){
    const area=MENU_PAI[state.view]||state.view;
    const topo=document.querySelector('.pagehead .silk-faixa');
    if(!topo||topo.dataset.area===area)return;
    topo.dataset.area=area;
    topo.querySelector('.vig-ilustra')?.remove();
    const desenho=ilustraArea(area);
    if(desenho)topo.insertAdjacentHTML('beforeend',desenho);
  }
  if(typeof document!=='undefined'&&typeof document.querySelectorAll==='function')decorarMenu();

  function referencia(f){
    if(telaNoAno()){
      const ano=anoComparado();
      if(!ano||String(ano)===f.label.split('/')[1])return null;
      const ls=f.labels.map(l=>l.split('/')[0]+'/'+ano);
      return foto(ls.at(-1),ls);
    }
    const ref=state.comparar;
    return ref&&F.periodo(ref)&&monthSortKey(ref)!==monthSortKey(f.label)?foto(ref,[ref]):null;
  }
  function compararEscolha(f){
    const ano=telaNoAno(), atual=ano?f.label.split('/')[1]:f.label;
    const origem=f.base==='competencia'?Object.values(state.cfg.demonstrativosCompetencia?.meses||{}):state.records;
    const opcoes=ano?anosComparaveis().map(String):origem.map(r=>r?.label).filter(l=>F.periodo(l));
    const valor=ano?String(anoComparado()||''):state.comparar||'';
    const diferente=l=>ano?l!==atual:monthSortKey(l)!==monthSortKey(atual);
    const lista=[...new Set(opcoes)].filter(diferente).sort((a,b)=>ano?Number(b)-Number(a):monthSortKey(b)-monthSortKey(a));
    if(valor&&diferente(valor)&&!lista.includes(valor))lista.push(valor);
    return `<label class="vig-compara">${vigIcone('comparar')}Comparar<select id="aCompararPeriodo"><option value="">Sem comparação</option>
      ${lista.map(l=>`<option value="${esc(l)}" ${valor===l?'selected':''}>${esc(l)}${opcoes.includes(l)?'':' · sem dados'}</option>`).join('')}</select></label>`;
  }
  function avisoReferencia(f,p){
    if(!p)return '';
    const alerta=f.parcial||p.parcial?'Período parcial. Valores lado a lado, sem calcular a diferença.':
      !p.cobertura?'Sem dados na referência selecionada.':'';
    return `<div class="vig-ref">Referência · ${esc(titulo(p))} · ${esc(status(p))}${alerta?' · '+alerta:''}</div>`;
  }
  function delta(f,p,k){
    if(!p)return '';
    const d=M.comparar(f,p,k);
    if(!d.disponivel)return '<small>Sem base comparável</small>';
    const ref=`<small>${esc(titulo(p))} · ${esc(br(p.valores[k]))}</small>`;
    if(d.delta==null)return ref;
    return ref+`<span class="a-delta ${tom(d.delta)}">${d.delta>0?'+':''}${esc(br(d.delta))}${d.pct==null?'':' · '+esc(pct(d.pct))}</span>`;
  }
  function metrica(f,p,k,t,sub=''){
    const v=f.valores[k],tem=M.numero(v)!==null,caixa=f.base==='caixa';
    const ajuda=tem?sub:!caixa&&k==='variacao'?'Disponível na base Caixa':
      !caixa&&k==='margemContribuicao'?'Exige separação dos custos':!f.cobertura?'Sem dados no período':'Apuração incompleta';
    const tag=tem?'button':'div',classe=k==='resultado'?' a-destaque':'';
    const detalhe=tem?`<span class="a-ver">${caixa?'Ver composição':'Ver origem'} <span aria-hidden="true">↗</span></span>`:'';
    return `<${tag} ${tem?'type="button"':''} class="a-metrica${classe}" data-a-rubrica="${k}">
      <span>${vigIcone(k)}${esc(t)}</span><strong class="${['resultado','variacao'].includes(k)?tom(v):''}">${esc(br(v))}</strong>
      ${ajuda?`<em>${esc(ajuda)}</em>`:''}${tem?delta(f,p,k):''}${detalhe}</${tag}>`;
  }
  const nomesPonte={
    socios:'Retiradas e arrendamento',investimentos:'Investimentos e parcelas de ativos',
    dividas:'Dívidas e parcelamentos',transferencias:'Transferências',semDetalhamento:'Saídas sem detalhamento',
    emprestimos:'Empréstimos recebidos',aIdentificar:'Entradas a identificar',foraOutras:'Outras entradas fora da DRE'
  };
  const assinado=v=>(v>0?'+':'')+br(v);
  function mostrarPonte(f){
    if(f.base!=='caixa')return '';
    const p=M.ponteCaixa(f);
    if(!p||!p.confere){
      const motivo=!p?'Faltam dados para calcular o movimento deste período.':'A variação calculada difere das entradas menos as saídas.';
      return `<div class="vig-aviso">${motivo} ${go('conferencia','Conferir dados →')}</div>`;
    }
    return `<details class="vig-ponte"><summary>
      <span class="vig-pintro"><b>${vigIcone('variacao')}Do resultado ao caixa</b><small>Ver movimentos</small></span>
      <span>Resultado<b>${esc(br(p.resultado))}</b></span>
      <span class="vig-operador" aria-hidden="true">+</span>
      <span>Outros movimentos<b>${esc(br(p.ajuste))}</b></span>
      <span class="vig-operador" aria-hidden="true">=</span>
      <span>Variação de caixa<b>${esc(br(p.movimento))}</b></span><i aria-hidden="true"></i>
      </summary><div class="vig-miolo"><p>Estes movimentos entram ou saem do caixa sem compor o resultado gerencial. A variação mostra quanto o caixa mudou durante o período.</p>
      ${p.parcelas.map(x=>`<div><span>${esc(nomesPonte[x.id])}</span><b class="${tom(x.valor)}">${esc(assinado(x.valor))}</b></div>`).join('')||'<p>Nenhum outro movimento alterou o caixa.</p>'}
      ${go('dfc','Abrir fluxo de caixa →')}</div></details>`;
  }
  function resumoRetrabalho(f){
    const r=M.retrabalhos(fontesRetrabalho(),f.labels), n=r.itens.length;
    const total=r.completa&&r.itens.every(i=>i.custoRegistrado!=null);
    const texto=!n?'Nenhum registro identificado':n===1?'1 retrabalho identificado':n+' retrabalhos identificados';
    const tipo=r.registrado==null?'':total?'Custo registrado':'Subtotal registrado';
    return `<div class="a-rework-resumo">
      <span class="a-badge${r.completa?'':' a-parcial'}">${r.completa?'Cobertura registrada':'Carga incompleta'}</span>
      <strong>${r.registrado==null?'Custo não apurado':esc(br(r.registrado))}</strong>
      <p>${tipo?tipo+' · ':''}${texto}</p>
      ${r.estimado!=null?`<small>Estimativa separada · ${esc(br(r.estimado))}</small>`:''}
      <div id="aPCPStatus">${statusPCP()}</div>
      ${go('retrabalho','Analisar retrabalho →')}</div>`;
  }
  function visao(){
    const f=foto(),p=referencia(f),v=f.valores;
    const m=v.vendas>0&&v.margemContribuicao!=null?pct(v.margemContribuicao/v.vendas*100)+' da receita bruta':'';
    const resultado=f.labels.length>1?'Resultado acumulado':f.base==='caixa'?'Resultado do mês':'Resultado líquido';
    const aviso=!f.cobertura||!f.mesmoEscopo||f.cobertura!==f.esperados||v.resultado==null;
    return `<div class="a-app vig-inicio">${base(f,true)}${contexto(f)}${avisoReferencia(f,p)}
      <div class="a-kpis">
      ${metrica(f,p,'vendas','Receita bruta')}
      ${metrica(f,p,'margemContribuicao','Margem de contribuição',m)}
      ${metrica(f,p,'resultado',resultado,'')}
      ${metrica(f,p,'variacao','Variação de caixa')}</div>
      ${mostrarPonte(f)}
      ${f.base==='competencia'&&aviso?`<div class="vig-aviso">Confira a apuração por competência para este período. ${btn('Ver apuração','data-a-legado="dre"')}</div>`:''}
      <div class="a-dupla">
      ${painel('Maiores despesas',f.base==='caixa'&&!aviso?listaRanking(f):'<p class="a-muted">'+(f.base==='caixa'?'Confira a cobertura antes de ordenar as despesas.':'O detalhamento por conta está disponível na base Caixa.')+'</p>',f.base==='caixa'?go('detalhe','Explorar contas →'):'','despesas')}
      <section class="a-painel"><header><h2>${vigIcone('retrabalho')}Retrabalho no período</h2></header><div id="vigRetrabalho">${resumoRetrabalho(f)}</div></section></div>
      <nav class="a-atalhos vig-rotas" aria-label="Investigar o período">${go('dre','Resultado detalhado →')}${go('detalhe','Plano de Contas →')}${go('cfo','Análise CFO →')}${go('dfc','Fluxo de Caixa →')}</nav>
      ${notas(f)}</div>`;
  }

  function linhas(f){return f.base==='caixa'?[['vendas','Receita bruta',1],['deducoes','Deduções',-1],['receitaLiquida','Receita líquida',1],['variaveis','Custos variáveis',-1],['margemContribuicao','Margem de contribuição',1],['fixas','Despesas fixas',-1],['ebitda','EBITDA de caixa',1],['receitasFinanceiras','Receitas financeiras',1],['despesasFinanceiras','Despesas financeiras',-1],['resultado','Resultado do mês',1]]:[['vendas','Receita bruta',1],['deducoes','Deduções',-1],['receitaLiquida','Receita líquida',1],['custos','Custo dos produtos e serviços vendidos',-1],['bruto','Lucro bruto',1],['despesasVendas','Despesas com vendas',-1],['administrativas','Despesas administrativas',-1],['outrasDespesas','Outras despesas operacionais',-1],['ebitda','EBITDA',1],['resultado','Resultado líquido',1]];}
  function resultado(){const f=foto(),p=referencia(f),rows=linhas(f),max=Math.max(1,...rows.map(([k])=>Math.abs(f.valores[k]||0))),ms=PT_MON.map(m=>foto(m+'/'+state.periodo.split('/')[1],[m+'/'+state.periodo.split('/')[1]]));
    const tabela=`<div class="a-table-scroll"><table class="a-table a-anual"><caption>DRE mês a mês · ${esc(state.periodo.split('/')[1])}</caption><thead><tr><th>Rubrica</th>${ms.map(m=>`<th>${esc(m.label.split('/')[0])}${m.parcial?' *':''}</th>`).join('')}</tr></thead><tbody>${rows.map(([k,t])=>`<tr><th><button data-a-rubrica="${k}">${esc(t)}</button></th>${ms.map(m=>`<td><button data-a-mes-rubrica="${esc(m.label)}|${k}" aria-label="${esc(t+' em '+m.label)}">${esc(br(m.valores[k]))}</button></td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="a-muted">* Mês parcial. Ausência de apuração aparece como “—”.</p>`;
    return `<div class="a-app">${base(f)}${contexto(f)}<div class="a-toolbar"><div class="a-segment" aria-label="Visualização">${['cascata','ano'].map(m=>btn(m==='cascata'?'Cascata e comparação':'Tabela anual',`data-a-dre-modo="${m}" aria-pressed="${ui.modoDRE===m}"`)).join('')}</div>${compararEscolha(f)}</div>${ui.modoDRE==='ano'?painel('Resultado ao longo do ano',tabela):painel('Do faturamento ao resultado',`<p class="a-muted">${esc(titulo(f))}${p?' comparado a '+esc(titulo(p))+(f.parcial||p.parcial?' · período parcial, só valores':''):''}</p><div class="a-cascata">${rows.map(([k,t,s])=>{const v=f.valores[k],d=p?M.comparar(f,p,k):null;return `<button data-a-rubrica="${k}" class="a-cascata-linha ${['resultado','margemContribuicao','receitaLiquida','ebitda','bruto'].includes(k)?'a-subtotal':''}"><span>${s<0?'−':'='} ${esc(t)}</span><span class="a-bar"><i class="${s<0?'a-bar-custo':v<0?'a-bar-custo':''}" style="--largura:${Math.abs(v||0)/max*100}%"></i></span><strong class="${k==='resultado'?tom(v):''}">${esc(br(v))}</strong><small>${p?esc(br(p.valores[k])):''}<em>${d?.delta!=null?esc(br(d.delta))+(d.pct!=null?' · '+esc(pct(d.pct)):''):p&&!d.disponivel?'Sem comparação':''}</em></small><span aria-hidden="true">↗</span></button>`;}).join('')}</div>`)}${painel('Explorar a origem',`<div class="a-atalhos">${go('detalhe','Contas e lançamentos →')}${go('retrabalho','Custos de retrabalho →')}${btn('Apuração e revisões por competência','data-a-legado="dre"')}</div>`)}${notas(f)}</div>`;
  }
  function contas(){const f=foto(),favor=favoritos(),catalogo=PlanoContas.catalogo(state.records,state.periodo.split('/')[1],state.periodo),tree=PlanoContas.arvore(catalogo,catalogo),values=new Map(f.cells.map(c=>[c.code,c]));
    const matches=c=>(!ui.busca||M.normal(c.code+' '+c.name+' '+(c.mubisys?.codigos||[]).join(' ')).includes(M.normal(ui.busca)))&&(ui.tipo==='todos'||nomeTipo(c,f)===ui.tipo)&&(!ui.favoritas||favor.has(c.code));
    const visivel=n=>matches(n)||n.children.some(visivel),search=!!ui.busca||ui.tipo!=='todos'||ui.favoritas;
    function row(n,depth=0){if(!visivel(n))return '';const v=values.get(n.code)?.value??null,has=n.children.length>0,open=search||ui.abertos.has(n.code),parent=values.get(n.code.slice(0,n.code.lastIndexOf('.')))?.value,receita=f.valores.vendas;
      return `<tr><td><div class="a-conta-nome" style="--nivel:${depth}">${has?`<button class="a-expand" data-a-expand="${esc(n.code)}" aria-expanded="${open}" aria-label="${open?'Recolher':'Expandir'} ${esc(n.name)}">${open?'⌄':'›'}</button>`:'<span class="a-expand"></span>'}<button data-a-conta="${esc(n.code)}"><small>${esc(n.code)}</small><b>${esc(n.name)}</b></button></div></td><td><span class="a-badge">${esc(nomeTipo(n,f))}</span></td><td class="a-num">${esc(br(v))}</td><td class="a-num">${parent?esc(pct(v==null?null:v/parent*100)):'—'}</td><td class="a-num">${receita>0?esc(pct(v==null?null:v/receita*100)):'—'}</td><td>${v==null?'Sem carga':v===0?'Sem movimento':'Com movimento'}</td><td><button data-a-favorito="${esc(n.code)}" aria-pressed="${favor.has(n.code)}" aria-label="Monitorar ${esc(n.name)}">${favor.has(n.code)?'★':'☆'}</button></td><td><button data-a-conta="${esc(n.code)}" aria-label="Detalhar ${esc(n.name)}">Detalhar ↗</button></td></tr>${has&&open?n.children.map(c=>row(c,depth+1)).join(''):''}`;
    }
    const body=f.base==='competencia'?vazio('A competência ainda não tem razão por conta','A apuração disponível é por rubrica. Para preservar os números, as contas de caixa não são exibidas como competência.',btn('Consultar contas de Caixa','data-a-base="caixa"')):tree.some(visivel)?`<div class="a-table-scroll"><table class="a-table a-contas"><caption>Plano de Contas · ${esc(titulo(f))}</caption><thead><tr><th>Conta e hierarquia</th><th>Tipo</th><th>Valor no período</th><th>% grupo pai</th><th>% receita</th><th>Movimento</th><th>Monitorar</th><th>Detalhe</th></tr></thead><tbody>${tree.map(n=>row(n)).join('')}</tbody></table></div>`:vazio('Nenhuma conta encontrada','Tente outro nome, código ou filtro.');
    return `<div class="a-app">${base(f)}${contexto(f)}<div class="a-filtros"><label class="a-busca">Buscar conta<input id="aBuscaConta" type="search" placeholder="Nome ou código da conta" value="${esc(ui.busca)}"></label><label>Tipo<select id="aTipoConta">${['todos','Receita','Dedução','Custo variável','Despesa fixa','Financeiro','Outros movimentos'].map(t=>`<option ${ui.tipo===t?'selected':''}>${esc(t)}</option>`).join('')}</select></label>${btn('★ Monitoradas',`data-a-so-favoritas aria-pressed="${ui.favoritas}"`)}${btn('Expandir tudo','data-a-expandir-todas')}${btn('Recolher','data-a-recolher')}</div>${painel('Plano de Contas',body)}${notas(f)}</div>`;
  }
  function tabelaMovimentos(rows){return rows.length?`<div class="a-table-scroll"><table class="a-table"><thead><tr><th>Data / título</th><th>Empresa / contraparte</th><th>Conta</th><th>Valor</th><th>O.S.</th></tr></thead><tbody>${rows.slice(0,200).map(e=>`<tr><td>${esc(dt(e.data))}<small>${esc(e.tituloId||'Título sem ID')} · ${esc(e.pagamentoId||'Pagamento sem ID')}</small></td><td>${esc(e.empresa||'Não informada')}<small>${esc(e.cliente||e.fornecedor||'Contraparte não informada')}</small></td><td>${esc(e.contaGerencial||'Sem vínculo gerencial')}</td><td class="a-num">${esc(br(e.valor))}</td><td>${(e.ordensServico||[]).map(os=>`<button data-a-os="${esc(os)}">${esc(os)} ↗</button>`).join(' ')||'Sem vínculo'}</td></tr>`).join('')}</tbody></table></div>${rows.length>200?'<p>Primeiros 200 movimentos. Use o CSV para consultar a lista completa.</p>':''}`:'<p class="a-muted">A carga deste período não contém movimentos vinculados a esta seleção.</p>';}
  function historicoHTML(code){const h=M.historico(state.records,code,state.periodo,12),max=Math.max(1,...h.map(x=>Math.abs(x.valor||0)));return `<div class="a-historico" role="img" aria-label="Histórico de doze meses, detalhado na tabela abaixo">${h.map(x=>`<div title="${esc(x.label+': '+br(x.valor))}"><i class="${x.parcial?'a-hist-parcial':''}" style="--altura:${Math.abs(x.valor||0)/max*100}%"></i><small>${esc(x.label.split('/')[0])}</small></div>`).join('')}</div><div class="a-table-scroll"><table class="a-table"><thead><tr><th>Mês</th><th>Nome registrado</th><th>Valor</th><th>Situação</th></tr></thead><tbody>${h.map(x=>`<tr><td>${esc(x.label)}</td><td>${esc(x.nome||'Sem registro')}</td><td>${esc(br(x.valor))}</td><td>${x.parcial?'Parcial':x.valor==null?'Sem carga':'Disponível'}</td></tr>`).join('')}</tbody></table></div>`;}
  function abrir(tipo,id,add=true){
    if(add){ui.pilha.push({tipo,id});if(!ui.foco)ui.foco=document.activeElement;}const f=ui.detalheFoto||foto();let title='',html='';
    if(tipo==='rubrica'){
      title=id==='variacao'?'Variação de caixa':linhas(f).find(([k])=>k===id)?.[1]||id;const rows=M.composicao(f,id),total=f.valores[id];
      html=`<div class="a-detail-total"><span>${esc(titulo(f))} · ${f.base==='caixa'?'Caixa':'Competência'}</span><strong>${esc(br(total))}</strong></div>${f.base==='caixa'?`<p>Composição líquida da rubrica. Valores negativos reduzem o total; resíduos das contas pai permanecem identificados.</p><div class="a-composicao">${rows.map(r=>`<button data-a-conta="${esc(r.code)}"><span><small>${esc(r.code)}${r.residuo?' · parcela própria da conta pai':''}</small>${esc(r.name)}</span><b class="${tom(r.valor)}">${esc(br(r.valor))} ↗</b></button>`).join('')||'<p>Não há composição disponível.</p>'}</div>`:'<p>A origem desta apuração é por rubrica; o cache não contém rateio para contas ou lançamentos.</p>'}`;
    }else if(tipo==='conta'){
      const c=f.cells.find(c=>c.code===id)||PlanoContas.catalogo(state.records,state.periodo.split('/')[1],state.periodo).find(c=>c.code===id),p=c?.parent&&f.cells.find(x=>x.code===c.parent),mov=M.movimentos(f,id),re=M.retrabalhos(fontesRetrabalho(),f.labels).itens.filter(r=>r.contas.some(x=>x===id||x.startsWith(id+'.')));
      title=(c?.code||id)+' · '+(c?.name||'Conta');html=`<div class="a-detail-total"><span>${esc(p?'Grupo pai: '+p.name:'Conta raiz')} · ${esc(titulo(f))}</span><strong>${esc(br(c?.value))}</strong></div><div class="a-atalhos">${btn('Lançamentos ('+mov.length+')','data-a-detail-tab="movimentos"')}${btn('Histórico de 12 meses','data-a-detail-tab="historico"')}${btn('Retrabalhos ('+re.length+')','data-a-detail-tab="retrabalhos"')}${btn('↓ Movimentos CSV',`data-a-export-conta="${esc(id)}"`)}</div><section id="aTabMovimentos"><h3>Lançamentos vinculados</h3>${tabelaMovimentos(mov)}</section><section id="aTabHistorico" hidden><h3>Histórico da conta</h3>${historicoHTML(id)}</section><section id="aTabRetrabalhos" hidden><h3>Retrabalhos associados</h3>${re.length?re.map((r)=>btn('O.S. '+r.osNumero+' · '+r.cliente,`data-a-retrabalho="${esc(r.key)}"`)).join(''):'<p>Nenhum vínculo explícito disponível na carga.</p>'}</section>`;
      const ref=referencia(f);
      if(ref){
        const comp=M.compararConta(f,ref,id);
        const resumo=comp.disponivel?esc(titulo(ref))+' · '+esc(br(comp.anterior))+(comp.delta!=null?' · diferença de '+esc(br(comp.delta))+(comp.pct==null?'':' · '+esc(pct(comp.pct))):' · período parcial'):'Sem base comparável';
        html=html.replace('<div class="a-atalhos">',`<p class="a-muted">${resumo}</p><div class="a-atalhos">`);
      }
      html+=`<h3>Atalhos da conta</h3><div class="a-atalhos">${btn('Abrir no Plano de Contas',`data-a-plano="${esc(id)}"`)}${re.slice(0,6).map(r=>btn('Retrabalho · O.S. '+r.osNumero,`data-a-retrabalho="${esc(r.key)}"`)).join('')}</div>`;
    }else if(tipo==='os'){
      title='O.S. '+id;const mov=f.itens.flatMap(i=>i.reg?.eventos||[]).filter(e=>(e.ordensServico||[]).map(String).includes(String(id))),re=M.retrabalhos(fontesRetrabalho(),f.labels).itens.filter(r=>r.osNumero===String(id)||String(r.osId)===String(id));
      html=`<p>Vínculos presentes no cache de ${esc(titulo(f))}. A O.S. completa permanece no PCP/Mubisys.</p>${tabelaMovimentos(mov)}<h3>Retrabalhos identificados</h3>${re.map(r=>btn(r.id+' · '+br(r.custoRegistrado),`data-a-retrabalho="${esc(r.key)}"`)).join('')||'<p>Sem vínculo de retrabalho disponível.</p>'}`;
    }else if(tipo==='retrabalho'){
      const r=M.retrabalhos(fontesRetrabalho(),f.labels).itens.find(r=>r.key===id);if(!r)return;title='Retrabalho · O.S. '+r.osNumero;
      const movimentos=f.itens.flatMap(i=>i.reg?.eventos||[]).filter(e=>e.empresa===r.empresa&&r.movimentosIds.includes(String(e.pagamentoId)));
      html=`<div class="a-detail-total"><span>${esc(r.cliente)} · ${esc(dt(r.data))}</span><strong>${esc(br(r.custoRegistrado))}</strong><small>Custo registrado${r.custoEstimado!=null?' · estimativa separada '+esc(br(r.custoEstimado)):''}</small></div><dl class="a-dl"><dt>Motivo</dt><dd>${esc(r.motivo)}</dd><dt>Status</dt><dd>${esc(r.status)}</dd><dt>Serviço</dt><dd>${esc(r.servico)}</dd><dt>Empresa</dt><dd>${esc(r.empresa)}</dd><dt>Tratamento no resultado</dt><dd>${r.incluidoDRE?'Marcado na carga como já incluído na DRE':'Impacto contábil ainda não vinculado'}</dd></dl><h3>Contas impactadas</h3>${r.contas.map(c=>btn(c,`data-a-conta="${esc(c)}"`)).join('')||'<p>Sem vínculo de conta na carga.</p>'}<h3>Lançamentos relacionados por ID e empresa</h3>${tabelaMovimentos(movimentos)}`;
    }
    dialog(title,`<div class="a-app a-detail">${ui.pilha.length>1?btn('← Voltar ao detalhe anterior','data-a-detail-back'):''}${html}</div>`);$$('detailDialog').classList.add('a-drawer');$$('detailTitle').tabIndex=-1;$$('detailTitle').focus();
  }
  function filtrarRetrabalho(re){return re.itens.filter(r=>(!ui.reBusca||M.normal([r.osNumero,r.motivo].join(' ')).includes(M.normal(ui.reBusca)))&&(!ui.reCliente||r.cliente===ui.reCliente)&&(!ui.reServico||r.servico===ui.reServico)&&(!ui.reConta||r.contas.some(c=>c===ui.reConta||c.startsWith(ui.reConta+'.'))));}
  function retrabalho(){const f=foto(),re=M.retrabalhos(fontesRetrabalho(),f.labels),rows=filtrarRetrabalho(re),total=M.soma(rows.filter(r=>r.custoRegistrado!=null).map(r=>r.custoRegistrado)),ranking=new Map();for(const r of rows){const a=ranking.get(r.cliente)||{n:0,c:0};a.n++;if(r.custoRegistrado!=null)a.c+=Math.round(r.custoRegistrado*100);ranking.set(r.cliente,a);}const options=(rs,v)=>'<option value="">Todos</option>'+[...new Set(rs)].sort().map(s=>`<option value="${esc(s)}" ${v===s?'selected':''}>${esc(s)}</option>`).join('');
    return `<div class="a-app">${contexto(f)}<div class="a-toolbar"><span class="a-badge">${re.completa?'Cobertura registrada':'Carga incompleta'}</span><div class="a-export">${btn('↓ CSV','data-a-export="csv"')}${btn('↓ PDF','data-a-export="pdf"')}</div></div><div class="a-kpis a-kpis-tres"><div class="a-metrica"><span>Custo registrado identificado</span><strong>${esc(br(re.registrado))}</strong><small>${re.completa?'Período coberto':'Subtotal disponível; não é o total comprovado do mês'}</small></div><div class="a-metrica"><span>Estimativa separada</span><strong>${esc(br(re.estimado))}</strong><small>Somente itens sem custo registrado</small></div><div class="a-metrica"><span>Sobre o resultado, em valor absoluto</span><strong>${f.valores.resultado&&re.registrado!=null?esc(pct(re.registrado/Math.abs(f.valores.resultado)*100)):'—'}</strong><small>${re.itens.length} registro(s) · ${re.semCusto} sem custo · ${re.semVinculo} sem conta</small></div></div><div class="a-filtros"><label>O.S. ou motivo<input id="aBuscaRetrabalho" type="search" value="${esc(ui.reBusca)}"></label><label>Cliente<select id="aReCliente">${options(re.itens.map(r=>r.cliente),ui.reCliente)}</select></label><label>Tipo de serviço<select id="aReServico">${options(re.itens.map(r=>r.servico),ui.reServico)}</select></label><label>Conta<select id="aReConta">${options(re.itens.flatMap(r=>r.contas),ui.reConta)}</select></label></div>${painel('Pedidos e ordens de retrabalho',rows.length?`<p class="a-muted">${rows.length} item(ns) no filtro · custo registrado conhecido: ${esc(br(total))}</p><div class="a-table-scroll"><table class="a-table"><thead><tr><th>O.S. / cliente</th><th>Motivo / serviço</th><th>Data</th><th>Custo registrado</th><th>Estimativa</th><th>Contas</th><th>Status</th></tr></thead><tbody>${rows.slice(ui.rePagina*50,(ui.rePagina+1)*50).map(r=>`<tr><td><button data-a-retrabalho="${esc(r.key)}"><b>O.S. ${esc(r.osNumero)} ↗</b><small>${esc(r.cliente)}</small></button></td><td>${esc(r.motivo)}<small>${esc(r.servico)}</small></td><td>${esc(dt(r.data))}</td><td class="a-num">${esc(br(r.custoRegistrado))}</td><td class="a-num">${esc(br(r.custoEstimado))}</td><td>${r.contas.map(c=>`<button data-a-conta="${esc(c)}">${esc(c)}</button>`).join(' ')||'Sem vínculo'}</td><td>${esc(r.status)}</td></tr>`).join('')}</tbody></table></div><div class="a-toolbar">${btn('← Anterior',`data-a-re-pagina="-1" ${ui.rePagina?'':'disabled'}`)}<span>Página ${ui.rePagina+1} de ${Math.ceil(rows.length/50)}</span>${btn('Próxima →',`data-a-re-pagina="1" ${(ui.rePagina+1)*50<rows.length?'':'disabled'}`)}</div>`:vazio(re.completa?'Nenhum retrabalho no filtro':'Dados de retrabalho ainda incompletos',re.completa?'O filtro não retornou registros.':'O cache atual não comprova a lista de retrabalhos. Consulte os campos pendentes em Configurações e Dados.',go('config','Ver pendências da carga →')))}${painel('Incidência por cliente',ranking.size?`<div class="a-ranking">${[...ranking].sort((a,b)=>b[1].c-a[1].c).map(([c,v])=>`<button data-a-cliente="${esc(c)}"><span><b>${esc(c)}</b><small>${v.n} ocorrência(s)</small></span><strong>${esc(br(v.c/100))} conhecido</strong></button>`).join('')}</div>`:'<p class="a-muted">Ranking disponível após a carga identificar os retrabalhos.</p>')}${re.avisos.length?`<details class="a-notas"><summary>Conferir ${re.avisos.length} ponto(s) da carga</summary>${re.avisos.map(a=>`<p>${esc(a)}</p>`).join('')}</details>`:''}${notas(f)}</div>`;
  }
  function cfo(){const f=foto(),p=referencia(f),r=M.retrabalhos(fontesRetrabalho(),f.labels);return `<div class="a-app">${base(f,true)}${contexto(f)}${avisoReferencia(f,p)}<div class="a-dupla">${painel('Grupos que mais pesam',listaRanking(f,8))}${painel('O que conferir agora',`<ul class="a-acoes"><li>${f.parcial?'O período é parcial. Confira o corte antes de comparar com um mês inteiro.':'Confira a cobertura e a conciliação antes de fechar o período.'}</li><li>${r.completa?'Confira os custos de retrabalho vinculados às contas.':'Complete a identificação de retrabalhos para medir o custo total.'}</li><li>Selecione uma referência para comparar as contas.</li></ul><div class="a-atalhos">${go('conferencia','Conferir a carga →')}${go('retrabalho','Examinar retrabalho →')}</div>`)}</div>${p?painel('Variações por conta',`<div class="a-table-scroll"><table class="a-table"><thead><tr><th>Conta</th><th>${esc(titulo(f))}</th><th>${esc(titulo(p))}</th><th>Variação R$</th></tr></thead><tbody>${f.cells.filter(c=>c.code.split('.').length===2).map(c=>{const prev=p.cells.find(x=>x.code===c.code)?.value;return {c,prev,d:M.compararConta(f,p,c.code).delta};}).sort((a,b)=>Math.abs(b.d||0)-Math.abs(a.d||0)).slice(0,15).map(({c,prev,d})=>`<tr><td><button data-a-conta="${esc(c.code)}">${esc(c.code+' '+c.name)} ↗</button></td><td>${esc(br(c.value))}</td><td>${esc(br(prev))}</td><td>${esc(br(d))}</td></tr>`).join('')||'<tr><td colspan="4">Não há contas disponíveis nesta base.</td></tr>'}</tbody></table></div>`):''}${notas(f)}</div>`;}
  const legacyPages=paginasDoApp;
  const legacyWirePlano=wirePlanoContas;
  wirePlanoContas=function(){if(state.view==='detalhe'&&document.querySelector('#pageContent .a-app'))return;return legacyWirePlano();};
  paginasDoApp=function(){const p=legacyPages();return {...p,inicio:visao,dre:resultado,detalhe:contas,retrabalho,analises:cfo,cfo,config:()=>`<div class="a-app">${painel('Configurações e Dados',`<div class="a-atalhos">${go('parametros','Parâmetros e saldos iniciais →')}${go('conferencia','Conferência de qualidade →')}${go('glossario','Glossário →')}</div>`)}${painel('Carga de retrabalho: campos necessários',`<p>A tela já lê registros explícitos em <code>registro.retrabalhos</code>. A carga precisa informar identificador estável, empresa, O.S., data, cliente, serviço, motivo, status, custo registrado ou estimado e vínculos com contas e pagamentos.</p><p>Sem <code>retrabalhoCobertura.completa</code> a tela apresenta apenas o subtotal conhecido. A integração atual do ERP continua somente leitura.</p>`)}</div>`+p.config()};};
  METADATA_TELAS.inicio=['Visão Geral','O resultado do período e os caminhos para investigar.'];METADATA_TELAS.dre=['Resultado (DRE)','Da receita ao resultado, com a composição de cada valor.'];METADATA_TELAS.detalhe=['Plano de Contas','Encontre a conta. Confira os valores. Investigue os movimentos.'];METADATA_TELAS.retrabalho=['Retrabalho','Custos identificados, estimativas e vínculos com o resultado.'];METADATA_TELAS.analises=['Análises','Onde o resultado muda e o que precisa de atenção.'];METADATA_TELAS.config=['Configurações e Dados','Parâmetros, qualidade, atualização e acesso.'];
  Object.assign(MENU_PAI,{retrabalho:'analises',cfo:'analises',indicadores:'analises',custos:'analises',precos:'analises',permutas:'analises',dfc:'caixa',giro:'caixa',recebiveis:'caixa',balanco:'caixa',parametros:'config',conferencia:'config',glossario:'config'});
  const originalRender=render;
  render=function(){originalRender();if(!state.D)return;const modern=['inicio','dre','detalhe','retrabalho','analises','cfo'].includes(state.view);document.body.classList.toggle('analise-ativa',modern);decorarTopo();if(modern){$$('qualityBar').hidden=true;$$('cfoTools').hidden=true;$$('periodCompare').hidden=true;$$('pageDesc').hidden=false;}let nav=$$('aSubnav');if(nav)nav.remove();let tabs=MENU_PAI[state.view]==='analises'||state.view==='analises'?[['analises','Análise CFO'],['retrabalho','Retrabalho'],['indicadores','Indicadores'],['precos','Preço e margem'],['permutas','Permutas']]:MENU_PAI[state.view]==='caixa'||state.view==='caixa'?[['caixa','Planejamento'],['dfc','Fluxo de Caixa'],['giro','Capital de Giro'],['recebiveis','Recebíveis'],['balanco','Balanço']]:MENU_PAI[state.view]==='config'||state.view==='config'?[['config','Dados e atualização'],['parametros','Parâmetros'],['conferencia','Conferência'],['glossario','Glossário']]:[];if(tabs.length){nav=document.createElement('nav');nav.id='aSubnav';nav.className='a-subnav';nav.setAttribute('aria-label','Seções da área');nav.innerHTML=tabs.map(([v,t])=>btn(t,`data-a-go="${v}" aria-current="${v===state.view||v==='analises'&&state.view==='cfo'?'page':'false'}"`)).join('');$$('pageContent').before(nav);}const foot=$$('footMeta');if(modern){const f=foto();foot.textContent='Mubisys · somente leitura · '+status(f)+' · atualizado em '+dataHora(f.atualizadoEm);} };
  function exportRows(){const f=foto(),meta=[['Impresilk · '+(METADATA_TELAS[state.view]?.[0]||'Análise')],['Período',state.view==='dre'&&ui.modoDRE==='ano'?'Tabela anual '+state.periodo.split('/')[1]+' · referência '+titulo(f):titulo(f)],['Base',f.base],['Status',status(f)],['Atualizado em',dataHora(f.atualizadoEm)],[]];if(state.view==='retrabalho'){const rows=filtrarRetrabalho(M.retrabalhos(fontesRetrabalho(),f.labels));return [...meta,['O.S.','Cliente','Data','Serviço','Motivo','Custo registrado','Custo estimado','Contas','Status','Já incluído na DRE'],...rows.map(r=>[r.osNumero,r.cliente,dt(r.data),r.servico,r.motivo,r.custoRegistrado,r.custoEstimado,r.contas.join(', '),r.status,r.incluidoDRE?'Sim':'Não vinculado'])];}if(state.view==='detalhe'){const fav=favoritos();return [...meta,['Código','Nome','Grupo pai','Tipo','Valor','Monitorada'],...f.cells.filter(c=>(!ui.busca||M.normal(c.code+' '+c.name).includes(M.normal(ui.busca)))&&(ui.tipo==='todos'||nomeTipo(c,f)===ui.tipo)&&(!ui.favoritas||fav.has(c.code))).map(c=>[c.code,c.name,c.parent||'',nomeTipo(c,f),c.value,fav.has(c.code)?'Sim':'Não'])];}const rows=linhas(f);if(state.view==='dre'&&ui.modoDRE==='ano'){const ms=PT_MON.map(m=>foto(m+'/'+state.periodo.split('/')[1],[m+'/'+state.periodo.split('/')[1]]));return [...meta,['Rubrica',...ms.map(m=>m.label+(m.parcial?' · parcial':''))],...rows.map(([k,t])=>[t,...ms.map(m=>m.valores[k])])];}const p=referencia(f);
    if(state.view==='inicio'&&f.base==='caixa')rows.push(['variacao','Variação de caixa',1]);
    if(!p)return [...meta,['Rubrica',titulo(f)],...rows.map(([k,t])=>[t,f.valores[k]])];
    meta.splice(-1,0,['Referência',titulo(p),status(p)]);
    if(f.parcial||p.parcial){
      meta.splice(-1,0,['Período parcial · valores sem cálculo de variação']);
      return [...meta,['Rubrica',titulo(f),titulo(p)],...rows.map(([k,t])=>[t,f.valores[k],p.valores[k]])];
    }
    return [...meta,['Rubrica',titulo(f),titulo(p),'Variação R$','Variação %'],...rows.map(([k,t])=>{
      const d=M.comparar(f,p,k);return [t,f.valores[k],p.valores[k],d.delta,pct(d.pct)];
    })];
  }
  async function exportarPDF(rows){
    const JsPDF=await PDFCFO.carregar(),corte=rows.findIndex(r=>!r.length),table=rows.slice(corte+1),anual=state.view==='dre'&&ui.modoDRE==='ano'&&table[0].length===13;
    const doc=new JsPDF({orientation:table[0].length>8?'landscape':'portrait'}),grupos=anual?[1,7].map(inicio=>table.map(r=>[r[0],...r.slice(inicio,inicio+6)])):[table];
    const format=v=>pdfTexto(typeof v==='number'?br(v):v==null?'—':v);
    for(const [indice,g]of grupos.entries()){
      if(indice)doc.addPage();doc.setFontSize(17);doc.setTextColor(56,64,232);doc.text('Impresilk | Financeiro',14,18);
      doc.setFontSize(9);doc.setTextColor(60);let y=27;
      for(const r of rows.slice(0,corte)){const ls=doc.splitTextToSize(pdfTexto(r.join(' · ')),doc.internal.pageSize.getWidth()-28);doc.text(ls,14,y);y+=ls.length*4.5;}
      if(anual){doc.text(indice?'Julho a dezembro':'Janeiro a junho',14,y+2);y+=7;}
      doc.autoTable({startY:y+5,head:[g[0].map(format)],body:g.slice(1).map(r=>r.map(format)),styles:{fontSize:8,cellPadding:2.5,overflow:'linebreak'},columnStyles:anual?{0:{cellWidth:60}}:{},headStyles:{fillColor:[56,64,232]},margin:{left:14,right:14,bottom:18},rowPageBreak:'avoid',didParseCell:d=>{if(d.section==='body'&&typeof g[d.row.index+1]?.[d.column.index]==='number')d.cell.styles.halign='right';},didDrawPage:()=>{doc.setFontSize(8);doc.setTextColor(90);doc.text(pdfTexto('Uso gerencial · '+titulo(foto())+' · '+status(foto())+' · página '+doc.getCurrentPageInfo().pageNumber),14,doc.internal.pageSize.getHeight()-9);}});
    }
    doc.save('impresilk-'+state.view+'-'+state.periodo.replace('/','-')+'.pdf');
  }
  const rerender=()=>render();
  // Valores monetários nunca quebram os centavos em outra linha no celular.
  function ajustarValores(){for(const el of document.querySelectorAll('.a-metrica>strong')){el.style.fontSize='';let size=parseFloat(getComputedStyle(el).fontSize);while(el.scrollWidth>el.clientWidth+1&&size>12){size--;el.style.fontSize=size+'px';}}}
  const renderComNavegacao=render;
  render=function(){renderComNavegacao();ajustarValores();};
  const renderComValores=render;
  render=function(){renderComValores();if(state.view==='retrabalho'){let status=$$('aPCPStatus');if(!status){status=document.createElement('div');status.id='aPCPStatus';document.querySelector('#pageContent .a-app')?.prepend(status);}if(status)status.innerHTML=statusPCP();}carregarPCP();};
  window.addEventListener('resize',ajustarValores);
  METADATA_TELAS.caixa=['Caixa','Fluxo de caixa, planejamento, capital de giro e recebíveis.'];
  document.addEventListener('click',async e=>{const b=e.target.closest?.('button');if(!b)return;const d=b.dataset;
    if(d.aBase){dreUI.base=d.aBase;rerender();}
    if(d.aGo){ui.detalheFoto=null;state.view=d.aGo;rerender();}
    if(d.aPlano){ui.busca=d.aPlano;ui.tipo='todos';ui.favoritas=false;$$('detailDialog').close();state.view='detalhe';rerender();}
    if('aRetryPcp'in d){pcpCache.delete(pcpChave());rerender();}
    if(d.aRubrica&&b.matches('button')){ui.detalheFoto=null;abrir('rubrica',d.aRubrica);}
    if(d.aMesRubrica){const [l,k]=d.aMesRubrica.split('|');ui.detalheFoto=foto(l,[l]);abrir('rubrica',k);}
    if(d.aConta)abrir('conta',d.aConta);
    if(d.aOs)abrir('os',d.aOs);
    if(d.aRetrabalho)abrir('retrabalho',d.aRetrabalho);
    if(d.aExpand){ui.abertos.has(d.aExpand)?ui.abertos.delete(d.aExpand):ui.abertos.add(d.aExpand);rerender();}
    if('aExpandirTodas'in d){ui.abertos=new Set(PlanoContas.catalogo(state.records,state.periodo.split('/')[1],state.periodo).map(c=>c.code));rerender();}
    if('aRecolher'in d){ui.abertos.clear();rerender();}
    if(d.aFavorito){const fav=favoritos();fav.has(d.aFavorito)?fav.delete(d.aFavorito):fav.add(d.aFavorito);try{localStorage.setItem(favKey(),JSON.stringify([...fav]));}catch{toast('Não foi possível guardar as contas monitoradas neste aparelho.');}rerender();}
    if('aSoFavoritas'in d){ui.favoritas=!ui.favoritas;rerender();}
    if(d.aDreModo){ui.modoDRE=d.aDreModo;rerender();}
    if(d.aRePagina){ui.rePagina=Math.max(0,ui.rePagina+Number(d.aRePagina));rerender();}
    if(d.aCliente){ui.reCliente=d.aCliente;ui.rePagina=0;rerender();}
    if(d.aDetailTab)for(const [k,id]of [['movimentos','aTabMovimentos'],['historico','aTabHistorico'],['retrabalhos','aTabRetrabalhos']])if($$(id))$$(id).hidden=k!==d.aDetailTab;
    if('aDetailBack'in d){ui.pilha.pop();const v=ui.pilha.at(-1);if(v)abrir(v.tipo,v.id,false);}
    if(d.aLegado){dialog('Apuração e revisões',legacyPages().dre());wireDRE();}
    if(d.aExportConta){const f=ui.detalheFoto||foto(),rows=M.movimentos(f,d.aExportConta);download('movimentos-'+d.aExportConta+'.csv',M.csv([['Período',titulo(f)],['Conta',d.aExportConta],['Base',f.base],[],['Data','Empresa','Título','Pagamento','Conta','Valor','O.S.'],...rows.map(r=>[r.data,r.empresa,r.tituloId,r.pagamentoId,r.contaGerencial,br(r.valor),(r.ordensServico||[]).join(', ')])]),'text/csv;charset=utf-8');}
    if(d.aExport){b.disabled=true;try{const rows=exportRows();if(d.aExport==='csv')download('impresilk-'+state.view+'.csv',M.csv(rows),'text/csv;charset=utf-8');else await exportarPDF(rows);}catch(err){toast('Exportação não concluída: '+err.message,'err');}finally{b.disabled=false;}}
  });
  document.addEventListener('input',e=>{const m={aBuscaConta:'busca',aBuscaRetrabalho:'reBusca'},key=m[e.target.id];if(!key)return;const el=e.target,id=el.id,pos=el.selectionStart;ui[key]=el.value;ui.rePagina=0;rerender();const novo=$$(id);novo?.focus();novo?.setSelectionRange(pos,pos);});
  document.addEventListener('change',e=>{if(e.target.id==='aCompararPeriodo'){
      const valor=e.target.value;
      if(telaNoAno())state.anoComparar=valor||'nenhum';
      else state.comparar=F.periodo(valor)&&monthSortKey(valor)!==monthSortKey(state.periodo)?valor:'';
      rerender();return;
    }
    const m={aTipoConta:'tipo',aReCliente:'reCliente',aReServico:'reServico',aReConta:'reConta'},k=m[e.target.id];if(k){ui[k]=e.target.value;ui.rePagina=0;rerender();}});
  $$('detailDialog')?.addEventListener('close',()=>{$$('detailDialog').classList.remove('a-drawer');ui.pilha=[];ui.detalheFoto=null;const foco=ui.foco;ui.foco=null;foco?.isConnected&&foco.focus();});
  // Reutiliza a navegação, autenticação e estado existentes. A primeira carga autenticada chama render().
  window.ImpresilkAnalise={render:rerender,abrirConta:code=>abrir('conta',code),exportRows,status,foto};
})();
