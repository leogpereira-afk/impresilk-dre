/* Prévia independente da apuração salva. Somente os resumos anuais autorizados
   ficam em memória. A leitura nunca modifica os lançamentos ou a configuração. */
var CompetenciaERP=(()=>{
  'use strict';
  const M=DREAnalise;
  const nomes={
    tributos:'Tributos sobre vendas identificados', pessoal:'Pessoal e encargos',
    producao:'Serviços de produção e logística', comerciais:'Comissões e marketing',
    administrativas:'Administração, ocupação e veículos', despesasFinanceiras:'Despesas financeiras'
  };
  const conferencia={
    materiais:'Compras e insumos a apropriar', pendentes:'Títulos sem competência válida',
    conferir:'Classificação a conferir', fora:'Fora do resultado e adiantamentos'
  };
  const baseNome=tipo=>tipo==='fiscal'?'Notas de vendas e serviços':'O.S. entregues após descontos';
  const linhas=tipo=>[['vendas',baseNome(tipo),1],...Object.entries(nomes).map(([id,t])=>[id,t,-1]),
    ['gastos','Total de gastos identificados',0],['saldoParcial','Saldo parcial antes de estoques e ajustes',1],
    ...Object.entries(conferencia).map(([id,t])=>[id,t,0])];
  const chave=label=>{
    const [m,a]=label.split('/');
    return a+'-'+String(M.MESES.indexOf(m)+1).padStart(2,'0');
  };
  const mesFim=mes=>new Date(Date.UTC(+mes.slice(0,4),+mes.slice(5),0)).toISOString().slice(0,10);
  function destino({codigo,pendente,nome}){
    if(pendente)return 'pendentes';
    const n=M.normal(nome),c=codigo;
    const {linha,conferir}=DRESimples.classificar(c,()=>nome);
    if(/^2\.1\.5(\.|$)/.test(c)||/\badiantamento\b|fatura de cartao/.test(n))return 'fora';
    if(['investimentos','dividas','socios','transferencias'].includes(linha))return 'fora';
    if(/^2\.2\.2(\.|$)/.test(c))return /comissao/.test(n)?'comerciais':'pessoal';
    if(/^2\.2\.6\./.test(c)&&!/devoluc/.test(n))return 'conferir';
    if(conferir&&!/fgts/.test(n))return 'conferir';
    if(['das','impostosVendas'].includes(linha))return 'tributos';
    if(['pessoal','despesasFinanceiras'].includes(linha))return linha;
    if(['administrativas','ocupacao','veiculos','taxas'].includes(linha))return 'administrativas';
    if(linha==='marketing'||(linha==='variaveis'&&/comiss/.test(n)))return 'comerciais';
    if(linha==='variaveis'){
      if(/^2\.(10|11)(\.|$)/.test(c))return 'producao';
      if(/^2\.(6|12|4\.2)(\.|$)/.test(c))return 'materiais';
    }
    return 'conferir';
  }
  function montar(label,dados,tipo){
    const mes=chave(label),fim=mesFim(mes);
    const receita=dados?.[tipo],g=dados?.gastos;
    const conta=g?.mes===mes&&g.desde<=mes+'-01'&&g.ate>=mes+'-01'&&g.linhas?.length>0;
    const valores={vendas:M.numero(receita?.valor)},grupos={},qtd={};
    const gruposGasto=[...Object.keys(nomes),...Object.keys(conferencia)];
    for(const k of gruposGasto){valores[k]=null;grupos[k]=[];qtd[k]=0;}
    if(tipo==='fiscal'&&receita)grupos.vendas=[['producao','Produção própria'],['revenda','Revenda'],['servicos','Serviços']]
      .map(([id,name])=>({id,name,code:'',valor:receita[id]}));
    if(conta){
      const somas=Object.fromEntries(gruposGasto.map(k=>[k,0]));
      for(const item of g.linhas){
        const k=destino(item),code=item.codigo;
        somas[k]+=item.centavos;qtd[k]+=item.n;
        grupos[k].push({code,name:item.nome,id:JSON.stringify([code,item.origem,item.nome]),
          origem:item.origem,n:item.n,valor:item.centavos/100});
      }
      for(const k of gruposGasto)valores[k]=somas[k]/100;
    }
    valores.gastos=M.soma(Object.keys(nomes).map(k=>valores[k]));
    const ateG=conta?[g.ate,fim].sort()[0]:null;
    const mesmoCorte=!!ateG&&receita?.ate===ateG;
    valores.saldoParcial=mesmoCorte&&valores.gastos!=null&&valores.vendas!=null?
      M.soma([valores.vendas,-valores.gastos]):null;
    const corte=[receita?.ate,ateG].filter(Boolean).sort()[0]||null;
    const em=[receita?.em,g?.em].filter(Boolean).sort()[0]||null;
    return {label,company:'Impresilk + Universo',fonte:baseNome(tipo),tipo,previa:true,
      presente:!!(receita||conta||dados?.fiscal||dados?.entregas),parcial:!mesmoCorte||corte!==fim,
      corte,ateG,revisadoEm:em,estado:'previa',grupos,qtd,gerencial:valores,dados};
  }
  const cache=new Map();
  let escolha=null;
  function limpar(){cache.clear();escolha=null;}
  const obter=label=>cache.get(label.split('/')[1])?.meses?.[chave(label)];
  const disponivel=l=>{const d=obter(l);return !!(d?.fiscal||d?.entregas||d?.gastos);};
  const revisada=l=>state.cfg?.demonstrativosCompetencia?.meses?.[l.replace('/','_')];
  function modo(){
    if(escolha)return escolha;
    if(revisada(state.periodo))return 'revisada';
    const d=obter(state.periodo);
    return !d?.entregas&&d?.fiscal?'fiscal':'entregas';
  }
  function resolver(){
    if(dreUI.base!=='competencia'||!['inicio','dre'].includes(state.view))return null;
    const tipo=modo();
    return tipo==='revisada'?null:label=>montar(label,obter(label),tipo);
  }
  function carregar(refresh){
    if(!state.D||dreUI.base!=='competencia'||!['inicio','dre'].includes(state.view))return;
    const ano=state.periodo.split('/')[1];
    const comparar=telaNoAno()?anoComparado():state.comparar?.split('/')[1];
    const anos=new Set([ano,String(comparar||+ano-1)]);
    if(comparar&&+comparar!==+ano)anos.add(String(+comparar-1));
    for(const a of anos){
      if(!/^\d{4}$/.test(a))continue;
      const old=cache.get(a);
      if(old&&(old.loading||Date.now()-old.time<300000))continue;
      const entry={loading:true,meses:old?.meses};cache.set(a,entry);
      Promise.resolve().then(()=>api('competenciaFontes',{ano:+a})).then(r=>{
        if(!r?.ok||r.versao!==1||!r.meses)throw Error('Sem resposta válida');
        entry.meses=r.meses;
      }).catch(()=>{entry.error=true;entry.meses=null;}).finally(()=>{
        if(cache.get(a)!==entry)return;
        entry.loading=false;entry.time=Date.now();
        if(state.D&&dreUI.base==='competencia'&&['inicio','dre'].includes(state.view))refresh();
      });
    }
  }
  const fmt=v=>v==null?'—':money(v);
  const data=v=>v?v.slice(0,10).split('-').reverse().join('/'):'—';
  function detalhar(f,k){
    const rows=M.internas(f);
    const itens=k==='gastos'||k==='saldoParcial'?Object.entries(nomes).map(([id,name])=>({name,valor:f.valores[id]})):rows[k]||[];
    if(k==='saldoParcial')itens.unshift({name:baseNome(f.previa),valor:f.valores.vendas});
    const descricao=k==='vendas'?baseNome(f.previa)+(f.previa==='entregas'?'. Confira o escopo por empresa no PCP.':'. As entregas do PCP ficam separadas.'):k==='saldoParcial'?'Referência de receita menos os gastos identificados. Estoques, CMV, ajustes e títulos pendentes ainda precisam de revisão.':
      k in conferencia?'Fora do cálculo do saldo parcial. Verifique a classificação e a competência no Mubisys.':'Valores por competência informada. As contas mostram apenas as parcelas deste grupo.';
    return '<p>'+esc(descricao)+'</p><div class="ce-lista">'+itens.map(i=>'<div><span>'+esc((i.code?i.code+' · ':'')+i.name+(i.n?' · '+i.n+(i.n===1?' título':' títulos'):''))+'</span><b>'+esc(fmt(i.valor))+'</b></div>').join('')+'</div>';
  }
  function cards(c){
    const {f}=c,v=f.valores;
    const somaFonte=(key,attr)=>M.soma(f.itens.map(i=>i.comp?.dados?.[key]?.[attr]));
    const recebido=somaFonte('entregas','valor'),fiscal=somaFonte('fiscal','valor');
    const percentual=k=>v[k]!=null&&v.vendas>0?c.pct(M.participacao(v[k],v.vendas))+' da referência':'Verificar cobertura';
    const fonte=(k,t,n)=>{
      const quantidade=somaFonte(k,'quantidade');
      const regra=k==='entregas'?'Valores líquidos de descontos pela data da entrega no PCP. O CNPJ de cada O.S. não consta da carga.':'Produção própria, revenda e serviços das duas empresas. Outras operações ficam separadas. Confira notas pendentes de classificação.';
      return {title:t,value:fmt(n),sub:(quantidade==null?'Sem carga':quantidade+(k==='entregas'?' O.S.':' notas'))+(f.previa===k?' · referência':' · conferência'),regra,
        detail:()=>c.table(['Mês','Até','Quantidade','Referência'],f.itens.map(i=>{const r=i.comp?.dados?.[k];return [esc(i.label),data(r?.ate),r?.quantidade??'—',fmt(r?.valor)];}))+ '<p>'+esc(regra)+'</p>'};
    };
    const gasto=(k,title,sub,regra)=>({title,value:fmt(v[k]),sub,regra,detail:()=>detalhar(f,k)});
    return [fonte('entregas','O.S. entregues',recebido),
      gasto('saldoParcial','Saldo parcial',v.saldoParcial==null?'Conferir fontes e cortes':'Antes de estoques e ajustes','Referência menos gastos identificados. Não representa lucro líquido.'),
      fonte('fiscal','Notas de vendas e serviços',fiscal),
      gasto('gastos','Gastos identificados',percentual('gastos'),'Só os títulos com competência válida e classificação operacional ou financeira identificada.'),
      gasto('pendentes','Sem competência',v.pendentes==null?'Sem carga de títulos':f.itens.reduce((s,i)=>s+i.comp.qtd.pendentes,0)+' títulos · fora do cálculo','Separados pelo mês da despesa ou, na ausência, do vencimento. Não são apropriados automaticamente.')];
  }
  function filtros(c,intervalo=''){
    const {f}=c,mes=state.periodo,ano=mes.split('/')[1],e=cache.get(ano),tipo=modo();
    const manual=tipo==='revisada',d=obter(mes),salva=revisada(mes);
    const trocar=t=>{escolha=t;c.refresh();};
    const seletor=c.select('Exibir',[['entregas','Prévia gerencial · entregas'],['fiscal','Prévia gerencial · notas fiscais'],['revisada','Apuração do financeiro']],tipo,trocar);
    const atualizar=state.copiaPrivada?'':c.btn('Atualizar fontes',()=>{cache.clear();c.refresh();});
    let editar='';
    if(state.permissoes?.admin){
      editar=c.btn((salva?'Revisar ':'Preencher ')+mes,()=>abrirCompetencia(mes),'g-primary');
      if(!salva&&tipo==='fiscal'&&d?.fiscal){
        editar+=c.btn('Revisar com valores das notas',()=>abrirCompetencia(mes,'',{
          valores:{produtos:d.fiscal.produtos,servicos:d.fiscal.servicos},
          fonte:'Fiscal de Impresilk + Universo até '+data(d.fiscal.ate),
          notas:'Conferir reconhecimento, produtos, serviços, devoluções e ajustes. As entregas do PCP não foram somadas.'
        }));
      }
    }
    const aviso=manual?(f.cobertura?'Apuração registrada pelo financeiro. Confira a situação do período.':'Nenhuma apuração salva neste período. Selecione uma prévia para conferir as fontes.'):
      !e||e.loading?'Consultando PCP, fiscal e títulos do Mubisys…':e.error?'Não foi possível consultar as fontes. Tente atualizar ou abra a apuração do financeiro.':
      !f.cobertura?'Sem carga para o período. Confira as fontes antes de preencher a apuração.':
      !f.itens.every(i=>i.comp.ateG)?'Aguardando a coleta dos títulos por competência. Gastos e saldo ficam em aberto.':
      f.valores.saldoParcial==null?'Cobertura incompleta ou datas de corte diferentes. Saldo suspenso até a conferência.':
      'O saldo ainda não inclui o CMV, os ajustes de estoque e as pendências.';
    const detalhe=manual?'':'<details class="ce-fontes"><summary>Conferir fontes, datas e pendências</summary>'+
      c.table(['Mês','PCP até','Fiscal até','Notas a revisar','Gastos até','Sem competência','A classificar'],f.itens.map(i=>{
        const a=i.comp;return [esc(i.label),data(a.dados?.entregas?.ate),data(a.dados?.fiscal?.ate),a.dados?.fiscal?.revisar??'—',data(a.ateG),fmt(i.valores.pendentes),fmt(i.valores.conferir)];
      }))+'<p>O PCP registra entregas após descontos, sem CNPJ por O.S. O fiscal reúne produção, revenda e serviços das duas empresas. As bases podem ter datas e escopos diferentes.</p>'+
      '<p>O Mubisys fornece títulos que compõem a DRE, consultados por emissão e vencimento e contados uma vez por empresa, título e parcela. A prévia usa o mês de competência informado. Compras aguardam apropriação pelo estoque.</p>'+
      [...new Set(f.itens.flatMap(i=>i.comp.dados?.avisos||[]))].map(a=>'<p>'+esc(a)+'</p>').join('')+'</details>';
    return '<div class="ce-opcoes"><div class="g-filtros">'+seletor+intervalo+atualizar+editar+'</div><div class="ce-status"><span role="status">'+esc(aviso)+'</span>'+detalhe+'</div></div>';
  }
  return {limpar,carregar,montar,disponivel,linhas,baseNome,nomes,destino,resolver,cards,filtros,detalhar,aposSalvar(){escolha=null;}};
})();
