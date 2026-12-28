// Mantém a leitura do painel. As posições duram apenas na aba e não vão à rota.
(()=>{
  'use strict';
  const nav=document.getElementById('viewTabs'),botao=document.getElementById('menuToggle');
  const pagina=document.getElementById('pageContent'),area=document.querySelector('#appShell>.workspace');
  if(!nav||!botao||!pagina||!area||typeof render!=='function')return;
  const compacto=matchMedia('(max-width:900px)');
  const aberto=()=>compacto.matches&&botao.getAttribute('aria-expanded')==='true';

  function iconeAtalho(tipo) {
    const desenhos = {
      painel: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
      list: 'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6M9 16h6',
      caixa: 'M4 7h16v13H4zM4 7V5l12-2v4M20 12h-5v4h5',
      dinheiro: 'M4 19V7M4 19h16M7 14l4-4 3 2 6-7M15 5h5v5',
      mais: 'M5 12h.1M12 12h.1M19 12h.1',
    };
    return '<svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="' +
      (tipo === 'mais' ? '4' : '1.85') + '" stroke-linecap="round" stroke-linejoin="round"><path d="' + desenhos[tipo] + '"/></svg>';
  }
  const atalhos = document.createElement('nav');
  atalhos.className='imp-atalhos';
  atalhos.setAttribute('aria-label','Atalhos financeiros');
  const opcoes = [['inicio','Painel','painel'],['lancamentos','Lançamentos','list'],
    ['caixa','Caixa','caixa'],['dre','DRE','dinheiro']];
  const botoes = [];
  for (const [chave,nome,icone] of opcoes) {
    const alvo = nav.querySelector('[data-view="'+chave+'"]');
    if (!alvo) continue;
    const item = document.createElement('button');
    item.type='button';
    item.className='imp-item';
    item.title=alvo.querySelector('span:last-child')?.textContent || nome;
    item.innerHTML=iconeAtalho(icone)+'<span>'+nome+'</span>';
    item.onclick = () => {
      if (alvo.disabled || alvo.hidden) return;
      if (state.view === chave) area.scrollTop=0;
      else alvo.click();
    };
    botoes.push({item,alvo});
    atalhos.append(item);
  }
  const mais=document.createElement('button');
  mais.type='button';
  mais.className='imp-item imp-ver-menu';
  mais.setAttribute('aria-controls','menuLateral');
  mais.innerHTML=iconeAtalho('mais')+'<span>Mais</span>';
  atalhos.append(mais);
  area.append(atalhos);
  const painel=area.parentElement;
  function atualizarBarra(){
    let visivel=false;
    for(const {item,alvo} of botoes){
      item.hidden=!!alvo.closest('#viewTabs [hidden],#viewTabs [aria-hidden="true"]');
      item.disabled=alvo.disabled;
      if(!item.hidden && alvo.classList.contains('active')){
        item.setAttribute('aria-current','page');visivel=true;
      } else item.removeAttribute('aria-current');
    }
    mais.classList.toggle('imp-atual',!visivel);
    const recolhido=painel.classList.contains('imp-recolhido');
    mais.querySelector('span').textContent=compacto.matches?'Mais':recolhido?'Menu':'Recolher';
    mais.setAttribute('aria-expanded',String(compacto.matches?aberto():!recolhido));
  }
  mais.onclick=e=>{
    e.stopPropagation();
    if (compacto.matches) { botao.click();botao.focus({preventScroll:true}); }
    else painel.classList.toggle('imp-recolhido');
    atualizarBarra();
  };
  atualizarBarra();

  // Mover somente a lista impede que a escolha de um item no fim do menu
  // desloque o conteúdo que está aberto ao lado.
  function revelar(){
    if(!nav.clientHeight)return;
    const item=nav.contains(document.activeElement)?document.activeElement:nav.querySelector('button.active');
    if(!item)return;
    const a=item.getBoundingClientRect(),b=nav.getBoundingClientRect();
    if(a.top<b.top+4)nav.scrollTop+=a.top-b.top-4;
    else if(a.bottom>b.bottom-4)nav.scrollTop+=a.bottom-b.bottom+4;
  }
  function menu(){
    area.inert=aberto();
    atualizarBarra();
    const rotulo=botao.querySelector('span:not(.ic)');
    if(rotulo)rotulo.textContent=aberto()?'Fechar menu':'Menu';
    if(aberto())revelar();
  }
  new MutationObserver(menu).observe(botao,{attributes:true,attributeFilter:['aria-expanded']});
  function fecharNaVolta(){
    if(aberto()) botao.click();
  }
  window.addEventListener('popstate',fecharNaVolta);
  window.addEventListener('hashchange',fecharNaVolta);
  compacto.addEventListener('change',()=>{
    if(!compacto.matches&&botao.getAttribute('aria-expanded')==='true')botao.click();
    menu();
  });
  document.addEventListener('click',e=>{
    if(aberto()&&!e.target.closest?.('.sidebar,#voltarMenu'))botao.click();
  });
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(revelar).observe(nav);

  // Quando o render substitui a árvore das tabelas, salvar as duas direções.
  // Não transportar o deslocamento para outro mês ou outra base de cálculo.
  const posicoes=new Map();
  const tabelas=()=>pagina.querySelectorAll('.g-scroll,.a-table-scroll,.table-scroll,.ce-scroll');
  let tela,recorte;
  const desenhar=render;
  render=function(...args){
    const antes=tela;
    if(antes){
      const pontos=[];
      tabelas().forEach((t,i)=>{
        if(t.scrollLeft||t.scrollTop)pontos.push({i,x:t.scrollLeft,y:t.scrollTop,rotulo:t.getAttribute('aria-label')});
      });
      if(pontos.length || area.scrollTop)posicoes.set(antes,{recorte,pontos,topo:area.scrollTop});
      else posicoes.delete(antes);
    }
    const resultado=desenhar.apply(this,args);
    if(!state.D){tela=null;posicoes.clear();return resultado;}
    tela=state.view;
    recorte=[state.periodo,state.anoTodo,dreUI.base,pagina.querySelector('[data-a-dre-modo][aria-pressed=true]')?.dataset.aDreModo].join('/');
    if(antes!==tela){
      revelar();
      const volta=posicoes.get(tela);
      area.scrollTop=voltandoHistorico && volta?.recorte===recorte ? volta.topo : 0;
    }
    atualizarBarra();
    const salvo=posicoes.get(tela);
    if(salvo?.recorte===recorte&&(antes===tela||voltandoHistorico)){
      const atuais=tabelas();
      for(const {i,x,y,rotulo} of salvo.pontos){
        const t=atuais[i];
        if(!t||rotulo!==t.getAttribute('aria-label'))continue;
        t.scrollLeft=x;t.scrollTop=y;
      }
    }
    return resultado;
  };
})();
