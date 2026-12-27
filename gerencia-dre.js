/* Leitura do resultado em conjunto com a operação. Não recalcula nem soma
   empresas sobre o consolidado já entregue pelo servidor. */
(() => {
  'use strict';
  const M=DREAnalise;
  const fmt=v=>v==null?'—':money(v);
  const data=v=>String(v||'').slice(0,10).split('-').reverse().join('/')||'Sem data';
  const par=(a,b)=>a!=null&&b!=null?M.soma([a,-b]):null;
  const fmtData=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Sem registro';
  const periodo=f=>f.labels.length>1?f.labels[0]+' a '+f.label:f.label;
  const mensal=(c,l)=>M.fotografia(c.records,c.cfg,l,c.f.base,[l]);
  const info=s=>'<p class="g-note">'+esc(s)+'</p>';
  const pct=(c,a,b)=>c.pct(M.participacao(a,b));
  const scope=r=>JSON.stringify([r?.company,r?.basis,r?.qualidade?.escopo,r?.qualidade?.regra]);
  function escopo(c,id){
    const f=c.f;
    const incluir=!['pagar','receber','pessoas','planejamento','config'].includes(id);
    const linhas=[];let diverge=false;
    if(incluir&&f.base==='caixa')for(const r of f.itens){
      const reg=r.reg;
      const empresas=Object.entries(reg?.previaERP?.empresas||{}).filter(([,v])=>Number.isFinite(v.receita)&&Number.isFinite(v.despesa));
      const div=empresas.length>0&&['receita','despesa'].some((k,i)=>par(M.soma(empresas.map(([,v])=>v[k])),reg.cells.find(x=>x.code===String(i+1))?.value)!==0);
      diverge ||= div;
      for(const [n,v] of empresas)linhas.push([esc(r.label),esc(n),fmt(v.receita),fmt(v.despesa)]);
      linhas.push([esc(r.label),'<b>'+esc(reg?.company||'Sem registro')+'</b>',fmt(reg?.cells.find(x=>x.code==='1')?.value),fmt(reg?.cells.find(x=>x.code==='2')?.value)]);
    }
    c.drawer('Impresilk + Universo',info('Visão gerencial conjunta. Cada registro mensal já reúne as empresas. Os valores de cada origem servem para conferência, sem soma adicional.')+
      (linhas.length?c.table(['Período','Origem','Entradas','Saídas'],linhas):'')+
      (diverge?'<p class="g-warn">Os valores por empresa divergem da carga consolidada. Conferir o escopo na origem.</p>':'')+
      info('Entradas incluem empréstimos e valores a identificar. A receita bruta da DRE considera vendas. As transferências classificadas ficam na passagem ao caixa. A eliminação de operações internas exige os dois lados vinculados.')+
      info('As carteiras chegam reunidas. Sem a empresa de cada título, não há abertura confiável por CNPJ. A posição bancária do ERP precisa de conferência externa.'));
  }
  function equilibrio(c){
    const f=c.f;
    if(f.base!=='caixa')return {motivo:'Falta separar fixas e variáveis',meses:[],excluidos:[]};
    const labels=c.ano||f.labels.length>1?[...f.labels].reverse():Array.from({length:12},(_,i)=>M.deslocar(f.label,-i));
    const meses=[],excluidos=[];
    for(const label of labels){
      const reg=c.records.find(r=>r.label===label),m=precoMes(label);
      const motivo=!reg||!m.dado?'Sem carga':!f.reg||scope(reg)!==scope(f.reg)?'Escopo ou regra diferente':
        m.parcial||reg.qualidade?.ate<F.periodo(label)?.ate?'Mês incompleto':m.semConta?'Mais de 10% sem plano':
        !['1','2'].every(k=>Number.isFinite(reg.cells?.find(r=>r.code===k)?.value))?'Totais incompletos':'';
      if(motivo)excluidos.push([label,motivo]);else meses.push(m);
      if(!c.ano&&f.labels.length===1&&meses.length===3)break;
    }
    const b=precoCalcular(meses,[]);
    const motivo=!b?'Sem mês elegível':b.indice==null?'Sem venda positiva':b.indice<=0?'Sem equilíbrio com a margem atual':'';
    return {b,meses,excluidos,motivo};
  }
  function detalheEquilibrio(c,e){
    const {b,meses,excluidos,motivo}=e;
    const venda=c.f.labels.length>1?b?.vendas:c.f.valores.vendas;
    const gap=b?.pe!=null&&(!c.f.parcial||c.f.labels.length>1)?par(venda,b.pe):null;
    return info('Despesas fixas médias divididas pelo índice de contribuição. O índice divide a soma das margens pela soma das vendas dos mesmos meses.')+
      (motivo?info(motivo):info('Fixas médias de '+fmt(b.fixas)+' por mês e índice de '+c.pct(b.indice*100)+'.'))+
      (gap!=null?info((gap<0?'Faltam ':'Folga de ')+money(Math.abs(gap))+' em relação '+(c.f.labels.length>1?'à venda média dos meses elegíveis.':'às vendas do mês.')):'')+
      (meses.length?c.table(['Mês','Vendas','Contribuição','Fixas'],meses.map(m=>[esc(m.label),fmt(m.dado.vendas),fmt(m.dado.mc),fmt(m.dado.fixas)])):'')+
      (excluidos.length?c.table(['Fora da média','Motivo'],excluidos.map(l=>l.map(esc))):'')+
      info('Elegibilidade para esta média é diferente de fechamento formal.');
  }
  function mudancas(c,p,key){
    const f=c.f;
    if(!p)return info('Escolha um período em Comparar para medir a variação.');
    const d=M.analisar(f,p,key);
    let html=info(periodo(p)+' · '+fmt(d.referencia)+' · '+(d.delta==null?'Sem variação comparável':fmt(d.delta)+' de variação'+(d.horizontal==null?'':' · '+c.pct(d.horizontal))+(d.pontos==null?'':' · '+c.pct(d.pontos).replace('%',' p.p.'))));
    if(d.delta==null||f.base!=='caixa')return html;
    const itens=impactos(f,p,key);
    if(itens.length)html+=c.table(['Maiores impactos','Efeito em R$','Peso em p.p.'],itens.slice(0,3).map(x=>[esc(x.name),fmt(x.delta),c.pct(x.pp).replace('%','')]));
    return html;
  }
  function impactos(f,p,k){
    if(!p||M.comparar(f,p,k).delta==null)return [];
    const base=M.composicao(p,k);
    return M.composicao(f,k).flatMap(x=>{
      const ant=base.find(a=>x.code===a.code&&M.mesmoNome(x,a));
      if(!ant)return [];
      return [{name:x.name,delta:par(x.valor,ant.valor),pp:f.valores.vendas>0&&p.valores.vendas>0?100*(x.valor/f.valores.vendas-ant.valor/p.valores.vendas):null}];
    }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
  }
  function cards(c){
    const {f}=c,v=f.valores,caixa=f.base==='caixa',p=ImpresilkAnalise.referencia(f),e=equilibrio(c);
    if(f.previa)return CompetenciaERP.cards(c);
    const valid=f.mesmoEscopo&&f.cobertura===f.esperados;
    const nota=info((caixa?'Mubisys · Caixa gerencial':'Competência revisada')+' · '+periodo(f)+' · '+f.cobertura+'/'+f.esperados+' meses · '+fmtData(f.atualizadoEm));
    const valor=k=>v[k]!=null?money(v[k]):valid?'Não apurado':'Carga incompleta';
    const prop=k=>v[k]==null?'Sem apuração':v.vendas>0?pct(c,v[k],v.vendas)+' da receita bruta':'Sem base percentual';
    function abrir(k){
      const a=M.composicao(f,k);
      return nota+mudancas(c,p,k)+
        (k!=='vendas'&&v.vendas>0?info('Base de cálculo · '+money(v.vendas)+' de receita bruta.'):'')+
        (k==='resultado'&&caixa?c.table(['Formação','Valor'],[['Margem de contribuição',fmt(v.margemContribuicao)],['− Despesas fixas',fmt(v.fixas)],['+ Receitas financeiras',fmt(v.receitasFinanceiras)],['− Despesas financeiras',fmt(v.despesasFinanceiras)],['Resultado',fmt(v.resultado)],['Outros movimentos',fmt(par(v.variacao,v.resultado))],['Variação de caixa',fmt(v.variacao)]]):'')+
        (k==='pessoal'?info('Componentes classificados como pessoal. Comissões comerciais tratadas como variáveis ficam fora do total. Abertura por conta, sem salários individuais.'):'')+
        (k==='margemContribuicao'&&caixa?info('Receita líquida de '+fmt(v.receitaLiquida)+' menos '+fmt(v.variaveis)+' de custos e despesas variáveis.'):'')+
        (!caixa?info('A abertura segue apenas as rubricas registradas na apuração. '+(f.comp?.fonte||'Sem fonte complementar.')):'')+
        (valid&&a.length?c.table(['Conta','Componente','Parcela'],a.map(x=>['<button type="button" class="g-btn" data-a-conta="'+esc(x.code)+'">'+esc(x.code)+'</button>',esc(x.name),fmt(x.valor)])):'');
    }
    if(!caixa)return [['vendas','Receita bruta'],['resultado','Resultado líquido'],['receitaLiquida','Receita líquida'],['bruto','Resultado bruto'],['ebitda','EBITDA']].map(([k,title])=>({
      title,value:valor(k),sub:k==='vendas'?periodo(f):prop(k),detail:()=>abrir(k),regra:'Apuração informada pelo financeiro. Campos sem valor continuam em aberto.'
    }));
    const peso=pct(c,v.pessoal,v.vendas);
    return [
      {title:caixa?'Receita bruta recebida':'Receita bruta',value:valor('vendas'),sub:periodo(f)+(f.parcial?' · parcial':''),detail:()=>abrir('vendas')},
      {title:caixa?'Resultado gerencial de caixa':v.resultado<0?'Prejuízo líquido':'Lucro líquido',value:valor('resultado'),sub:prop('resultado'),detail:()=>abrir('resultado')},
      {title:'Margem de contribuição',value:valor('margemContribuicao'),sub:caixa?prop('margemContribuicao'):'Falta separar variáveis',detail:()=>abrir('margemContribuicao'),action:caixa?()=>c.go('precos'):null},
      {title:'Ponto de equilíbrio',value:e.b?.pe!=null?money(e.b.pe):'Não apurado',sub:e.motivo||'Por mês · '+e.b.n+(e.b.n===1?' mês elegível':' meses elegíveis'),detail:()=>detalheEquilibrio(c,e),action:caixa?()=>c.go('precos'):null},
      {title:'Custo com pessoal',value:peso==='—'?'Não apurado':peso,sub:v.pessoal!=null?fmt(v.pessoal)+' · '+periodo(f):caixa?'Sem apuração':'Falta separar pessoal',detail:()=>abrir('pessoal')}
    ];
  }
  function dashboard(c){
    const result=cards(c)[1],a=GTesouraria.alerta(c);
    const {pagar:p,receber:r,error}=GOperacao.posicao(c);
    const cardsDash=[...GTesouraria.dashboard(c),...GOperacao.dashboard(c),{...result,title:c.f.previa?'Saldo parcial':'Resultado do período',action:()=>c.go('dre',{modo:'detalhada'})}];
    const tarefas=[];
    if(a&&a.minimo<(a.reserva??0))tarefas.push(['Semana '+a.semana,a.reserva==null?'Saldo projetado negativo':'Saldo abaixo da reserva',a.necessidade??-a.minimo,'Tesouraria','Conferir a semana',()=>c.go('planejamento',{semana:a.semana})]);
    if(p.vencido>0)tarefas.push([data(p.base),'Compromissos vencidos',p.vencido,'Contas a pagar','Revisar vencimentos',()=>c.go('pagar',{faixa:'vencido'})]);
    if(r.vencido>0)tarefas.push([data(r.base),'Recebíveis em atraso',r.vencido,'Cobrança','Priorizar clientes',()=>c.go('receber',{faixa:'vencido'})]);
    if(p.hoje>0)tarefas.push([data(p.base),'Vencem hoje',p.hoje,'Tesouraria','Conferir títulos',()=>c.go('pagar',{faixa:'hoje'})]);
    const ref=ImpresilkAnalise.referencia(c.f);
    const delta=ref?M.comparar(c.f,ref,'margemContribuicao').delta:null;
    if(delta<0)tarefas.push([periodo(c.f),'Queda na margem',-delta,'Controladoria','Investigar a queda',()=>c.go('dre',{modo:'graficos'})]);
    const html=(error?'<p class="g-warn">Falha na atualização das carteiras. Confira a data de cada posição.</p>':'')+
      (tarefas.length?'<section class="g-box"><h2>Prioridades da Direção</h2>'+c.table(['Referência','Motivo','Exposição','Área sugerida','Próxima ação'],tarefas.sort((x,y)=>y[2]-x[2]).slice(0,3).map(t=>[esc(t[0]),esc(t[1]),money(t[2]),esc(t[3]),c.btn(t[4],t[5])]))+'</section>':'')+
      '<h2 class="g-subtitle">Resultado de '+esc(periodo(c.f))+'</h2>';
    return {cards:cardsDash,html};
  }
  function filtros(c){
    const opcoesConta=c.f.cells.filter(a=>a.code.includes('.')).sort((a,b)=>a.code.localeCompare(b.code,'pt-BR',{numeric:true}));
    const escolher=code=>{
      const f=c.f,conta=f.cells.find(a=>a.code===code);
      const select=c.select('Conta ou grupo',[['','Selecione'],...opcoesConta.map(a=>[a.code,a.code+' · '+a.name])],code,escolher);
      if(!conta)return c.drawer('Plano de Contas',select+info('Escolha uma conta para conferir a composição e os lançamentos vinculados.'));
      const m=M.estruturaPlano(f),dest=m.porConta.get(code)||[];
      const ok=f.mesmoEscopo&&f.cobertura===f.esperados&&!m.variadas.has(code)&&conta.value!=null;
      const meses=f.labels.map(l=>{const mes=mensal(c,l),a=mes.cells.find(x=>x.code===code);return [l,a?.name||'Sem registro',a?.value??null,pct(c,a?.value,mes.valores.vendas)]});
      const tabela=[['Período','Conta', 'Valor','% da receita'],...meses];
      const total=ok?conta.value:null;
      const detalhe=[['Seção','Parcela','% da receita'],...dest.map(x=>[DRESimples.LINHAS.find(l=>l.id===x.k)?.nome||({deducoes:'Deduções',fixas:'Despesas fixas',variaveis:'Variáveis'})[x.k]||x.k,x.valor,pct(c,x.valor,f.valores.vendas)])];
      const linhas=[['Impresilk + Universo',periodo(f)],['Plano de contas',code,conta.name],['Total do recorte',total],...tabela,...(ok?[[],...detalhe]:[])];
      const baixas=GOperacao.movimentos(c).itens.filter(e=>e.contaGerencial===code||e.contaGerencial?.startsWith(code+'.'));
      const somadas=M.soma(baixas.map(e=>e.valor));
      c.drawer('Plano de Contas',select+'<div class="g-valor"><strong>'+esc(fmt(total))+'</strong><span>'+esc(code+' · '+conta.name)+'</span></div>'+
        (ok?info(pct(c,total,f.valores.vendas)+' da receita bruta de '+fmt(f.valores.vendas)+'. O valor do grupo já inclui as filhas.'):'<p class="g-warn">Total suspenso. Confira os nomes, as versões e a presença da conta em cada mês.</p>')+
        c.table(tabela[0],meses.map(([l,n,v,p])=>[esc(l),esc(n),fmt(v),esc(p)]))+
        (ok&&dest.length?c.table(detalhe[0],detalhe.slice(1).map(([n,v,p])=>[esc(n),fmt(v),esc(p)])):'')+
        info(baixas.length?baixas.length+' baixas vinculadas · '+fmt(somadas)+(ok&&par(somadas,total)===0?' · confere com o total.':' · cobertura parcial. A composição prevalece.'):'Sem vínculo inequívoco entre esta conta e as baixas. As vendas podem ter rateio por produto.')+
        '<div class="g-tools">'+(baixas.length?c.btn('Abrir baixas',()=>c.go('lancamentos',{conta:code,de:F.periodo(f.labels[0]).de,ate:F.periodo(f.label).ate})): '')+
        c.btn('CSV desta conta',()=>download('conta-'+code+'.csv',M.csv(linhas),'text/csv;charset=utf-8'))+c.btn('Limpar filtro',()=>escolher(''))+'</div>');
    };
    const plano=()=>c.f.base!=='caixa'?c.drawer('Plano de Contas',info('O demonstrativo por competência usa rubricas. A abertura por conta requer a base Caixa.')):c.drawer('Plano de Contas',c.select('Conta ou grupo',[['','Selecione'],...opcoesConta.map(a=>[a.code,a.code+' · '+a.name])],'',escolher)+info('Veja o valor de cada conta e o peso sobre a receita do período. A consulta preserva o total da DRE.')+
      c.btn('Abrir o plano completo',()=>c.go('detalhe'))+
      c.table(['Conta','Descrição','Valor','% receita'],c.f.cells.filter(x=>x.level===2||x.code.split('.').length===2).map(x=>[c.btn(x.code,()=>escolher(x.code)),esc(x.name),fmt(x.value),pct(c,x.value,c.f.valores.vendas)])));
    const opcoes=[['detalhe','Plano de Contas',plano],
      ['orcamento','Centro de Custo',()=>c.drawer('Centro de Custo',info('A categoria está nos compromissos a pagar. Falta a chave do centro de custo nas baixas que compõem a DRE. A consulta abre os títulos da carteira atual.')+c.btn('Filtrar contas a pagar',()=>c.go('pagar')))],
      ['pagar','Conta Bancária',()=>c.drawer('Conta Bancária',info('A fonte informa saldos por banco. A conta efetiva da baixa ainda não está identificada na DRE.')+c.btn('Examinar os saldos',()=>c.go('diario')))],
      ['pessoas','Cliente/Fornecedor',()=>c.drawer('Cliente/Fornecedor',info('A carteira identifica contrapartes. A DRE mensal não contém o vínculo por parcela para recalcular o resultado por cliente ou fornecedor.')+c.btn('Filtrar a carteira atual',()=>c.go('pessoas')))]];
    const inicio=ImpresilkAnalise.inicioIntervalo(),[mes,ano]=c.periodo.split('/');
    const alterar=l=>{ImpresilkAnalise.definirIntervalo(l);c.refresh();};
    const intervalo=!c.ano&&mes!=='Jan'?c.select('Desde',[['','Mês selecionado'],...PT_MON.slice(0,PT_MON.indexOf(mes)).map(x=>[x+'/'+ano,x+'/'+ano])],inicio||'',alterar)+(inicio?c.btn('Limpar intervalo ×',()=>alterar('')):''):'';
    if(c.f.base==='competencia'&&window.CompetenciaERP)return CompetenciaERP.filtros(c,intervalo);
    return '<div class="g-filtros" aria-label="Consultas vinculadas">'+opcoes.map(([ico,label,fn])=>c.btn(label,fn).replace('>'+label,'>'+c.ic(ico)+label)).join('')+intervalo+'</div>';
  }

  function pagina(id,c){
    if(id==='inicio')return dashboard(c);
    const ant=c.f.base==='caixa'?window.AntecipacoesDRE?.painel(c,c.f.itens.map(x=>x.reg)):null;
    return {cards:cards(c),filters:filtros(c),html:ant?.html||''};
  }
  window.GDre={pagina,escopo,equilibrio,impactos,limpar(){window.ImpresilkAnalise?.definirIntervalo(null);}};
})();
