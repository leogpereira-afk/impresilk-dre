// Mantém a leitura do painel. As posições duram apenas na aba e não vão à rota.
(()=>{
  'use strict';
  const nav=document.getElementById('viewTabs'),botao=document.getElementById('menuToggle');
  const pagina=document.getElementById('pageContent'),area=document.querySelector('#appShell>.workspace');
  if(!nav||!botao||!pagina||!area||typeof render!=='function')return;
  const compacto=matchMedia('(max-width:900px)');
  const aberto=()=>compacto.matches&&botao.getAttribute('aria-expanded')==='true';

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
    const rotulo=botao.querySelector('span:not(.ic)');
    if(rotulo)rotulo.textContent=aberto()?'Fechar menu':'Menu';
    if(aberto())revelar();
  }
  new MutationObserver(menu).observe(botao,{attributes:true,attributeFilter:['aria-expanded']});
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
      if(pontos.length)posicoes.set(antes,{recorte,pontos});
      else posicoes.delete(antes);
    }
    const resultado=desenhar.apply(this,args);
    if(!state.D){tela=null;posicoes.clear();return resultado;}
    tela=state.view;
    recorte=[state.periodo,state.anoTodo,dreUI.base,pagina.querySelector('[data-a-dre-modo][aria-pressed=true]')?.dataset.aDreModo].join('/');
    if(antes!==tela)revelar();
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
