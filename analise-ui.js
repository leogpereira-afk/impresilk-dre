/* Camada de apresentação sobre o cache e os cálculos existentes. Sem mutações no ERP. */
(() => {
  'use strict';
  const M=DREAnalise, ui={tipo:'todos',favoritas:false,abertos:new Set(['1','2']),reBusca:'',reConta:'',reServico:'',reCliente:'',rePagina:0,pagina:0,modoDRE:'detalhada',pilha:[],foco:null};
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
  // Um intervalo termina no mês selecionado. Só a leitura da DRE é afetada.
  let janela=null;
  const inicioIntervalo=()=>state.view==='dre'&&!telaNoAno()&&janela?.fim===state.periodo&&janela.base===dreUI.base?janela.inicio:null;
  const labels=()=>inicioIntervalo()?PT_MON.slice(PT_MON.indexOf(inicioIntervalo().split('/')[0]),PT_MON.indexOf(state.periodo.split('/')[0])+1).map(m=>m+'/'+state.periodo.split('/')[1]):telaNoAno()?PT_MON.slice(0,PT_MON.indexOf(state.periodo.split('/')[0])+1).map(m=>m+'/'+state.periodo.split('/')[1]):[state.periodo];
  const foto=(label=state.periodo,ls=labels())=>M.fotografia(state.records,state.cfg,label,dreUI.base,ls,window.CompetenciaERP?.resolver());
  const exibido=v=>M.numero(v)==null?null:Math.abs(v)<.05?0:v;
  const pct=v=>exibido(v)===null?'—':exibido(v).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';
  const br=v=>v==null?'—':money(v),dt=v=>/^\d{4}-\d{2}-\d{2}/.test(v||'')?v.slice(0,10).split('-').reverse().join('/'):'Não informada';
  const dataHora=v=>v&&Number.isFinite(+new Date(v))?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'Não registrada';
  const tom=(n,positivo=true)=>n==null||n===0?'':(n>0)===positivo?'a-positivo':'a-negativo';
  const favKey=()=>STORE_KEY+':contas-monitoradas';
  const favoritos=()=>{try{return new Set(JSON.parse(localStorage.getItem(favKey())||'[]'));}catch{return new Set();}};
  const titulo=f=>f.labels.length>1?(f.labels[0].startsWith('Jan/')?'Ano até '+f.label:f.labels[0]+' a '+f.label):f.label;
  function status(f){
    if(!f.cobertura)return 'Sem carga do período';
    if(!f.mesmoEscopo)return 'Escopos diferentes · conferir';
    if(f.cobertura<f.esperados)return `Carga incompleta · ${f.cobertura}/${f.esperados} meses`;
    if(f.base==='caixa'&&f.valores.variacao==null)return 'Totais a conferir';
    if(f.previa)return 'Prévia gerencial'+(f.parcial?' · parcial':'')+(f.corte?' até '+dt(f.corte).slice(0,5):'');
    if(f.fechado)return 'Fechado';
    if(f.reaberto)return f.labels.length>1?'Inclui mês reaberto':'Reaberto';
    if(f.parcial)return 'Parcial'+(f.corte?' até '+dt(f.corte).slice(0,5):' · a validar');
    if(f.base==='competencia')return 'Apuração preenchida · a validar';
    return f.coberturaValidada?'Cobertura registrada · a conferir':'Cobertura a conferir';
  }
  const vazio=(t,d,acao='')=>`<section class="a-vazio"><span aria-hidden="true">◌</span><h2>${esc(t)}</h2><p>${esc(d)}</p>${acao}</section>`;
  const btn=(label,attr='',cls='')=>`<button type="button" class="a-button ${cls}" ${attr}>${esc(label)}</button>`;
  const painel=(title,body,action='',icone='')=>`<section class="a-painel"><header><h2>${vigIcone(icone)}${esc(title)}</h2>${action}</header>${body}</section>`;
  const go=(v,label)=>btn(label,`data-go="${v}"`);
  function contexto(f){return `<div class="a-contexto"><span class="a-badge ${f.parcial?'a-parcial':''}">${esc(status(f))}</span><span>${esc(titulo(f))} · ${f.base==='caixa'?'Caixa gerencial':f.previa?'Competência · '+CompetenciaERP.baseNome(f.previa):'Competência informada'}</span><span>${vigIcone('relogio')}Atualização · ${esc(dataHora(f.atualizadoEm))}</span></div>`;}
  function base(f,principal=false){return `<div class="a-toolbar"><div class="a-segment" role="group" aria-label="Base da análise">${['caixa','competencia'].map(b=>btn(b==='caixa'?'Caixa':'Competência',`data-a-base="${b}" aria-pressed="${f.base===b}"`)).join('')}</div>${principal?compararEscolha(f):''}<div class="a-export">${btn('↓ CSV','data-a-export="csv"')}${btn('↓ PDF','data-a-export="pdf"')}</div></div>`;}
  function notas(f){
    if(f.previa)return '<details class="a-notas"><summary>Como interpretar a prévia</summary><p>A referência de 100% é '+esc(CompetenciaERP.baseNome(f.previa))+'. Os títulos que compõem a DRE entram pela competência indicada, independentemente da baixa. O saldo parcial desconta os gastos identificados uma única vez.</p><p>Os valores abaixo do saldo servem para conferência e não foram deduzidos. A apuração do financeiro exige revisão de estoques, tributos e ajustes do período. A variação requer datas completas e referência positiva.</p></details>';
    return `<details class="a-notas"><summary>ⓘ Como interpretar os números</summary><p>${f.base==='caixa'?'Receita e resultado seguem os recebimentos e pagamentos classificados na DRE gerencial de caixa. Compras pagas não equivalem ao custo contábil do que foi vendido.':'Competência usa a apuração revisada existente; valores ausentes permanecem sem apuração. Ela não é distribuída automaticamente pelas contas de caixa.'}</p><p>Contas pai já incluem suas filhas. A composição desconta os valores das filhas para evitar duplicidade. Fechado só aparece quando o fechamento está registrado. Dados de períodos parciais podem mudar.</p><p>Com um período parcial, o painel mostra os dois valores sem calcular a diferença. A variação percentual exige referência positiva.</p><p>A análise vertical mostra o valor como percentual da receita bruta da mesma base e do mesmo período. No acumulado, usamos os totais do período. A análise horizontal compara os períodos selecionados. Se a receita ou a referência não for positiva, o respectivo percentual fica em branco ou aparece como “—”.</p><p>Retrabalho é uma análise do custo identificado: ele não é descontado novamente da DRE. Estimativas e custos registrados aparecem separados. Valores ausentes são mostrados como “—”.</p>${!f.mesmoEscopo?'<p>Os períodos têm escopos diferentes; os totais conjuntos foram suspensos.</p>':''}</details>`;}
  function ranking(f){return M.composicao(f,'fixas').concat(M.composicao(f,'variaveis'),M.composicao(f,'deducoes'),M.composicao(f,'despesasFinanceiras')).reduce((rows,r)=>{const root=f.cells.filter(c=>r.code===c.code||r.code.startsWith(c.code+'.')).filter(c=>c.code.split('.').length===2)[0],code=root?.code||r.code;const old=rows.get(code)||{code,name:root?.name||r.name,valor:0};old.valor+=Math.round(r.valor*100);rows.set(code,old);return rows;},new Map());}
  function listaRanking(f,limite=3){const rows=[...ranking(f).values()].sort((a,b)=>b.valor-a.valor).slice(0,limite),max=Math.max(1,...rows.map(r=>r.valor));return rows.length?`<div class="a-ranking">${rows.map((r,i)=>`<button data-a-conta="${esc(r.code)}"><span class="a-rank-n">${i+1}</span><span><b>${esc(r.name)}</b><small>${esc(r.code)}</small><i style="--largura:${Math.max(0,r.valor/max*100)}%"></i></span><strong>${esc(br(r.valor/100))}${peso(f,r.valor/100)}</strong></button>`).join('')}</div>`:'<p class="a-muted">Sem composição por conta nesta base.</p>';}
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
    detalhada:'M4 3h16v18H4zM8 8h8M8 12h8M8 16h5',graficos:'M3 3v18h18M6 16l5-7 4 3 6-8',
    vertical:'M4 21h16M6 17V9h4v8zM14 17V3h4v14z',
    horizontal:'M3 5v14M6 7h9m-3-3 3 3-3 3M6 16h15m-3-3 3 3-3 3',
    ano:'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11M15 9v11',
    cascata:'M3 4h4v8H3zM10 9h4v7h-4zM17 13h4v7h-4z',
    cmv:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 5l9 5',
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
    if(f.labels.length>1&&ref&&F.periodo(ref)&&monthSortKey(ref)!==monthSortKey(f.label)){
      const ls=f.labels.map((_,i)=>M.deslocar(ref,i+1-f.labels.length));
      return foto(ref,ls);
    }
    return ref&&F.periodo(ref)&&monthSortKey(ref)!==monthSortKey(f.label)?foto(ref,[ref]):null;
  }
  function compararEscolha(f,automatico=false){
    const ano=telaNoAno(), atual=ano?f.label.split('/')[1]:f.label;
    const origem=f.base==='competencia'&&!f.previa?Object.values(state.cfg.demonstrativosCompetencia?.meses||{}):state.records;
    const opcoes=ano?anosComparaveis().map(String):origem.map(r=>r?.label).filter(l=>F.periodo(l));
    const valor=ano?String(anoComparado()||''):state.comparar||'';
    const diferente=l=>ano?l!==atual:monthSortKey(l)!==monthSortKey(atual);
    const lista=[...new Set(opcoes)].filter(diferente).sort((a,b)=>ano?Number(b)-Number(a):monthSortKey(b)-monthSortKey(a));
    if(valor&&diferente(valor)&&!lista.includes(valor))lista.push(valor);
    return `<label class="vig-compara">${vigIcone('comparar')}Comparar<select id="aCompararPeriodo"><option value="">${automatico?(ano?'Ano anterior':'Mês anterior'):'Sem comparação'}</option>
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
    const ref=`<small>${esc(titulo(p))} · ${esc(br(p.valores[k]))} · ${esc(percentual(p,p.valores[k]))}</small>`;
    if(d.delta==null)return ref;
    return ref+`<span class="a-delta ${tom(d.delta)}">${d.delta>0?'+':''}${esc(br(d.delta))}${d.pct==null?'':' · '+esc(pct(d.pct))}</span>`;
  }
  function metrica(f,p,k,t){
    const v=f.valores[k],tem=M.numero(v)!==null,caixa=f.base==='caixa';
    const ajuda=tem?legendaPeso(f,v):!caixa&&k==='variacao'?'Disponível na base Caixa':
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
      <span>Resultado<b>${esc(br(p.resultado))}${peso(f,p.resultado)}</b></span>
      <span class="vig-operador" aria-hidden="true">+</span>
      <span>Outros movimentos<b>${esc(br(p.ajuste))}${peso(f,p.ajuste)}</b></span>
      <span class="vig-operador" aria-hidden="true">=</span>
      <span>Variação de caixa<b>${esc(br(p.movimento))}${peso(f,p.movimento)}</b></span><i aria-hidden="true"></i>
      </summary><div class="vig-miolo"><p>Estes movimentos entram ou saem do caixa sem compor o resultado gerencial. A variação mostra quanto o caixa mudou durante o período.</p>
      ${p.parcelas.map(x=>`<div><span>${esc(nomesPonte[x.id])}</span><b class="${tom(x.valor)}">${esc(assinado(x.valor))}${peso(f,x.valor)}</b></div>`).join('')||'<p>Nenhum outro movimento alterou o caixa.</p>'}
      ${go('dfc','Abrir fluxo de caixa →')} ${go('permutas','Conferir permutas →')}</div></details>`;
  }
  function resumoRetrabalho(f){
    const r=M.retrabalhos(fontesRetrabalho(),f.labels), n=r.itens.length;
    const total=r.completa&&r.itens.every(i=>i.custoRegistrado!=null);
    const texto=!n?'Nenhum registro identificado':n===1?'1 retrabalho identificado':n+' retrabalhos identificados';
    const tipo=r.registrado==null?'':total?'Custo registrado':'Subtotal registrado';
    return `<div class="a-rework-resumo">
      <span class="a-badge${r.completa?'':' a-parcial'}">${r.completa?'Cobertura registrada':'Carga incompleta'}</span>
      <strong>${r.registrado==null?'Custo não apurado':esc(br(r.registrado))}</strong>
      ${peso(f,r.registrado)}<p>${tipo?tipo+' · ':''}${texto}</p>
      ${r.estimado!=null?`<small>Estimativa separada · ${esc(br(r.estimado))} · ${esc(percentual(f,r.estimado))}</small>`:''}
      <div id="aPCPStatus">${statusPCP()}</div>
      ${go('retrabalho','Analisar retrabalho →')}</div>`;
  }
  function visao(){
    const f=foto(),p=referencia(f),v=f.valores;
    const resultado=f.labels.length>1?'Resultado acumulado':f.base==='caixa'?'Resultado do mês':'Resultado líquido';
    const aviso=!f.cobertura||!f.mesmoEscopo||f.cobertura!==f.esperados||v.resultado==null;
    return `<div class="a-app vig-inicio">${base(f,true)}${contexto(f)}${avisoReferencia(f,p)}
      <div class="a-kpis">
      ${metrica(f,p,'vendas',f.previa?CompetenciaERP.baseNome(f.previa):'Receita bruta')}
      ${f.previa&&f.cobertura?metrica(f,p,'gastos','Gastos identificados'):f.base==='competencia'&&!f.previa?metrica(f,p,'receitaLiquida','Receita líquida'):metrica(f,p,'margemContribuicao','Margem de contribuição')}
      ${f.previa?metrica(f,p,'saldoParcial','Saldo parcial'):metrica(f,p,'resultado',resultado)}
      ${f.previa?metrica(f,p,'pendentes','Sem competência'):f.base==='competencia'?metrica(f,p,'bruto','Resultado bruto'):metrica(f,p,'variacao','Variação de caixa')}</div>
      ${blocoCMV(f)}${mostrarPonte(f)}
      ${f.previa?'<div class="vig-aviso">Prévia antes de estoques, CMV e ajustes. '+go('dre','Conferir fontes')+'</div>':f.base==='competencia'&&aviso?`<div class="vig-aviso">Confira a apuração por competência para este período. ${btn('Ver apuração','data-a-legado="dre"')}</div>`:''}
      <div class="a-dupla">
      ${painel('Maiores despesas',f.previa?CompetenciaERP.detalhar(f,'gastos'):f.base==='caixa'&&!aviso?listaRanking(f):'<p class="a-muted">'+(f.base==='caixa'?'Confira a cobertura antes de ordenar as despesas.':'O detalhamento por conta está disponível na base Caixa.')+'</p>',f.base==='caixa'?go('detalhe','Explorar contas →'):'','despesas')}
      <section class="a-painel"><header><h2>${vigIcone('retrabalho')}Retrabalho no período</h2></header><div id="vigRetrabalho">${resumoRetrabalho(f)}</div></section></div>
      <nav class="a-atalhos vig-rotas" aria-label="Investigar o período">${go('dre','Resultado detalhado →')}${go('detalhe','Plano de Contas →')}${go('cfo','Análise CFO →')}${go('dfc','Fluxo de Caixa →')}</nav>
      ${notas(f)}</div>`;
  }

  function linhas(f,comCaixa=true){
    if(f.previa)return CompetenciaERP.linhas(f.previa);
    if(f.base==='competencia')return [['vendas','Receita bruta',1],['deducoes','Deduções',-1],['receitaLiquida','Receita líquida',1],['custos','Custo total das vendas',-1],['cmv','CMV · já incluído nos custos',0],['bruto','Lucro bruto',1],['despesasVendas','Despesas com vendas',-1],['administrativas','Despesas administrativas',-1],['outrasDespesas','Outras despesas operacionais',-1],
      ['outrasReceitas','Outras receitas operacionais',1],['equivalencia','Equivalência patrimonial',1],['operacional','Resultado operacional',1],
      ['receitasFinanceiras','Receitas financeiras',1],['despesasFinanceiras','Despesas financeiras',-1],['financeiro','Resultado financeiro',1],
      ['antesTributos','Resultado antes dos tributos sobre o lucro',1],['tributosLucro','Tributos sobre o lucro',-1],['tributosDiferidos','Tributos diferidos',-1],
      ['continuadas','Operações continuadas',1],['descontinuadas','Operações descontinuadas',1],['resultado','Resultado líquido',1],
      ['ebitda','EBITDA · operações continuadas',1]];
    const resultado=[['vendas','Receita bruta',1],['deducoes','Deduções',-1],['receitaLiquida','Receita líquida',1],['variaveis','Custos variáveis',-1],['margemContribuicao','Margem de contribuição',1],['fixas','Despesas fixas',-1],['ebitda','EBITDA de caixa',1],['receitasFinanceiras','Receitas financeiras',1],['despesasFinanceiras','Despesas financeiras',-1],['resultado','Resultado do período',1]];
    if(comCaixa)resultado.push(...M.linhasPonte().map(({id,nome,sentido})=>[id,nome.slice(4),sentido,true]),['variacao','Variação de caixa',1,true]);
    return resultado;
  }
  const modos={detalhada:'DRE Detalhada',vertical:'Análise vertical',horizontal:'Análise horizontal',graficos:'Gráficos',ano:'Tabela anual',cascata:'Cascata e comparação'};
  const percentual=(f,v)=>pct(M.participacao(v,f.valores.vendas));
  const peso=(f,v)=>M.numero(v)==null?'':`<small class="av-peso" title="Participação na base do período">${esc(percentual(f,v))}</small>`;
  const legendaPeso=(f,v)=>M.numero(v)==null?'':f.valores.vendas>0?percentual(f,v)+(f.previa?' da referência':' da receita bruta'):'Sem receita bruta positiva';
  const pp=v=>mudanca(v).replace('%',' p.p.');
  const mudanca=v=>(exibido(v)>0?'+':'')+pct(v);
  const subtotal=k=>['gastos','saldoParcial','operacional','financeiro','antesTributos','continuadas','resultado','variacao','margemContribuicao','receitaLiquida','ebitda','bruto'].includes(k);
  const anoDe=f=>f.label.split('/')[1];
  const fotoMes=l=>foto(l,[l]);
  const mesesDoAno=f=>PT_MON.map(m=>fotoMes(m+'/'+anoDe(f)));
  function referenciaDRE(f){
    const escolhida=referencia(f);
    if(escolhida||ui.modoDRE!=='horizontal')return escolhida;
    const ls=f.labels.map(l=>M.deslocar(l,telaNoAno()?-12:-f.labels.length));
    return foto(ls.at(-1),ls);
  }
  function blocoCMV(f){
    const comp=f.base==='competencia'&&!f.previa?f:M.fotografia(state.records,state.cfg,f.label,'competencia',f.labels);
    const v=comp.valores.cmv,n=comp.itens.filter(i=>i.valores.cmv!=null).length;
    const empresa=comp.itens.find(i=>i.comp)?.comp.company;
    const estado=!comp.mesmoEscopo?'Empresas diferentes':v!=null?br(v):n?n+' de '+comp.esperados+' meses':'Não informado';
    const resumo=v==null?'Ver apuração':legendaPeso(comp,v)+(comp.parcial?' · parcial':'');
    return `<details class="av-cmv"><summary><span>${vigIcone('cmv')}<span><b>CMV</b> · Custo das mercadorias vendidas</span></span>
      <span class="av-origem">Competência · ${esc(titulo(comp))}</span>
      <strong>${esc(estado)}</strong><span class="av-origem">${esc(resumo)}</span></summary>
      <div class="av-cmv-corpo"><p>O CMV detalha a parcela de mercadorias para revenda incluída nos custos. Ele não reduz o resultado uma segunda vez. O percentual usa a receita bruta por competência.${empresa&&comp.mesmoEscopo?' Empresa · '+esc(empresa)+'.':''}</p>
      ${v==null?'<p>Para apurar, informe o CMV de cada mês na competência. Compras pagas e materiais de produção ficam separados.</p>':''}
      ${comp.itens.map(i=>`<div><b>${esc(i.label)}</b><span>${esc(br(i.valores.cmv))}</span><span>${esc(percentual(i,i.valores.cmv))}</span>${state.permissoes?.admin?btn(i.valores.cmv==null?'Informar CMV':'Revisar CMV',`data-a-cmv="${esc(i.label)}" aria-label="${i.valores.cmv==null?'Informar CMV':'Revisar CMV'} de ${esc(i.label)}"`):'<span>'+esc(i.comp?.fonte||'Sem apuração')+'</span>'}</div>`).join('')}
      </div></details>`;
  }
  function botaoRubrica(k,t){
    const attr=`data-a-rubrica="${k}"`;
    return `<button type="button" ${attr}>${esc(t)}</button>`;
  }
  // A linha da conta já participa do total da rubrica. Expandir só altera a apresentação.
  const expansao={abertos:new Set(),recolhidos:new Set(),mensal:false,ocultarZeradas:false};
  const cacheInternas=new WeakMap();
  function planoDRE(f){
    if(!cacheInternas.has(f)){
      const codigos=new Set(f.cells.map(c=>c.code));
      const nivelAusente=f.cells.some(c=>paisDaConta(c.code).some(p=>!codigos.has(p)));
      // Se faltou um nível na carga mensal, recuperar apenas seu título do catálogo
      // do ano. O saldo continua vindo exclusivamente das parcelas do período.
      const catalogo=nivelAusente?PlanoContas.catalogo(state.records,anoDe(f),f.label).filter(c=>c.names.length===1):[];
      const {grupos,porConta,variadas}=M.estruturaPlano(f,catalogo);
      const indice=Object.fromEntries(Object.entries(grupos).map(([k,lista])=>[k,new Map(lista.map(i=>[i.id,i]))]));
      // Entradas e Saídas ficam no Plano. A DRE já separa as parcelas por sinal.
      for(const [code,partes] of porConta)if(code.includes('.')){
        for(const p of partes)if(p.temFilhas){
          const titulo=p.misturada?{name:'Nomes diferentes no período',valor:null}:{};
          indice[p.k].set(p.id,{...p,...titulo,plano:true});
        }
      }
      cacheInternas.set(f,{grupos,porConta,indice,variadas,secoes:principaisDRE(linhas(f))});
    }
    return cacheInternas.get(f);
  }
  const contasInternas=f=>planoDRE(f).indice;
  function internaDe(f,k,id){
    if(!f)return null;
    const item=contasInternas(f)[k]?.get(id);
    if(!String(id).startsWith('plano:'))return item;
    // Um grupo pode ter só um lançamento próprio em um dos meses da matriz.
    const parte=item||planoDRE(f).porConta.get(id.slice(6))?.find(r=>r.k===k);
    return !parte||parte.misturada?null:item||{...parte,plano:true};
  }
  const ordemPlano=new Intl.Collator('pt-BR',{numeric:true});
  const ordenarPlano=(a,b)=>ordemPlano.compare(a.code,b.code)||Number(!!b.plano)-Number(!!a.plano);
  const chaveRamo=(k,codigo)=>k+'|'+codigo;
  const paisDaConta=code=>{
    const partes=code.split('.'),pais=[];
    while(partes.length>2){partes.pop();pais.push(partes.join('.'));}
    return pais;
  };
  // A numeração organiza as seções da DRE. As contas mantêm o código do plano.
  // Numerar antes de filtrar mantém cada seção no mesmo lugar, mesmo sem saldo.
  function principaisDRE(rows){
    const titulos={deducoes:'Deduções da receita',receitaLiquida:'Receita operacional líquida'};
    let indiceCaixa=0;
    return rows.filter(([k])=>k!=='cmv').map(([k,t,sinal,caixa],i)=>{
      const operador=subtotal(k)?'=':sinal===0?'i':sinal<0?'−':'+';
      const nome=titulos[k]||t;
      return {k,t:nome,caixa,codigo:caixa?'C'+(++indiceCaixa):(i+1)+'.0',descricao:'('+operador+') '+nome.toLocaleUpperCase('pt-BR')};
    });
  }
  const cabecalhoPlano='<span class="av-colunas" title="Os números das seções organizam a DRE. As subcontas usam os códigos do Plano de Contas."><span>Cód.</span> <span>Descrição</span></span>';
  function prepararAnalise(f,p,rows,modo){
    const principais=principaisDRE(rows),anual=modo==='ano';
    const anterior=modo==='horizontal'&&(expansao.mensal||!!inicioIntervalo());
    // A tabela anual sempre cobre janeiro a dezembro, mesmo com um mês selecionado.
    const meses=anual||telaNoAno()?mesesDoAno(f):inicioIntervalo()&&modo!=='detalhada'?f.labels.map(fotoMes):[];
    const pares=meses.map((m,i)=>[m,anterior?(meses[i-1]||fotoMes(M.deslocar(m.label,-1))):
      !anual&&p?fotoMes(m.label.split('/')[0]+'/'+anoDe(p)):null]);
    const grupos=new Set(),ocultas=new Set(),ramos=new Set();
    // Uma só seleção para a matriz e o acumulado. Um estorno pode zerar o
    // total do ano mesmo com movimento mensal. Ausência de dados não é zero.
    const periodos=anual?meses:[...new Set([f,p,...pares.flat()].filter(Boolean))];
    function zerada(k,id){
      let temZero=false;
      for(const m of periodos){
        const valor=id?internaDe(m,k,id)?.valor:m.valores[k];
        if(valor==null)continue;
        if(valor!==0)return false;
        temZero=true;
      }
      if(temZero)ocultas.add(k+'|'+(id||''));
      return temZero;
    }
    function montar(fotos){
      const dados=fotos.filter(Boolean).map(contasInternas);
      const linhas=[];
      let inicioCaixa=true;
      for(const principal of principais){
        const {k}=principal;
        const itens=new Map();
        for(const d of dados)for(const [id,item] of d[k]||[]){
          if(!itens.has(id))itens.set(id,item);
          if(item.plano&&!M.mesmoNome(itens.get(id),item))itens.set(id,{...item,name:'Nomes diferentes no período',misturada:true});
        }
        if(expansao.ocultarZeradas){
          for(const [id,item] of itens)if(!item.plano&&zerada(k,id))itens.delete(id);
          // Pais com débitos e estornos que se anulam continuam dando contexto.
          const manter=new Set([...itens.values()].filter(i=>!i.plano).flatMap(i=>paisDaConta(i.code)));
          for(const [id,item] of itens)if(item.plano&&!manter.has(item.code))itens.delete(id);
          if(!itens.size&&!subtotal(k)&&zerada(k))continue;
        }
        if(itens.size)grupos.add(k);
        linhas.push({...principal,quantidade:itens.size,inicioCaixa:principal.caixa&&inicioCaixa});
        if(principal.caixa)inicioCaixa=false;
        if(!expansao.abertos.has(k))continue;
        const ordenados=[...itens.values()].sort(ordenarPlano);
        const pais=new Set(ordenados.filter(i=>i.plano).map(i=>i.code));
        for(const item of ordenados){
          if(item.plano)ramos.add(chaveRamo(k,item.code));
          const caminho=paisDaConta(item.code).filter(c=>pais.has(c));
          if(!item.plano&&pais.has(item.code))caminho.push(item.code);
          if(caminho.some(c=>expansao.recolhidos.has(chaveRamo(k,c))))continue;
          linhas.push({k,t:item.name,item,nivel:caminho.length});
        }
      }
      return linhas;
    }
    const periodo=anual?[]:montar([f,p]);
    const matriz=meses.length?montar(modo==='horizontal'?pares.flat():meses):[];
    return {periodo,matriz,pares,anterior,ramos,grupos:[...grupos],ocultas:ocultas.size};
  }
  function controlesInternas(d,modo,p){
    const abertos=d.grupos.filter(k=>expansao.abertos.has(k)).length;
    const todos=abertos===d.grupos.length&&![...d.ramos].some(r=>expansao.recolhidos.has(r));
    const botao=d.grupos.length?`<button type="button" class="a-button av-todas" data-a-todas="${d.grupos.join(',')}" aria-expanded="${todos}">
      <svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="2" y="2" width="14" height="14" rx="3"/><path d="M5.5 9h7${todos?'':'M9 5.5v7'}"/></svg>
      ${todos?'Recolher tudo':'Expandir tudo'}</button>`:'';
    const ativo=expansao.ocultarZeradas;
    const filtro=`<button type="button" class="a-button av-zeradas" data-a-zeradas aria-pressed="${ativo}" title="${ativo?'Voltar a mostrar todas as linhas':'Ocultar linhas com valor zero em todos os períodos informados'}">
      <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        ${ativo?'<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>':'<path d="M3 3l18 18M9 5q7-2 13 7l-3 4M6 6l-4 6q6 9 15 6M9 10a3 3 0 0 0 5 5"/>'}
      </svg>${ativo?'Mostrar zeradas':'Ocultar zeradas'}</button>`;
    const status=d.grupos.length?`${abertos} de ${d.grupos.length} grupos abertos`:'Sem contas internas visíveis';
    const contagem=`<span class="av-contagem" aria-live="polite">${status}${ativo?' · '+d.ocultas+(d.ocultas===1?' linha oculta':' linhas ocultas'):''}</span>`;
    const escolha=modo==='horizontal'&&d.pares.length&&!inicioIntervalo()?`<label>Comparar cada mês com
      <select id="avReferenciaMatriz"><option value="ano" ${d.anterior?'':'selected'}>Mesmo mês de ${esc(anoDe(p))}</option>
      <option value="mes" ${d.anterior?'selected':''}>Mês anterior</option></select></label>`:'';
    return `<div class="av-controles">${botao}${filtro}${contagem}${escolha}</div>`;
  }
  function tratarExpansao(b){
    const d=b.dataset,grupo=d.aGrupo;
    let alvo;
    if('aZeradas' in d){
      expansao.ocultarZeradas=!expansao.ocultarZeradas;
      alvo='[data-a-zeradas]';
    }else if(d.aRamo){
      const ramo=d.aRamo;
      if(expansao.recolhidos.has(ramo))expansao.recolhidos.delete(ramo);
      else expansao.recolhidos.add(ramo);
      alvo=(b.closest('.a-anual')?'.a-anual':'.av-periodo')+' [data-a-ramo="'+ramo+'"]';
    }else{
      if(!grupo&&!('aTodas' in d))return false;
      const chaves=grupo?[grupo]:d.aTodas.split(',');
      const abrir=b.getAttribute('aria-expanded')!=='true';
      if(!grupo)expansao.recolhidos.clear();
      for(const k of chaves)abrir?expansao.abertos.add(k):expansao.abertos.delete(k);
      alvo=grupo?(b.closest('.a-anual')?'.a-anual':'.av-periodo')+' [data-a-grupo="'+grupo+'"]':'[data-a-todas]';
    }
    const acima=b.getBoundingClientRect().top;
    const areas=[...document.querySelectorAll('#pageContent .av-scroll')].map(el=>[el.scrollLeft,el.scrollTop]);
    const cmv=document.querySelector('#pageContent .av-cmv')?.open;
    rerender();
    if(cmv)document.querySelector('#pageContent .av-cmv')?.setAttribute('open','');
    document.querySelectorAll('#pageContent .av-scroll').forEach((el,i)=>{
      if(areas[i]){el.scrollLeft=areas[i][0];el.scrollTop=areas[i][1];}
    });
    const proximo=document.querySelector(alvo);
    if(proximo){
      proximo.focus({preventScroll:true});
      document.querySelector('.workspace')?.scrollBy(0,proximo.getBoundingClientRect().top-acima);
    }
    return true;
  }
  function nomeInterna({k,t,item,quantidade,codigo,descricao,inicioCaixa},f){
    if(!item){
      const aberta=expansao.abertos.has(k);
      const toggle=quantidade?`<button type="button" class="av-grupo" data-a-grupo="${k}" aria-expanded="${aberta}" aria-label="${aberta?'Recolher':'Expandir'} ${esc(t)}">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button>`:'';
      return (inicioCaixa?'<small class="av-divisor">Após o resultado · Caixa</small>':'')+`<div class="av-titulo"><span class="av-secao" title="Seção da DRE">${codigo}</span> ${botaoRubrica(k,descricao)}${toggle}</div>`;
    }
    if(item.plano){
      const ramo=chaveRamo(k,item.code),aberto=!expansao.recolhidos.has(ramo);
      const nome=`<span class="av-nome"><span class="av-codigo">${esc(item.code)}</span><span>${esc(t)}</span></span>`;
      const rotulo=internaDe(f,k,item.id)?`<button type="button" ${atributosInterna(k,item)} title="Ver distribuição da conta">${nome}</button>`:nome;
      return `<div class="av-ramo">${rotulo}<button type="button" class="av-seta" data-a-ramo="${esc(ramo)}" aria-label="${aberto?'Recolher':'Expandir'} ${esc(item.code+' '+t)}" aria-expanded="${aberto}"><span aria-hidden="true">›</span></button></div>`;
    }
    const nome=`<span class="av-nome">${item.code?`<span class="av-codigo">${esc(item.code)}</span>`:''}<span>${esc(t)}${item.residuo?'<small>Parcela própria</small>':''}</span></span>`;
    if(item.id==='cmv')return botaoRubrica('cmv',t);
    if(!item.code||!internaDe(f,k,item.id))return nome;
    return `<button type="button" ${atributosInterna(k,item)} title="Ver conta completa">${nome}</button>`;
  }
  function atributosInterna(k,item,l=''){
    return `data-a-interna="${esc(item.code)}" data-a-chave="${k}" data-a-id="${esc(item.id)}" data-a-mes="${esc(l)}"`;
  }
  function classeLinha({k,item,nivel,inicioCaixa}){
    if(item)return `class="${item.plano?'av-plano':'av-interna'}" data-grupo="${k}" data-codigo="${esc(item.code)}" style="--nivel:${nivel}"`;
    return `class="av-principal ${subtotal(k)?'av-subtotal':'av-pai'}${inicioCaixa?' av-inicio-caixa':''}" data-rubrica="${k}"`;
  }
  function leituraDRE(f,p,k,item){
    let a,incompleto=false,refIncompleta=false;
    if(item){
      const v=internaDe(f,k,item.id),referencia=internaDe(p,k,item.id);
      const r=item.plano&&v&&!M.mesmoNome(v,referencia)?null:referencia;
      incompleto=!!v?.incompleto;
      refIncompleta=!!r?.incompleto;
      const parcela=(foto,i)=>({...foto,parcial:foto.parcial||!!i?.incompleto,valores:{vendas:foto.valores.vendas,parcela:i?.valor??null}});
      a=M.analisar(parcela(f,v),p?parcela(p,r):null,'parcela');
    }else a=M.analisar(f,p,k);
    return {...a,incompleto,refIncompleta,classe:exibido(a.horizontal)>0?'av-sobe':exibido(a.horizontal)<0?'av-desce':''};
  }
  function colunasAno(f,p){
    const ate=PT_MON.indexOf(f.label.split('/')[0])+1;
    const ls=inicioIntervalo()?f.labels:PT_MON.slice(0,ate).map(x=>x+'/'+anoDe(f));
    const acum=foto(f.label,ls);
    return [acum,...(p?[p]:[])];
  }
  function matrizDRE(f,p,modo,d){
    const anual=modo==='ano',av=modo==='vertical',ah=modo==='horizontal';
    const {pares,matriz}=d;
    const totais=anual?colunasAno(f,p):[];
    const legenda=f.previa&&!ah?'Percentuais sobre a referência de cada mês. As linhas após o saldo ficam fora do cálculo.':anual?'Valores em reais e participação na receita bruta do mês.':av?'Cada mês usa a própria receita bruta como 100%.':
      d.anterior?'Variação em relação ao mês anterior. Janeiro usa dezembro do ano anterior.':'Variação em relação ao mesmo mês de '+anoDe(p)+'.';
    const saltos=`<div class="av-saltos" hidden>${btn('← Jan','data-a-salto="inicio" aria-label="Ir para janeiro"')}${btn('Dez →','data-a-salto="fim" aria-label="Ir para dezembro"')}</div>`;
    const tituloMatriz=anual?(f.previa?'Prévia ao longo do ano':'Resultado ao longo do ano'):av?'Participação mês a mês':'Variação mês a mês';
    function celula({k,t,item},m,r,total=false){
      const a=leituraDRE(m,r,k,item);
      const pesoMes=ah?mudanca(a.horizontal):pct(a.vertical);
      if(total)return `<td class="g-acumulado">${esc(br(a.valor))}${a.incompleto&&a.valor!=null?' †':''}<small class="av-fracao">${esc(pesoMes)}</small></td>`;
      const parcial=ah&&(m.parcial||r.parcial);
      const detalhe=ah?`${m.label} · ${br(a.valor)} / ${r.label} · ${br(a.referencia)} · Diferença ${a.delta==null?'—':assinado(a.delta)}`:m.label+' · '+br(a.valor);
      const nome=item?.plano?internaDe(m,k,item.id)?.name||t:t;
      const dica=nome+' · '+detalhe+' · '+pesoMes;
      const valor=anual?`<span>${esc(br(a.valor))}</span>${a.valor==null?'':`<small class="av-fracao">${esc(pesoMes)}</small>`}`:
        `<span class="av-par"><span>${esc(br(a.valor))}</span><span class="${ah?a.classe:'av-fracao'}">${parcial?'Parcial':esc(pesoMes)}</span>${ah&&a.delta!=null?'<small class="g-delta">'+esc(assinado(a.delta))+'</small>':''}</span>`;
      const attr=item?.code?atributosInterna(k,item,m.label):`data-a-mes-rubrica="${esc(m.label)}|${item?.id||k}"`;
      if(item&&(a.valor==null||(!item.code&&item.id!=='cmv')))return `<td title="${esc(dica)}">${valor}</td>`;
      return `<td><button type="button" ${attr} aria-label="${esc(dica)}" title="${esc(dica)}">${valor}</button></td>`;
    }
    return painel(tituloMatriz,`<div class="a-table-scroll av-scroll" tabindex="0" role="region" aria-label="${tituloMatriz}"><table class="a-table a-anual av-tabela av-matriz${anual?' av-ano':''}">
      <caption>${esc(anoDe(f))} · ${esc(legenda)}</caption><thead><tr><th scope="col">${cabecalhoPlano}</th>
      ${pares.map(([m,r])=>{
        const mes=esc(m.label.split('/')[0])+(m.parcial||ah&&r.parcial?' *':'');
        return `<th scope="col" ${m.label===f.label&&!telaNoAno()?'class="g-selected"':''}>${anual?mes:`<span class="av-par"><span>${mes}</span><span>${av?'%':'Var. % vs '+esc(d.anterior?r.label.split('/')[0]:anoDe(r))}</span></span>`}</th>`;
      }).join('')}${totais.map((m,i)=>'<th scope="col" class="g-acumulado">'+(i?'Referência':'Acumulado')+'<br>'+esc(titulo(m))+(m.parcial?' *':'')+'</th>').join('')}</tr></thead>
      <tbody>${matriz.map(l=>`<tr ${classeLinha(l)}><th scope="row">${nomeInterna(l,f)}</th>${pares.map(([m,r])=>celula(l,m,ah?r:null)).join('')}${totais.map(m=>celula(l,m,null,true)).join('')}</tr>`).join('')}</tbody>
      </table></div><p class="a-muted">* Mês parcial. ${anual?'† Subtotal dos meses com registro. ':''}${ah?'Variações exigem dois meses completos e compatíveis. ':''}Selecione um valor para ver a origem naquele mês.</p>`,saltos,modo);
  }

  function quadroDRE(f,p,rows,modo){
    const vertical=modo==='vertical';
    const info=f.previa?(vertical?'Cada valor usa a referência do próprio período como base de 100%.':'A variação compara valores da mesma origem. Períodos parciais aparecem sem diferença.') :vertical?'Cada valor é dividido pela receita bruta do próprio período.'+(p?' A diferença é dada em pontos percentuais.':''):
      'Quanto cada valor mudou em relação à referência. Sob cada valor, veja o peso na receita bruta. A variação percentual exige referência positiva.';
    const nomePeso=f.previa?'% da referência':'% da receita';
    const colunas=vertical?[titulo(f),nomePeso,...(p?[titulo(p),nomePeso,'Diferença (p.p.)']:[])]:[titulo(p),titulo(f),'Variação R$','Variação %'];
    const corpo=rows.map(l=>{
      const a=leituraDRE(f,p,l.k,l.item);
      const atual=esc(br(a.valor))+(a.incompleto&&a.valor!=null?' †':'');
      const previo=esc(br(a.referencia))+(a.refIncompleta&&a.referencia!=null?' †':'');
      const medida=`<span class="av-medida"><i aria-hidden="true" style="--av:${Math.min(100,Math.abs(a.vertical||0))}%"></i><b>${esc(pct(a.vertical))}</b></span>`;
      const dados=vertical?[atual,medida,...(p?[previo,esc(pct(a.verticalAnterior)),esc(pp(a.pontos))]:[])]:
        [previo+peso(p,a.referencia),atual+peso(f,a.valor),esc(a.delta==null?'—':assinado(a.delta)),`<b class="${a.classe}">${esc(mudanca(a.horizontal))}</b>`];
      const linha=dados.map((v,i)=>`<td data-coluna="${esc(colunas[i])}">${v}</td>`).join('');
      return `<tr ${classeLinha(l)}><th scope="row">${nomeInterna(l,f)}</th>${linha}</tr>`;
    }).join('');
    const aviso=p&&(f.parcial||p.parcial)?'Período parcial. A diferença só aparece com dois períodos completos.':
      p&&!p.cobertura?'Sem dados na referência. Escolha outro período em Comparar.':'';
    return painel(vertical?(f.previa?'Peso na referência':'Peso na receita bruta'):'Variação entre períodos',`<p class="a-muted av-info">${esc(info)}</p>
      ${aviso?`<p class="a-badge a-parcial">${esc(aviso)}</p>`:''}
      <div class="a-table-scroll av-scroll" tabindex="0" role="region" aria-label="${modos[modo]}"><table class="a-table av-tabela av-periodo ${vertical?'av-vertical':'av-horizontal'}">
      <thead><tr><th scope="col">${cabecalhoPlano}</th>${colunas.map(c=>`<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${corpo}</tbody></table></div>
      ${corpo.includes(' †')?'<p class="a-muted">† Subtotal dos meses com registro na conta. A variação fica em aberto quando a cobertura é incompleta.</p>':''}`,'',modo);
  }
  function detalhadaGerencial(f,p,rows){
    return painel(f.previa?'Composição da prévia':'Composição do resultado',`<div class="a-table-scroll av-scroll" tabindex="0" role="region" aria-label="Detalhamento da DRE"><table class="a-table av-tabela av-periodo g-analitica">
    <thead><tr><th scope="col">${cabecalhoPlano}</th><th scope="col">Conta original</th><th scope="col">${esc(titulo(f))}</th><th scope="col">${f.previa?'% referência':'% receita'}</th>${p?'<th scope="col">'+esc(titulo(p))+'</th><th scope="col">Diferença</th>':''}</tr></thead>
    <tbody>${rows.map(l=>{
      const a=leituraDRE(f,p,l.k,l.item);
      return `<tr ${classeLinha(l)}><th scope="row">${nomeInterna(l,f)}</th><td>${esc(l.item?.origem||l.item?.code||'—')}</td>
      <td>${esc(br(a.valor))}${a.incompleto&&a.valor!=null?' †':''}</td><td class="av-fracao">${esc(pct(a.vertical))}</td>
      ${p?'<td>'+esc(br(a.referencia))+'</td><td>'+esc(br(a.delta))+'</td>':''}</tr>`;
    }).join('')}</tbody></table></div><p class="a-muted">${f.previa?'As linhas após o saldo servem para conferência.':'As parcelas próprias já integram os totais.'} † Indica subtotal com cobertura parcial.</p>`);
  }
  function graficosGerenciais(f,p){
    const meses=(inicioIntervalo()?f.labels.map(fotoMes):mesesDoAno(f)).filter(m=>m.cobertura&&monthSortKey(m.label)<=monthSortKey(f.label));
    const serie=f.previa?[['vendas',CompetenciaERP.baseNome(f.previa)],['saldoParcial','Saldo parcial']]:[['vendas','Receita bruta'],['resultado','Resultado']];
    const nums=meses.flatMap(m=>serie.map(([k])=>m.valores[k])).filter(Number.isFinite);
    if(!nums.length)return vazio('Sem série para o período','Confira a base selecionada e a cobertura.');
    const min=Math.min(0,...nums),max=Math.max(1,...nums),x=l=>42+PT_MON.indexOf(l.split('/')[0])*51,y=v=>24+164*(max-v)/(max-min);
    const linhas=serie.map(([k,t],i)=>{
      let last=-2;
      const d=meses.filter(m=>m.valores[k]!=null).map(m=>{
        const j=PT_MON.indexOf(m.label.split('/')[0]),s=(last===j-1?'L':'M')+x(m.label)+' '+y(m.valores[k]);last=j;return s;
      }).join(' ');
      return `<g class="g-line${i}"><path stroke="currentColor" stroke-width="3" fill="none" d="${d}"/>${meses.filter(m=>m.valores[k]!=null).map(m=>`<circle cx="${x(m.label)}" cy="${y(m.valores[k])}" fill="currentColor" r="4"><title>${esc(t+' · '+m.label+' · '+br(m.valores[k]))}</title></circle>`).join('')}</g>`;
    }).join('');
    const serieHtml=`<div class="g-chart"><span class="g-line0">● ${esc(serie[0][1])}</span> <span class="g-line1">● ${esc(serie[1][1])}</span>
      <svg viewBox="0 0 650 225" role="img" aria-label="Receita e resultado mensais em reais. Valores na tabela abaixo."><path stroke="currentColor" opacity=".3" d="M36 ${y(0)}H617"/><text y="${y(0)+3}" x="15" fill="currentColor">0</text>
      ${linhas}${PT_MON.map((m,i)=>`<text x="${42+51*i}" y="215" fill="currentColor" text-anchor="middle">${m}</text>`).join('')}</svg>
      <details><summary>Ver tabela e abrir mês</summary><div class="a-table-scroll"><table class="a-table"><thead><tr><th>Mês</th><th>${esc(serie[0][1])}</th><th>${esc(serie[1][1])}</th></tr></thead>
      <tbody>${meses.map(m=>`<tr><th>${esc(m.label)}${m.parcial?' *':''}</th>${serie.map(([k])=>`<td>${btn(br(m.valores[k]),'data-a-mes-rubrica="'+esc(m.label)+'|'+k+'"')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details><small>* Período parcial · valores em reais.</small></div>`;
    if(f.previa)return '<div class="a-dupla">'+painel('Evolução em '+anoDe(f),serieHtml)+painel('Gastos identificados',CompetenciaERP.detalhar(f,'gastos'))+'</div>';
    const impactos=window.GDre?.impactos(f,p,'margemContribuicao').slice(0,6)||[];
    const comp=impactos.length>0,items=comp?impactos:M.composicao(f,'variaveis').slice(0,6);
    const maior=Math.max(1,...items.map(i=>Math.abs(i.delta??i.valor)));
    const barras=items.map(i=>`<div class="g-impact"><span>${i.code?btn(i.name,'data-a-conta="'+esc(i.code)+'"'):esc(i.name)}</span><b>${esc(br(i.delta??i.valor))} ${i.pp!=null?esc(pp(i.pp)):''}</b><i style="width:${Math.abs(i.delta??i.valor)/maior*100}%"></i></div>`).join('');
    return `<div class="a-dupla">${painel('Evolução em '+anoDe(f),serieHtml)}${painel(comp?'Impacto na margem':'Maiores custos variáveis',(comp?'': '<p class="a-muted">Selecione uma referência completa e comparável para ver a variação.</p>')+(barras||'<p>Sem composição para esta base.</p>'))}</div>`;
  }
  function resultado(){
    const f=foto(),p=referenciaDRE(f),modo=ui.modoDRE,rows=linhas(f);
    const seletor=`<div class="a-toolbar av-modos"><div class="a-segment" role="group" aria-label="Visualização">${Object.entries(modos).map(([id,nome])=>`<button type="button" class="a-button" data-a-dre-modo="${id}" aria-pressed="${modo===id}">${vigIcone(id)}${nome}</button>`).join('')}</div>${compararEscolha(f,modo==='horizontal')}</div>`;
    let corpo;
    if(modo==='graficos'){
      corpo=graficosGerenciais(f,p);
    }else if(modo==='detalhada'){
      const d=prepararAnalise(f,p,rows,modo);
      corpo=controlesInternas(d,modo,p)+detalhadaGerencial(f,p,d.periodo);
    }else if(modo==='ano'||modo==='vertical'||modo==='horizontal'){
      const d=prepararAnalise(f,p,rows,modo);
      corpo=controlesInternas(d,modo,p);
      if(f.base==='caixa'&&d.grupos.some(k=>expansao.abertos.has(k)))corpo+='<p class="av-legenda">Os grupos em azul mostram a parcela da conta nesta seção. Clique no valor para ver a conta completa.</p>';
      if(d.pares.length)corpo+=matrizDRE(f,p,modo,d);
      if(modo!=='ano')corpo+=quadroDRE(f,p,d.periodo,modo);
    }else{
      const secoes=principaisDRE(rows);
      const max=Math.max(1,...rows.map(([k])=>Math.abs(f.valores[k]||0)));
      corpo=painel(f.previa?'Da referência ao saldo parcial':'Do faturamento ao resultado',`<p class="a-muted">${esc(titulo(f))}${p?' comparado a '+esc(titulo(p))+(f.parcial||p.parcial?' · período parcial, sem variação':''):''} · % da ${f.previa?'referência':'receita bruta'}</p>
        <div class="a-cascata">${rows.map(([k,t,s])=>{
          const v=f.valores[k],d=p?M.comparar(f,p,k):null,secao=secoes.find(l=>l.k===k);
          return (secao?.codigo==='C1'?'<h3 class="av-divisor">Após o resultado · Movimentações de caixa</h3>':'')+`<button data-a-rubrica="${k}" class="a-cascata-linha ${subtotal(k)?'a-subtotal':k==='cmv'?'av-parcela':''}">
            <span>${secao?`<b class="av-secao">${secao.codigo}</b> ${esc(secao.descricao)}`:'↳ '+esc(t)}</span><span class="a-bar"><i class="${s<0||v<0?'a-bar-custo':''}" style="--largura:${Math.abs(v||0)/max*100}%"></i></span>
            <strong class="${k==='resultado'?tom(v):''}">${esc(br(v))}${peso(f,v)}</strong><small>${p?esc(br(p.valores[k]))+peso(p,p.valores[k]):''}
            <em>${d?.delta!=null?'Δ '+esc(br(d.delta))+(d.pct!=null?' · '+esc(pct(d.pct)):''):p&&!d.disponivel?'Sem comparação':''}</em></small><span aria-hidden="true">↗</span></button>`;
        }).join('')}</div>`);
    }
    return `<div class="a-app">${base(f)}${contexto(f)}${blocoCMV(f)}${mostrarPonte(f)}${seletor}${corpo}${painel('Explorar a origem',`<div class="a-atalhos">${go('detalhe','Contas e lançamentos →')} ${go('cfo','Análise CFO →')} ${go('indicadores','Indicadores →')}${go('retrabalho','Custos de retrabalho →')}${btn('Apuração e revisões por competência','data-a-legado="dre"')}</div>`)}${notas(f)}</div>`;
  }

  const recolhidosBusca=new Set();
  const filtrandoPlano=()=>!!codigoEscolhido().trim()||ui.tipo!=='todos'||ui.favoritas;
  const tiposPlano={vendas:'Receita',deducoes:'Dedução',variaveis:'Custo variável',fixas:'Despesa fixa',receitasFinanceiras:'Financeiro',despesasFinanceiras:'Financeiro'};
  const tipoPlano=k=>tiposPlano[k]||'Outros movimentos';
  function destinosConta(f,code){
    const distribuicao=planoDRE(f).porConta.get(code)||[];
    return planoDRE(f).secoes.flatMap(l=>{
      const parte=distribuicao.find(p=>p.k===l.k);
      return parte?[{...l,...parte}]:[];
    });
  }
  const codigoEscolhido=()=>String(state.consulta||state.contaSelecionada||'');
  const nomeMudou=(f,code)=>planoDRE(f).variadas.has(code);
  // Mesma busca e mesma árvore no Plano e nos arquivos, inclusive para os ancestrais.
  function listarPlano(f){
    if(f.base!=='caixa')return [];
    const catalogo=PlanoContas.catalogo(state.records,anoDe(f),f.label),favor=favoritos(),busca=codigoEscolhido().trim();
    const valores=new Map(f.cells.map(c=>[c.code,c.value]));
    const exata=/^\d+(\.\d+)*$/.test(busca)&&catalogo.some(c=>c.code===busca);
    const contas=catalogo.map(c=>{
      const destinos=destinosConta(f,c.code),tipos=[...new Set(destinos.map(d=>tipoPlano(d.k)))];
      const misturada=nomeMudou(f,c.code);
      if(misturada)valores.set(c.code,null);
      if(!tipos.length)tipos.push(M.categoria(c.code,f.reg));
      return {...c,destinos,tipos,misturada,favorita:favor.has(c.code)};
    });
    const selecao=PlanoContas.filtrar(contas,exata?{conta:busca}:{query:busca}).filter(c=>
      (ui.tipo==='todos'||c.tipos.includes(ui.tipo))&&(!ui.favoritas||c.favorita));
    const lista=[],buscar=filtrandoPlano();
    function visitar(n,depth=0,pai=null){
      const valor=valores.get(n.code)??null;
      lista.push({...n,depth,pai,valor,pctPai:pct(M.participacao(valor,valores.get(pai))),open:buscar?!recolhidosBusca.has(n.code):ui.abertos.has(n.code)});
      n.children.forEach(c=>visitar(c,depth+1,n.code));
    }
    PlanoContas.arvore(contas,selecao).forEach(n=>visitar(n));
    return lista;
  }
  function contas(){
    const f=foto(),lista=listarPlano(f),fechadas=new Set();
    function row(n){
      if(fechadas.has(n.pai)){fechadas.add(n.code);return '';}
      const {valor:v,open}=n,has=n.children.length>0;
      if(!open)fechadas.add(n.code);
      const secao=!n.misturada&&n.destinos.length===1?n.destinos[0]:null;
      const destino=n.misturada?`<button data-a-conta="${esc(n.code)}">Ver histórico ↗</button>`:secao?`<button data-a-destino="${esc(secao.k)}" data-codigo="${esc(n.code)}">${esc(secao.codigo+' · '+secao.t)} ↗</button>`:
        n.destinos.length?`<button data-a-conta="${esc(n.code)}">${n.destinos.length} seções ↗</button>`:'—';
      return `<tr data-codigo="${esc(n.code)}"><td><div class="a-conta-nome" style="--nivel:${n.depth}">${has?`<button class="a-expand" data-a-expand="${esc(n.code)}" aria-expanded="${open}" aria-label="${open?'Recolher':'Expandir'} ${esc(n.name)}">${open?'⌄':'›'}</button>`:'<span class="a-expand"></span>'}<button data-a-conta="${esc(n.code)}"><small>${esc(n.code)}${planoMubisys(n)}</small><b>${esc(n.name)}</b></button></div></td>
        <td class="av-destino">${destino}<small>${esc(n.tipos.join(' · '))}</small></td>
        <td class="a-num">${esc(br(v))}</td><td class="a-num">${esc(n.pctPai)}</td><td class="a-num">${esc(percentual(f,v))}</td>
        <td>${n.misturada?'Nomes diferentes':v==null?'Sem carga':v===0?'Sem movimento':'Com movimento'}</td>
        <td><button data-a-favorito="${esc(n.code)}" aria-pressed="${n.favorita}" aria-label="Monitorar ${esc(n.name)}">${n.favorita?'★':'☆'}</button></td>
        <td><button data-a-conta="${esc(n.code)}" aria-label="Detalhar ${esc(n.name)}">Detalhar ↗</button></td></tr>`;
    }
    const body=f.base==='competencia'?vazio('A competência ainda não tem razão por conta','A apuração disponível é por rubrica. Para preservar os números, as contas de caixa não são exibidas como competência.',btn('Consultar contas de Caixa','data-a-base="caixa"')):lista.length?`<div class="a-table-scroll"><table class="a-table a-contas"><caption>Plano de Contas · ${esc(titulo(f))}</caption><thead><tr><th>Conta e hierarquia</th><th>Seção da DRE / Caixa</th><th>Valor no período</th><th>% grupo pai</th><th>% receita bruta</th><th>Movimento</th><th>Monitorar</th><th>Detalhe</th></tr></thead><tbody>${lista.map(row).join('')}</tbody></table></div>`:vazio('Nenhuma conta encontrada','Tente outro nome, código ou filtro.');
    return `<div class="a-app">${base(f)}${contexto(f)}<div class="a-filtros"><label class="a-busca">Buscar conta<input id="aBuscaConta" type="search" placeholder="Nome ou código da conta" value="${esc(codigoEscolhido())}"></label><label>Tipo<select id="aTipoConta">${['todos','Receita','Dedução','Custo variável','Despesa fixa','Financeiro','Outros movimentos'].map(t=>`<option ${ui.tipo===t?'selected':''}>${esc(t)}</option>`).join('')}</select></label>${btn('★ Monitoradas',`data-a-so-favoritas aria-pressed="${ui.favoritas}"`)}${btn('Expandir tudo','data-a-expandir-todas')}${btn('Recolher','data-a-recolher')}</div>${painel('Plano de Contas',body)}${notas(f)}</div>`;
  }
  function tabelaMovimentos(rows,f){return rows.length?`<div class="a-table-scroll"><table class="a-table"><thead><tr><th>Data / título</th><th>Empresa / contraparte</th><th>Conta</th><th>Valor</th><th>O.S.</th></tr></thead><tbody>${rows.slice(0,200).map(e=>`<tr><td>${esc(dt(e.data))}<small>${esc(e.tituloId||'Título sem ID')} · ${esc(e.pagamentoId||'Pagamento sem ID')}</small></td><td>${esc(e.empresa||'Não informada')}<small>${esc(e.cliente||e.fornecedor||'Contraparte não informada')}</small></td><td>${esc(e.contaGerencial||'Sem vínculo gerencial')}</td><td class="a-num">${esc(br(e.valor))}${peso(f,e.valor)}</td><td>${(e.ordensServico||[]).map(os=>`<button data-a-os="${esc(os)}">${esc(os)} ↗</button>`).join(' ')||'Sem vínculo'}</td></tr>`).join('')}</tbody></table></div>${rows.length>200?'<p>Primeiros 200 movimentos. Use o CSV para consultar a lista completa.</p>':''}`:'<p class="a-muted">A carga deste período não contém movimentos vinculados a esta seleção.</p>';}
  function historicoHTML(code,f){const h=M.historico(state.records,code,f.label,12),max=Math.max(1,...h.map(x=>Math.abs(x.valor||0)));return `<div class="a-historico" role="img" aria-label="Histórico de doze meses, detalhado na tabela abaixo">${h.map(x=>`<div title="${esc(x.label+': '+br(x.valor))}"><i class="${x.parcial?'a-hist-parcial':''}" style="--altura:${Math.abs(x.valor||0)/max*100}%"></i><small>${esc(x.label.split('/')[0])}</small></div>`).join('')}</div><div class="a-table-scroll"><table class="a-table"><thead><tr><th>Mês</th><th>Nome registrado</th><th>Valor</th><th>Situação</th></tr></thead><tbody>${h.map(x=>`<tr><td>${esc(x.label)}</td><td>${esc(x.nome||'Sem registro')}</td><td>${esc(br(x.valor))}${peso(fotoMes(x.label),x.valor)}</td><td>${x.parcial?'Parcial':x.valor==null?'Sem carga':'Disponível'}</td></tr>`).join('')}</tbody></table></div>`;}
  function composicaoDaRubrica(f,id){
    const secoes=principaisDRE(linhas(f)),destinos=M.origens(id),html=[];
    for(const secao of secoes){
      const k=secao.k,sinal=destinos.get(k);
      if(!sinal)continue;
      const contas=[...(contasInternas(f)[k]?.values()||[])].sort(ordenarPlano);
      if(!contas.length)continue;
      if(destinos.size>1)html.push(`<h4>${esc(secao.codigo+' '+secao.descricao)}</h4>`);
      for(const r of contas){
        const valor=r.valor==null?null:sinal*r.valor;
        const nota=r.plano?' · subtotal na seção':r.residuo?' · parcela própria':'';
        html.push(`<button class="${r.plano?'av-soma-conta':''}" ${r.misturada?'':atributosInterna(k,r)} data-a-conta="${esc(r.code)}">
          <span><small>${esc(r.code+nota)}</small>${esc(r.name)}${r.incompleto?' †':''}</span>
          <b class="${tom(valor)}">${esc(br(valor))} ↗${peso(f,valor)}</b></button>`);
      }
    }
    if(!html.length)return '<p>Não há composição disponível.</p>';
    return '<p>Os subtotais em azul já incluem as contas abaixo. Valores negativos reduzem o total.</p><div class="a-composicao">'+html.join('')+'</div>'+(html.some(x=>x.includes(' †'))?'<p>† Há meses sem registro nesta conta.</p>':'');
  }
  function distribuicaoConta(f,id){
    const destinos=destinosConta(f,id);
    if(!destinos.length||nomeMudou(f,id))return '';
    const atual=ui.interna?.code===id?ui.interna:null;
    const nota=atual?.conferir||atual?.nota;
    return `<section class="av-distribuicao"><h3>Onde entra esta conta</h3>
      ${destinos.map(d=>`<button type="button" data-a-destino="${d.k}" data-codigo="${esc(id)}" class="${atual?.grupo===d.k?'av-selecionada':''}">
        <span>${esc(d.codigo+' · '+d.t)}${d.caixa?'<small>Após o resultado</small>':''}</span><b>${esc(br(d.valor))}${d.incompleto?' †':''} ↗</b></button>`).join('')}
      ${destinos.some(d=>d.incompleto)?'<p>† Subtotal dos meses com registro nesta seção.</p>':''}
      ${nota?`<p>${atual.conferir?'Conferir · ':''}${esc(nota)}</p>`:''}</section>`;
  }
  function abrir(tipo,id,add=true){
    if(add){ui.pilha.push({tipo,id});if(!ui.foco)ui.foco=document.activeElement;}const f=ui.detalheFoto||foto();let title='',html='';
    if(tipo==='rubrica'&&id==='cmv'){
      title='CMV · Custo das mercadorias vendidas';
      html=blocoCMV(f).replace('<details ','<details open ');
    }else if(tipo==='rubrica'){
      const secao=principaisDRE(linhas(f)).find(l=>l.k===id),total=f.valores[id];
      title=secao?secao.codigo+' · '+secao.t:id;
      html=`<div class="a-detail-total"><span>${esc(titulo(f))} · ${f.base==='caixa'?'Caixa':'Competência'}</span><strong>${esc(br(total))}</strong>${peso(f,total)}</div>${f.previa?CompetenciaERP.detalhar(f,id):f.base==='caixa'?composicaoDaRubrica(f,id):'<p>A origem desta apuração é por rubrica. Não há rateio por conta na base de competência.</p>'}`;
    }else if(tipo==='conta'&&f.previa){
      const i=ui.interna;
      title=id+' · '+(i?.name||'Conta');
      html='<p>'+esc(titulo(f))+' · Prévia por competência</p><h3>'+esc(br(i?.valor))+'</h3>'+
        '<p>'+esc((i?.n||0)+(i?.n===1?' título':' títulos')+' · Código de origem '+(i?.origem||'não informado'))+'</p><p>O valor se restringe à parcela desta linha. Consulte o lançamento original no Mubisys para revisar a competência.</p>';
    }else if(tipo==='conta'){
      const misturada=nomeMudou(f,id),celula=f.cells.find(c=>c.code===id)||PlanoContas.catalogo(state.records,anoDe(f),f.label).find(c=>c.code===id);
      const c=misturada?{...celula,name:'Nomes diferentes no período',value:null}:celula;
      const p=paisDaConta(id).concat(id.split('.')[0]).map(code=>f.cells.find(x=>x.code===code&&code!==id)).find(Boolean),mov=M.movimentos(f,id),re=M.retrabalhos(fontesRetrabalho(),f.labels).itens.filter(r=>r.contas.some(x=>x===id||x.startsWith(id+'.')));
      title=(c?.code||id)+' · '+(c?.name||'Conta');html=`<div class="a-detail-total"><span>${esc(p?'Grupo pai: '+p.name:'Conta raiz')} · ${esc(titulo(f))}</span><strong>${esc(br(c?.value))}</strong>${peso(f,c?.value)}</div>${misturada?'<p>Este código teve nomes diferentes. Confira o histórico mensal antes de comparar.</p>':''}${distribuicaoConta(f,id)}<div class="a-atalhos">${btn('Lançamentos ('+mov.length+')','data-a-detail-tab="movimentos"')}${btn('Histórico de 12 meses','data-a-detail-tab="historico"')}${btn('Retrabalhos ('+re.length+')','data-a-detail-tab="retrabalhos"')}${btn('↓ Movimentos CSV',`data-a-export-conta="${esc(id)}"`)}</div><section id="aTabMovimentos"><h3>Lançamentos vinculados</h3>${tabelaMovimentos(mov,f)}</section><section id="aTabHistorico" hidden><h3>Histórico da conta</h3>${historicoHTML(id,f)}</section><section id="aTabRetrabalhos" hidden><h3>Retrabalhos associados</h3>${re.length?re.map((r)=>btn('O.S. '+r.osNumero+' · '+r.cliente,`data-a-retrabalho="${esc(r.key)}"`)).join(''):'<p>Nenhum vínculo explícito disponível na carga.</p>'}</section>`;
      const mesAnterior=state.view==='dre'&&ui.modoDRE==='horizontal'&&expansao.mensal&&telaNoAno()&&ui.mesDaMatriz;
      const ref=mesAnterior?fotoMes(M.deslocar(f.label,-1)):state.view==='dre'?referenciaDRE(f):referencia(f);
      if(ref){
        const selecionar=ui.interna?.code===id?ui.interna:null;
        const anterior=selecionar?internaDe(ref,selecionar.grupo,selecionar.id):null;
        const semPar=selecionar&&(!anterior||!M.mesmoNome(selecionar,anterior)||anterior.incompleto||selecionar.incompleto);
        const comp=semPar||misturada||nomeMudou(ref,id)?{disponivel:false}:selecionar?
          M.comparar({...f,valores:{parcela:selecionar.valor}},{...ref,valores:{parcela:anterior.valor}},'parcela'):M.compararConta(f,ref,id);
        if(selecionar&&comp.disponivel)comp.anterior=anterior.valor;
        const resumo=comp.disponivel?(selecionar?'Parcela na seção · ':'')+esc(titulo(ref))+' · '+esc(br(comp.anterior))+' · '+esc(percentual(ref,comp.anterior))+(comp.delta!=null?' · diferença de '+esc(br(comp.delta))+(comp.pct==null?'':' · '+esc(pct(comp.pct))):' · período parcial'):'Sem base comparável';
        html=html.replace('<div class="a-atalhos">',`<p class="a-muted">${resumo}</p><div class="a-atalhos">`);
      }
      html+=`<h3>Atalhos da conta</h3><div class="a-atalhos">${btn('Abrir no Plano de Contas',`data-a-plano="${esc(id)}"`)}${re.slice(0,6).map(r=>btn('Retrabalho · O.S. '+r.osNumero,`data-a-retrabalho="${esc(r.key)}"`)).join('')}</div>`;
    }else if(tipo==='os'){
      title='O.S. '+id;const mov=f.itens.flatMap(i=>i.reg?.eventos||[]).filter(e=>(e.ordensServico||[]).map(String).includes(String(id))),re=M.retrabalhos(fontesRetrabalho(),f.labels).itens.filter(r=>r.osNumero===String(id)||String(r.osId)===String(id));
      html=`<p>Vínculos presentes no cache de ${esc(titulo(f))}. A O.S. completa permanece no PCP/Mubisys.</p>${tabelaMovimentos(mov,f)}<h3>Retrabalhos identificados</h3>${re.map(r=>btn(r.id+' · '+br(r.custoRegistrado)+' · '+percentual(f,r.custoRegistrado),`data-a-retrabalho="${esc(r.key)}"`)).join('')||'<p>Sem vínculo de retrabalho disponível.</p>'}`;
    }else if(tipo==='retrabalho'){
      const r=M.retrabalhos(fontesRetrabalho(),f.labels).itens.find(r=>r.key===id);if(!r)return;title='Retrabalho · O.S. '+r.osNumero;
      const movimentos=f.itens.flatMap(i=>i.reg?.eventos||[]).filter(e=>e.empresa===r.empresa&&r.movimentosIds.includes(String(e.pagamentoId)));
      html=`<div class="a-detail-total"><span>${esc(r.cliente)} · ${esc(dt(r.data))}</span><strong>${esc(br(r.custoRegistrado))}</strong>${peso(f,r.custoRegistrado)}<small>Custo registrado${r.custoEstimado!=null?' · estimativa separada '+esc(br(r.custoEstimado))+' · '+esc(percentual(f,r.custoEstimado)):''}</small></div><dl class="a-dl"><dt>Motivo</dt><dd>${esc(r.motivo)}</dd><dt>Status</dt><dd>${esc(r.status)}</dd><dt>Serviço</dt><dd>${esc(r.servico)}</dd><dt>Empresa</dt><dd>${esc(r.empresa)}</dd><dt>Tratamento no resultado</dt><dd>${r.incluidoDRE?'Marcado na carga como já incluído na DRE':'Impacto contábil ainda não vinculado'}</dd></dl><h3>Contas impactadas</h3>${r.contas.map(c=>btn(c,`data-a-conta="${esc(c)}"`)).join('')||'<p>Sem vínculo de conta na carga.</p>'}<h3>Lançamentos relacionados por ID e empresa</h3>${tabelaMovimentos(movimentos,f)}`;
    }
    dialog(title,`<div class="a-app a-detail">${ui.pilha.length>1?btn('← Voltar ao detalhe anterior','data-a-detail-back'):''}${html}</div>`);$$('detailDialog').classList.add('a-drawer');$$('detailTitle').tabIndex=-1;$$('detailTitle').focus();
  }
  function filtrarRetrabalho(re){return re.itens.filter(r=>(!ui.reBusca||M.normal([r.osNumero,r.motivo].join(' ')).includes(M.normal(ui.reBusca)))&&(!ui.reCliente||r.cliente===ui.reCliente)&&(!ui.reServico||r.servico===ui.reServico)&&(!ui.reConta||r.contas.some(c=>c===ui.reConta||c.startsWith(ui.reConta+'.'))));}
  function retrabalho(){const f=foto(),re=M.retrabalhos(fontesRetrabalho(),f.labels),rows=filtrarRetrabalho(re),total=M.soma(rows.filter(r=>r.custoRegistrado!=null).map(r=>r.custoRegistrado)),ranking=new Map();for(const r of rows){const a=ranking.get(r.cliente)||{n:0,c:0,conhecidos:0};a.n++;if(r.custoRegistrado!=null){a.conhecidos++;a.c+=Math.round(r.custoRegistrado*100);}ranking.set(r.cliente,a);}const options=(rs,v)=>'<option value="">Todos</option>'+[...new Set(rs)].sort().map(s=>`<option value="${esc(s)}" ${v===s?'selected':''}>${esc(s)}</option>`).join('');
    return `<div class="a-app">${contexto(f)}<div class="a-toolbar"><span class="a-badge">${re.completa?'Cobertura registrada':'Carga incompleta'}</span><div class="a-export">${btn('↓ CSV','data-a-export="csv"')}${btn('↓ PDF','data-a-export="pdf"')}</div></div><div class="a-kpis a-kpis-tres"><div class="a-metrica"><span>Custo registrado identificado</span><strong>${esc(br(re.registrado))}</strong>${peso(f,re.registrado)}<small>${re.completa?'Período coberto':'Subtotal disponível; não é o total comprovado do mês'}</small></div><div class="a-metrica"><span>Estimativa separada</span><strong>${esc(br(re.estimado))}</strong>${peso(f,re.estimado)}<small>Somente itens sem custo registrado</small></div><div class="a-metrica"><span>Sobre o resultado, em valor absoluto</span><strong>${f.valores.resultado&&re.registrado!=null?esc(pct(re.registrado/Math.abs(f.valores.resultado)*100)):'—'}</strong><small>${re.itens.length} registro(s) · ${re.semCusto} sem custo · ${re.semVinculo} sem conta</small></div></div><div class="a-filtros"><label>O.S. ou motivo<input id="aBuscaRetrabalho" type="search" value="${esc(ui.reBusca)}"></label><label>Cliente<select id="aReCliente">${options(re.itens.map(r=>r.cliente),ui.reCliente)}</select></label><label>Tipo de serviço<select id="aReServico">${options(re.itens.map(r=>r.servico),ui.reServico)}</select></label><label>Conta<select id="aReConta">${options(re.itens.flatMap(r=>r.contas),ui.reConta)}</select></label></div>${painel('Pedidos e ordens de retrabalho',rows.length?`<p class="a-muted">${rows.length} item(ns) no filtro · custo registrado conhecido: ${esc(br(total))} · ${esc(legendaPeso(f,total))}</p><div class="a-table-scroll"><table class="a-table"><thead><tr><th>O.S. / cliente</th><th>Motivo / serviço</th><th>Data</th><th>Custo registrado</th><th>Estimativa</th><th>Contas</th><th>Status</th></tr></thead><tbody>${rows.slice(ui.rePagina*50,(ui.rePagina+1)*50).map(r=>`<tr><td><button data-a-retrabalho="${esc(r.key)}"><b>O.S. ${esc(r.osNumero)} ↗</b><small>${esc(r.cliente)}</small></button></td><td>${esc(r.motivo)}<small>${esc(r.servico)}</small></td><td>${esc(dt(r.data))}</td><td class="a-num">${esc(br(r.custoRegistrado))}${peso(f,r.custoRegistrado)}</td><td class="a-num">${esc(br(r.custoEstimado))}${peso(f,r.custoEstimado)}</td><td>${r.contas.map(c=>`<button data-a-conta="${esc(c)}">${esc(c)}</button>`).join(' ')||'Sem vínculo'}</td><td>${esc(r.status)}</td></tr>`).join('')}</tbody></table></div><div class="a-toolbar">${btn('← Anterior',`data-a-re-pagina="-1" ${ui.rePagina?'':'disabled'}`)}<span>Página ${ui.rePagina+1} de ${Math.ceil(rows.length/50)}</span>${btn('Próxima →',`data-a-re-pagina="1" ${(ui.rePagina+1)*50<rows.length?'':'disabled'}`)}</div>`:vazio(re.completa?'Nenhum retrabalho no filtro':'Dados de retrabalho ainda incompletos',re.completa?'O filtro não retornou registros.':'O cache atual não comprova a lista de retrabalhos. Consulte os campos pendentes em Configurações e Dados.',go('config','Ver pendências da carga →')))}${painel('Incidência por cliente',ranking.size?`<div class="a-ranking">${[...ranking].sort((a,b)=>b[1].c-a[1].c).map(([c,v])=>`<button data-a-cliente="${esc(c)}"><span><b>${esc(c)}</b><small>${v.n} ocorrência(s)</small></span><strong>${v.conhecidos?esc(br(v.c/100))+peso(f,v.c/100):"Sem custo informado"}</strong></button>`).join('')}</div>`:'<p class="a-muted">Ranking disponível após a carga identificar os retrabalhos.</p>')}${re.avisos.length?`<details class="a-notas"><summary>Conferir ${re.avisos.length} ponto(s) da carga</summary>${re.avisos.map(a=>`<p>${esc(a)}</p>`).join('')}</details>`:''}${notas(f)}</div>`;
  }
  function cfo(){const f=foto(),p=referencia(f),r=M.retrabalhos(fontesRetrabalho(),f.labels);return `<div class="a-app">${base(f,true)}${contexto(f)}${avisoReferencia(f,p)}${blocoCMV(f)}<div class="a-dupla">${painel('Grupos que mais pesam',listaRanking(f,8))}${painel('O que conferir agora',`<ul class="a-acoes"><li>${f.parcial?'O período é parcial. Confira o corte antes de comparar com um mês inteiro.':'Confira a cobertura e a conciliação antes de fechar o período.'}</li><li>${r.completa?'Confira os custos de retrabalho vinculados às contas.':'Complete a identificação de retrabalhos para medir o custo total.'}</li><li>Selecione uma referência para comparar as contas.</li></ul><div class="a-atalhos">${go('conferencia','Conferir a carga →')}${go('retrabalho','Examinar retrabalho →')}</div>`)}</div>${p?painel('Variações por conta',`<div class="a-table-scroll"><table class="a-table"><thead><tr><th>Conta</th><th>${esc(titulo(f))}</th><th>${esc(titulo(p))}</th><th>Variação R$</th><th>Variação %</th></tr></thead><tbody>${f.cells.filter(c=>c.code.split('.').length===2).map(c=>{const prev=p.cells.find(x=>x.code===c.code)?.value;const {delta:d,pct:variacao}=M.compararConta(f,p,c.code);return {c,prev,d,variacao};}).sort((a,b)=>Math.abs(b.d||0)-Math.abs(a.d||0)).slice(0,15).map(({c,prev,d,variacao})=>`<tr><td><button data-a-conta="${esc(c.code)}">${esc(c.code+' '+c.name)} ↗</button></td><td>${esc(br(c.value))}${peso(f,c.value)}</td><td>${esc(br(prev))}${peso(p,prev)}</td><td>${esc(br(d))}</td><td>${esc(mudanca(variacao))}</td></tr>`).join('')||'<tr><td colspan="5">Não há contas disponíveis nesta base.</td></tr>'}</tbody></table></div>`):''}${notas(f)}</div>`;}
  const legacyPages=paginasDoApp;
  const legacyWirePlano=wirePlanoContas;
  wirePlanoContas=function(){if(state.view==='detalhe'&&document.querySelector('#pageContent .a-app'))return;return legacyWirePlano();};
  paginasDoApp=function(){const p=legacyPages();return {...p,inicio:visao,dre:resultado,detalhe:contas,retrabalho,analises:cfo,cfo,config:()=>`<div class="a-app">${painel('Configurações e Dados',`<div class="a-atalhos">${go('parametros','Parâmetros e saldos iniciais →')}${go('conferencia','Conferência de qualidade →')}${go('glossario','Glossário →')}</div>`)}${painel('Carga de retrabalho: campos necessários',`<p>A tela já lê registros explícitos em <code>registro.retrabalhos</code>. A carga precisa informar identificador estável, empresa, O.S., data, cliente, serviço, motivo, status, custo registrado ou estimado e vínculos com contas e pagamentos.</p><p>Sem <code>retrabalhoCobertura.completa</code> a tela apresenta apenas o subtotal conhecido. A integração atual do ERP continua somente leitura.</p>`)}</div>`+p.config()};};
  METADATA_TELAS.inicio=['Visão Geral','O resultado do período e os caminhos para investigar.'];METADATA_TELAS.dre=['Resultado (DRE)','Da receita ao resultado, com a composição de cada valor.'];METADATA_TELAS.detalhe=['Plano de Contas','Encontre a conta. Confira os valores. Investigue os movimentos.'];METADATA_TELAS.retrabalho=['Retrabalho','Custos identificados, estimativas e vínculos com o resultado.'];METADATA_TELAS.analises=['Análises','Onde o resultado muda e o que precisa de atenção.'];METADATA_TELAS.config=['Configurações e Dados','Parâmetros, qualidade, atualização e acesso.'];
  Object.assign(MENU_PAI,{retrabalho:'analises',cfo:'analises',indicadores:'analises',custos:'analises',precos:'analises',permutas:'analises',dfc:'caixa',giro:'caixa',recebiveis:'caixa',balanco:'caixa',parametros:'config',conferencia:'config',glossario:'config'});
  const originalRender=render;
  render=function(){originalRender();if(!state.D)return;const modern=['inicio','dre','detalhe','retrabalho','analises','cfo'].includes(state.view);document.body.classList.toggle('analise-ativa',modern);decorarTopo();if(modern){$$('qualityBar').hidden=true;$$('cfoTools').hidden=true;$$('periodCompare').hidden=true;$$('pageDesc').hidden=false;}let nav=$$('aSubnav');if(nav)nav.remove();let tabs=MENU_PAI[state.view]==='analises'||state.view==='analises'?[['analises','Análise CFO'],['retrabalho','Retrabalho'],['indicadores','Indicadores'],['precos','Preço e margem'],['permutas','Permutas']]:MENU_PAI[state.view]==='caixa'||state.view==='caixa'?[['caixa','Planejamento'],['dfc','Fluxo de Caixa'],['giro','Capital de Giro'],['recebiveis','Recebíveis'],['balanco','Balanço']]:MENU_PAI[state.view]==='config'||state.view==='config'?[['config','Dados e atualização'],['parametros','Parâmetros'],['conferencia','Conferência'],['glossario','Glossário']]:[];if(tabs.length){nav=document.createElement('nav');nav.id='aSubnav';nav.className='a-subnav';nav.setAttribute('aria-label','Seções da área');nav.innerHTML=tabs.map(([v,t])=>btn(t,`data-a-go="${v}" aria-current="${v===state.view||v==='analises'&&state.view==='cfo'?'page':'false'}"`)).join('');$$('pageContent').before(nav);}const foot=$$('footMeta');if(modern){const f=foto();foot.textContent='Mubisys · somente leitura · '+status(f)+' · atualizado em '+dataHora(f.atualizadoEm);} };
  function nomeLinhaDRE({item,t,codigo,descricao}){
    return item?(item.plano?'Subtotal na seção · ':'    ')+(item.code?item.code+' · ':'')+t+(item.residuo?' (parcela própria)':''):codigo+' '+descricao;
  }
  function exportRows(){
    const f=foto(),modo=state.view==='dre'?ui.modoDRE:'',anual=modo==='ano';
    const meta=[['Impresilk + Universo · '+(METADATA_TELAS[state.view]?.[0]||'Análise')+(modo?' · '+modos[modo]:'')],
      ['Período',anual?'Tabela anual '+anoDe(f)+' · referência '+titulo(f):titulo(f)],
      ['Base',f.base],['Status',status(f)],['Atualizado em',dataHora(f.atualizadoEm)]];
    if(state.view==='retrabalho'){
      const rows=filtrarRetrabalho(M.retrabalhos(fontesRetrabalho(),f.labels));
      return [...meta,[],['O.S.','Cliente','Data','Serviço','Motivo','Custo registrado','% receita bruta','Custo estimado','% receita bruta','Contas','Status','Já incluído na DRE'],
        ...rows.map(r=>[r.osNumero,r.cliente,dt(r.data),r.servico,r.motivo,r.custoRegistrado,percentual(f,r.custoRegistrado),r.custoEstimado,percentual(f,r.custoEstimado),r.contas.join(', '),r.status,r.incluidoDRE?'Sim':'Não vinculado'])];
    }
    if(state.view==='detalhe'){
      return [...meta,[],['Código','Nome','Grupo pai','Tipo','Valor','% do grupo','% receita bruta','Monitorada','Distribuição por seção'],
        ...listarPlano(f).map(c=>[c.code,c.name,c.pai||'',c.tipos.join(' · '),c.valor,c.pctPai,percentual(f,c.valor),c.favorita?'Sim':'Não',
          c.misturada?'Nomes diferentes no período':c.destinos.map(d=>d.codigo+' '+d.t+' · '+br(d.valor)+(d.incompleto?' (parcial)':'')).join(' / ')])];
    }
    if(f.previa)meta.push(['Prévia gerencial',CompetenciaERP.baseNome(f.previa),'Saldo parcial antes de estoques e ajustes. Linhas após o saldo apenas para conferência.']);
    const rows=linhas(f,state.view==='dre');
    if(f.base==='caixa'||modo==='vertical'||modo==='horizontal'){
      const c=M.fotografia(state.records,state.cfg,f.label,'competencia',f.labels);
      meta.push(['CMV por competência · '+titulo(f),c.valores.cmv==null?'Não apurado':br(c.valores.cmv)+' · '+legendaPeso(c,c.valores.cmv)]);
    }
    const p=modo?referenciaDRE(f):referencia(f);
    if(modo&&f.base==='caixa')meta.push(['C1 a C9 explicam a movimentação do caixa após o resultado.']);
    if(p)meta.push(['Referência',titulo(p),status(p)]);
    if(p&&(f.parcial||p.parcial))meta.push(['Sem variação nos períodos parciais.']);
    if(modo==='graficos'){
      const serie=(inicioIntervalo()?f.labels.map(fotoMes):mesesDoAno(f)).filter(m=>m.cobertura&&monthSortKey(m.label)<=monthSortKey(f.label));
      if(f.previa)return [...meta,[],['Mês',CompetenciaERP.baseNome(f.previa),'Gastos identificados','Saldo parcial','Cobertura'],...serie.map(m=>[m.label,m.valores.vendas,m.valores.gastos,m.valores.saldoParcial,status(m)])];
      return [...meta,[],['Mês','Receita bruta','Resultado','Cobertura'],...serie.map(m=>[m.label,m.valores.vendas,m.valores.resultado,status(m)]),[],['Conta','Impacto na margem','Mudança em p.p.'],...(window.GDre?.impactos(f,p,'margemContribuicao')||[]).slice(0,6).map(i=>[i.name,i.delta,i.pp])];
    }
    if(modo==='detalhada'){
      const d=prepararAnalise(f,p,rows,modo);
      return [...meta,[],['Seção','Rubrica','Conta original','Valor',f.previa?'% referência':'% receita',...(p?['Referência','Diferença']:[])],...d.periodo.map(l=>{const a=leituraDRE(f,p,l.k,l.item);return [l.codigo||'',l.item?l.t:l.descricao,l.item?.origem||l.item?.code||'',a.valor,pct(a.vertical),...(p?[a.referencia,a.delta]:[])];})];
    }
    if(anual||modo==='horizontal'||modo==='vertical'){
      const d=prepararAnalise(f,p,rows,modo);
      if(d.anterior&&d.pares.length)meta.push(['Comparação mensal','Mês anterior']);
      if(expansao.ocultarZeradas)meta.push(['Filtro','Ocultar zeradas']);
      if(d.periodo.some(l=>l.item)||d.matriz.some(l=>l.item))meta.push(['Contas e subtotais já incluídos em cada seção.'+(anual?'':' † Subtotal de meses com registro.')]);
      if(anual){
        const meses=[...d.pares.map(([m])=>m),...colunasAno(f,p)];
        return [...meta,[],['Rubrica',...meses.map((m,i)=>(i===12?'Acumulado · ':i===13?'Referência · ':'')+titulo(m)+(m.parcial?' · parcial':''))],
          ...d.matriz.flatMap(l=>{
            const nome=nomeLinhaDRE(l),valores=meses.map(m=>leituraDRE(m,null,l.k,l.item));
            return [[nome,...valores.map(a=>a.incompleto&&a.valor!=null?br(a.valor)+' †':a.valor)],[(f.previa?'% referência · ':'% receita bruta · ')+nome,...valores.map(a=>pct(a.vertical))]];
          })];
      }
      const pares=[[f,p,d.periodo],...d.pares.map(([m,r])=>[m,r,d.matriz])];
      const cab=['Período','Rubrica','Valor',f.previa?'% referência':'% receita bruta',...(p?['Referência','Valor anterior','% receita anterior',...(modo==='vertical'?['Diferença (p.p.)']:['Variação R$','Variação %'])]:[])];
      const periodo=m=>titulo(m)+(m.parcial?' *':'');
      return [...meta,[f.previa?'* Corte parcial. Percentuais sobre a referência do período.':'* Parcial. Percentuais sobre a receita bruta do próprio período.'],[],cab,
        ...pares.flatMap(([m,r,lista])=>lista.map(l=>{
          const a=leituraDRE(m,r,l.k,l.item),nome=nomeLinhaDRE(l);
          return [periodo(m)+(a.incompleto&&a.valor!=null?' †':''),nome,a.valor,pct(a.vertical),...(r?[periodo(r)+(a.refIncompleta&&a.referencia!=null?' †':''),a.referencia,pct(a.verticalAnterior),
            ...(modo==='vertical'?[pp(a.pontos)]:[a.delta,pct(a.horizontal)])]:[])];
        }))];
    }
    if(state.view==='inicio'&&f.base==='caixa')rows.push(['variacao','Variação de caixa',1]);
    const secoes=modo==='cascata'?principaisDRE(rows):[];
    const variacao=p&&!f.parcial&&!p.parcial;
    return [...meta,[],['Rubrica',titulo(f),f.previa?'% referência':'% receita bruta',...(p?[titulo(p),'% receita anterior']:[]),...(variacao?['Variação R$','Variação %']:[])],
      ...rows.map(([k,t])=>{
        const a=M.analisar(f,p,k);
        const secao=secoes.find(l=>l.k===k);
        return [secao?nomeLinhaDRE(secao):t,a.valor,pct(a.vertical),...(p?[a.referencia,pct(a.verticalAnterior)]:[]),...(variacao?[a.delta,pct(a.horizontal)]:[])];
      })];
  }

  async function exportarPDF(rows){
    const JsPDF=await PDFCFO.carregar(),corte=rows.findIndex(r=>!r.length),table=rows.slice(corte+1),anual=state.view==='dre'&&ui.modoDRE==='ano'&&table[0].length>=13;
    // No PDF, mantenha a porcentagem junto do valor correspondente.
    if(anual){
      const linhas=[table[0]];
      for(let i=1;i<table.length;i+=2)linhas.push(table[i].map((v,j)=>!j?v:v==null?'—':(typeof v==='number'?br(v):v)+'\n'+table[i+1][j]));
      table.splice(0,table.length,...linhas);
    }
    const doc=new JsPDF({orientation:table[0].length>6?'landscape':'portrait'}),grupos=anual?[1,7].map(inicio=>table.map(r=>[r[0],...r.slice(inicio,inicio+6),...r.slice(13)])):[table];
    const format=v=>pdfTexto(typeof v==='number'?br(v):v==null?'—':v);
    const analise=state.view==='dre',colunaNome=anual||ui.modoDRE==='cascata'?0:1;
    const secoes=new Map(analise?principaisDRE(linhas(foto())).map(l=>[nomeLinhaDRE(l),subtotal(l.k)]):[]);
    for(const [indice,g]of grupos.entries()){
      if(indice)doc.addPage();doc.setFontSize(17);doc.setTextColor(56,64,232);doc.text('Impresilk | Financeiro',14,18);
      doc.setFontSize(9);doc.setTextColor(60);let y=27;
      for(const r of rows.slice(0,corte)){const ls=doc.splitTextToSize(pdfTexto(r.join(' · ')),doc.internal.pageSize.getWidth()-28);doc.text(ls,14,y);y+=ls.length*4.5;}
      if(anual){doc.text(pdfTexto((indice?'Julho a dezembro':'Janeiro a junho')+(foto().previa?' · valores e % da referência mensal':' · valores e % da receita bruta mensal')),14,y+2);y+=7;}
      doc.autoTable({startY:y+5,head:[g[0].map(format)],body:g.slice(1).map(r=>r.map(format)),styles:{fontSize:g[0].length>10?7:8,cellPadding:anual?1.25:2,overflow:'linebreak'},columnStyles:anual?{0:{cellWidth:56}}:{},headStyles:{fillColor:[56,64,232]},margin:{left:14,right:14,bottom:18},rowPageBreak:'avoid',didParseCell:d=>{
        if(d.section!=='body')return;
        const linha=g[d.row.index+1],soma=secoes.get(linha[colunaNome]);
        if(anual&&d.column.index>0||typeof linha[d.column.index]==='number'||String(d.cell.raw).endsWith('%'))d.cell.styles.halign='right';
        if(analise&&String(linha[colunaNome]).startsWith('Subtotal na seção · '))Object.assign(d.cell.styles,{fontStyle:'bold',fillColor:[238,240,255],textColor:[47,57,169]});
        if(soma!==undefined)Object.assign(d.cell.styles,{fontStyle:'bold',fillColor:soma?[230,246,240]:[241,244,250],textColor:soma?[9,99,73]:[24,32,53]});
      },didDrawPage:()=>{doc.setFontSize(8);doc.setTextColor(90);doc.text(pdfTexto('Uso gerencial · '+titulo(foto())+' · '+status(foto())+' · página '+doc.getCurrentPageInfo().pageNumber),14,doc.internal.pageSize.getHeight()-9);}});
    }
    doc.save('impresilk-'+state.view+'-'+state.periodo.replace('/','-')+'.pdf');
  }
  const rerender=()=>render();
  // Valores monetários nunca quebram os centavos em outra linha no celular.
  function ajustarValores(){
    for(const botoes of document.querySelectorAll('.av-saltos')){
      const area=botoes.closest('.a-painel').querySelector('.av-scroll');
      botoes.hidden=area.scrollWidth<=area.clientWidth+1;
    }
    for(const el of document.querySelectorAll('.a-metrica>strong')){el.style.fontSize='';let size=parseFloat(getComputedStyle(el).fontSize);while(el.scrollWidth>el.clientWidth+1&&size>12){size--;el.style.fontSize=size+'px';}}}
  const renderComNavegacao=render;
  render=function(){renderComNavegacao();ajustarValores();};
  const renderComValores=render;
  render=function(){renderComValores();if(state.view==='retrabalho'){let status=$$('aPCPStatus');if(!status){status=document.createElement('div');status.id='aPCPStatus';document.querySelector('#pageContent .a-app')?.prepend(status);}if(status)status.innerHTML=statusPCP();}carregarPCP();};
  window.addEventListener('resize',ajustarValores);
  // Cada rota tem metadados antes da restauração do hash.
  Object.assign(METADATA_TELAS,{
  "inicio": [
    "Dashboard",
    "O que preciso resolver hoje e o que explica o resultado?"
  ],
  "lancamentos": [
    "Lançamentos",
    "Quais movimentos formam o número e quais ainda precisam de conferência?"
  ],
  "caixa": [
    "Fluxo de Caixa",
    "De onde veio o dinheiro, onde foi aplicado e quando pode faltar?"
  ],
  "diario": [
    "Fechamento de Caixa Diário",
    "O saldo observado confere com o que o sistema esperava para cada conta?"
  ],
  "pagar": [
    "Contas a Pagar",
    "Quais obrigações exigem atenção para evitar atraso ou interrupção da produção?"
  ],
  "receber": [
    "Contas a Receber",
    "Quem deve, há quanto tempo e que recebimento está em risco?"
  ],
  "dre": [
    "DRE Gerencial",
    "Quanto das vendas sobra para pagar a estrutura, qual é o resultado e por que o banco variou?"
  ],
  "auditoria": [
    "DRE Auditoria",
    "Quanto do resultado consigo comprovar e o que impede o fechamento?"
  ],
  "orcamento": [
    "Orçado vs Realizado",
    "Quanto nos afastamos da meta aprovada e quais contas explicam a diferença?"
  ],
  "planejamento": [
    "Planejamento",
    "Em que semana a empresa fica abaixo da reserva e qual decisão evita isso?"
  ],
  "detalhe": [
    "Plano de Contas",
    "Cada conta tem o destino correto na DRE e no caixa?"
  ],
  "pessoas": [
    "Clientes / Fornecedores",
    "De quem dependemos para receber e quais fornecedores concentram nossos compromissos?"
  ],
  "config": [
    "Configurações",
    "As informações estão atualizadas, completas e liberadas para o perfil correto?"
  ]
});
  const antesGerencia=paginasDoApp;
  paginasDoApp=function(){
    const pages=antesGerencia();
    for(const id of ["inicio", "lancamentos", "caixa", "diario", "pagar", "receber", "dre", "auditoria", "orcamento", "planejamento", "detalhe", "pessoas", "config"]){
      const original=pages[id];
      pages[id]=(...args)=>window.Gerencia?window.Gerencia.pagina(id,original?()=>original(...args):null):original?.(...args)||'';
    }
    return pages;
  };
  const renderAnalise=render;
  render=function(){renderAnalise();if(state.D)window.Gerencia?.aposRender();};
  document.addEventListener('click',async e=>{const b=e.target.closest?.('button');if(!b)return;const d=b.dataset;
    if(tratarExpansao(b))return;
    if(d.aInterna){
      const f=d.aMes?fotoMes(d.aMes):ui.detalheFoto||foto();
      const item=internaDe(f,d.aChave,d.aId);
      if(!item||item.code!==d.aInterna)return;
      ui.detalheFoto=f;
      ui.mesDaMatriz=!!d.aMes||!!ui.mesDaMatriz;
      ui.interna={...item,grupo:d.aChave};
      abrir('conta',item.code);
      if(!f.previa&&(item.residuo||item.incompleto||item.plano)){
        const aviso=document.createElement('p');
        aviso.className='a-badge a-parcial';
        aviso.textContent='A linha detalhada mostra '+br(item.valor)+(item.residuo?' da parcela própria da conta.':item.plano?' nesta seção.':' nos meses com registro.')+' Abaixo está a conta completa.';
        $$('detailContent').prepend(aviso);
      }
      return;
    }
    if(d.aBase){dreUI.base=d.aBase;rerender();}
    if(d.aGo){ui.detalheFoto=null;state.view=d.aGo;rerender();}
    if(d.aPlano){
      const mes=ui.mesDaMatriz&&ui.detalheFoto?.label;
      ui.origemPlano=state.view==='dre'?{mes,periodo:state.periodo,ano:state.anoTodo,comparar:state.comparar,mesBase:state.mesBase}:null;
      recolhidosBusca.clear();state.consulta=d.aPlano;state.contaSelecionada='';ui.tipo='todos';ui.favoritas=false;
      $$('detailDialog').close();state.view='detalhe';
      if(mes)selecionarPeriodo(mes);else rerender();
      return;
    }
    if(d.aDestino){
      const k=d.aDestino,code=d.codigo,origem=ui.origemPlano;
      let mes=ui.mesDaMatriz&&ui.detalheFoto?.label;
      if(state.view==='detalhe'&&origem?.mes===state.periodo&&!state.anoTodo){
        mes=origem.mes;
        ligarAno(origem.ano);
        Object.assign(state,{periodo:origem.periodo,comparar:origem.comparar,mesBase:origem.mesBase});
      }
      ui.origemPlano=null;
      $$('detailDialog').close();state.view='dre';
      if(ui.modoDRE==='cascata')ui.modoDRE='vertical';
      expansao.abertos.add(k);
      for(const c of [code,...paisDaConta(code)])expansao.recolhidos.delete(chaveRamo(k,c));
      const localizar=()=>{
        const tabela=document.querySelector(!mes&&ui.modoDRE!=='ano'?'.av-periodo':'.a-anual');
        const grupo=tabela?.querySelector(`[data-grupo="${k}"][data-codigo="${CSS.escape(code)}"]`);
        const conta=grupo?.querySelector(`[data-a-mes="${CSS.escape(mes||state.periodo)}"]`)||grupo?.querySelector('button');
        return conta||grupo;
      };
      rerender();
      if(code.includes('.')&&!localizar()&&expansao.ocultarZeradas){expansao.ocultarZeradas=false;rerender();}
      const alvo=localizar()||document.querySelector(`[data-rubrica="${k}"] [data-a-rubrica]`);
      alvo?.focus({preventScroll:true});alvo?.scrollIntoView({block:'center',inline:'nearest'});
      return;
    }
    if('aRetryPcp'in d){pcpCache.delete(pcpChave());rerender();}
    if(d.aRubrica&&b.matches('button')){ui.detalheFoto=null;abrir('rubrica',d.aRubrica);}
    if(d.aMesRubrica){const [l,k]=d.aMesRubrica.split('|');ui.mesDaMatriz=true;ui.detalheFoto=foto(l,[l]);abrir('rubrica',k);}
    if(d.aConta)abrir('conta',d.aConta);
    if(d.aOs)abrir('os',d.aOs);
    if(d.aRetrabalho)abrir('retrabalho',d.aRetrabalho);
    if(d.aExpand){
      const lista=filtrandoPlano()?recolhidosBusca:ui.abertos;
      lista.has(d.aExpand)?lista.delete(d.aExpand):lista.add(d.aExpand);rerender();
    }
    if('aExpandirTodas'in d){recolhidosBusca.clear();ui.abertos=new Set(PlanoContas.catalogo(state.records,state.periodo.split('/')[1],state.periodo).map(c=>c.code));rerender();}
    if('aRecolher'in d){
      if(filtrandoPlano())for(const n of listarPlano(foto()))recolhidosBusca.add(n.code);
      else ui.abertos.clear();
      rerender();
    }
    if(d.aFavorito){const fav=favoritos();fav.has(d.aFavorito)?fav.delete(d.aFavorito):fav.add(d.aFavorito);try{localStorage.setItem(favKey(),JSON.stringify([...fav]));}catch{toast('Não foi possível guardar as contas monitoradas neste aparelho.');}rerender();}
    if('aSoFavoritas'in d){recolhidosBusca.clear();ui.favoritas=!ui.favoritas;rerender();}
    if(d.aSalto){
      const area=b.closest('.a-painel').querySelector('.av-scroll');
      area.scrollLeft=d.aSalto==='fim'?area.scrollWidth:0;
    }
    if(d.aDreModo&&Object.hasOwn(modos,d.aDreModo)){ui.modoDRE=d.aDreModo;rerender();}
    if(d.aCmv&&state.permissoes?.admin&&(ui.detalheFoto?.labels||labels()).includes(d.aCmv)){
      $$('detailDialog').classList.remove('a-drawer');
      abrirCompetencia(d.aCmv,'cmv');
    }
    if(d.aRePagina){ui.rePagina=Math.max(0,ui.rePagina+Number(d.aRePagina));rerender();}
    if(d.aCliente){ui.reCliente=d.aCliente;ui.rePagina=0;rerender();}
    if(d.aDetailTab)for(const [k,id]of [['movimentos','aTabMovimentos'],['historico','aTabHistorico'],['retrabalhos','aTabRetrabalhos']])if($$(id))$$(id).hidden=k!==d.aDetailTab;
    if('aDetailBack'in d){ui.pilha.pop();const v=ui.pilha.at(-1);if(v)abrir(v.tipo,v.id,false);}
    if(d.aLegado){dialog('Apuração e revisões',legacyPages().dre());wireDRE();}
    if(d.aExportConta){const f=ui.detalheFoto||foto(),rows=M.movimentos(f,d.aExportConta);download('movimentos-'+d.aExportConta+'.csv',M.csv([['Período',titulo(f)],['Conta',d.aExportConta],['Base',f.base],[],['Data','Empresa','Título','Pagamento','Conta','Valor','% receita bruta','O.S.'],...rows.map(r=>[r.data,r.empresa,r.tituloId,r.pagamentoId,r.contaGerencial,br(r.valor),percentual(f,r.valor),(r.ordensServico||[]).join(', ')])]),'text/csv;charset=utf-8');}
    if(d.aExport){b.disabled=true;try{const rows=exportRows();if(d.aExport==='csv')download('impresilk-'+state.view+'.csv',M.csv(rows),'text/csv;charset=utf-8');else await exportarPDF(rows);}catch(err){toast('Exportação não concluída: '+err.message,'err');}finally{b.disabled=false;}}
  });
  document.addEventListener('input',e=>{const m={aBuscaConta:'busca',aBuscaRetrabalho:'reBusca'},key=m[e.target.id];if(!key)return;const el=e.target,id=el.id,pos=el.selectionStart;if(key==='busca'){recolhidosBusca.clear();state.consulta=el.value;state.contaSelecionada='';}else ui[key]=el.value;ui.rePagina=0;rerender();const novo=$$(id);novo?.focus();novo?.setSelectionRange(pos,pos);});
  document.addEventListener('change',e=>{
    if(e.target.id==='avReferenciaMatriz'){
      expansao.mensal=e.target.value==='mes';
      const area=document.querySelector('#pageContent .a-anual')?.closest('.av-scroll'),pos=area?.scrollLeft;
      rerender();
      const nova=document.querySelector('#pageContent .a-anual')?.closest('.av-scroll');
      if(nova)nova.scrollLeft=pos||0;
      $$('avReferenciaMatriz')?.focus({preventScroll:true});
      return;
    }
    if(e.target.id==='aCompararPeriodo'){
      const valor=e.target.value;
      if(telaNoAno())state.anoComparar=valor||'nenhum';
      else state.comparar=F.periodo(valor)&&monthSortKey(valor)!==monthSortKey(state.periodo)?valor:'';
      rerender();return;
    }
    const m={aTipoConta:'tipo',aReCliente:'reCliente',aReServico:'reServico',aReConta:'reConta'},k=m[e.target.id];if(k){if(k==='tipo')recolhidosBusca.clear();ui[k]=e.target.value;ui.rePagina=0;rerender();}});
  $$('detailDialog')?.addEventListener('close',()=>{$$('detailDialog').classList.remove('a-drawer');ui.pilha=[];ui.detalheFoto=null;ui.mesDaMatriz=false;ui.interna=null;const foco=ui.foco;ui.foco=null;foco?.isConnected&&foco.focus();});
  // Reutiliza a navegação, autenticação e estado existentes. A primeira carga autenticada chama render().
  window.ImpresilkAnalise={inicioIntervalo,definirIntervalo:inicio=>{janela=inicio?{inicio,fim:state.periodo,base:dreUI.base}:null;},render:rerender,abrirConta:code=>abrir('conta',code),referencia,modo:id=>{if(Object.hasOwn(modos,id))ui.modoDRE=id;},exportRows,status,foto};
})();
