/* Dados GD independentes da DRE. Arquivos abertos na sessão, sem gravação no ERP. */
var CemigUI=(()=>{
  'use strict';
  const M=CemigModelo, meses=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const rot=m=>m?meses[+m.slice(5)-1]+'/'+m.slice(0,4):'—';
  const num=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:d}):'—';
  const kwh=n=>Number.isFinite(n)?num(n)+' kWh':'—';
  const pct=n=>n==null?'—':num(n,5)+'%';
  const soma=(a,k)=>M.somar(a,k);
  let aba='visao',escala='kwh',mesFatura='',ucFatura='',usinaAnterior='';
  let portal=null,dados=[],nomes={},mes='',filtro='',tela='painel',alteracoes={},aviso='',corte=0,versao=0,pasta=null,timer=null,ocupado=false;
  const autorizada=()=>!!state.D&&(state.copiaPrivada&&location.protocol==='file:'||!!state.permissoes?.admin&&AUTH.temCracha());
  let consultadoEm=0,importado=false;
  let consulta='',sessao='',medicoes=[],investimentos={},historicoConsumo=[];
  const usina=x=>nomes.usinas?.[x]||'Usina •'+x;
  const conta=x=>(nomes.contas?.[x]||'Conta')+' · '+x;
  const paleta=['#3556ce','#008777','#9b62ca','#c87d11','#4283bc'];
  const cor=id=>paleta[M.usinas(dados).indexOf(id)%paleta.length];
  const ponto=id=>'<i class="cg-ponto" style="background:'+cor(id)+'"></i>';
  const titulo=(id)=>ponto(id)+esc(usina(id));
  const svg=(d)=>'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  const icones=['M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0','M3 10 12 3l9 7v11H3ZM13 9l-4 5h5l-3 4','M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4','M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8m-8 4h6'];
  function limpar(){
    aba='visao';escala='kwh';mesFatura=ucFatura=usinaAnterior='';
    consultadoEm=0;importado=false;consulta=sessao='';medicoes=[];investimentos={};historicoConsumo=[];
    versao++;dados=[];nomes={};portal=null;mes=filtro=aviso='';corte=0;tela='painel';alteracoes={};pasta=null;ocupado=false;
    clearInterval(timer);timer=null;
  }
  function iniciar(){
    if(!state.copiaPrivada&&sessao&&sessao!==AUTH.cracha())limpar();
    if(dados.length||!state.copiaPrivada||!autorizada())return;
    const fonte=window.CemigPrivada;
    if(fonte?.lotes?.length){
      dados=fonte.lotes;nomes=fonte.nomes;portal=fonte.portal;corte=fonte.corte;mes=M.ultimo(dados);medicoes=fonte.medicoes||[];
      investimentos=fonte.investimentos||{};
      historicoConsumo=fonte.historicoConsumo||[];
    }
  }
  // A posição privada fica apenas na memória desta sessão. O servidor
  // confere titularidade e permissão antes de entregar o extrato.
  async function consultar(){
    if(state.copiaPrivada||!autorizada()||consulta||dados.length)return;
    const marca=versao,token=AUTH.cracha();
    sessao=token;consulta='lendo';
    let r;
    try{r=await apiFn('dre-cemig','extratos',{},20000);}catch{}
    if(versao!==marca)return;
    if(!autorizada()||token!==AUTH.cracha()){limpar();return;}
    const f=r?.fonte;
    if(r?.ok&&Array.isArray(f?.lotes)&&f.lotes.length&&f.nomes){
      dados=f.lotes;nomes=f.nomes;portal=f.portal;corte=f.corte;mes=M.ultimo(dados);medicoes=f.medicoes||[];
      investimentos=f.investimentos||{};
      historicoConsumo=f.historicoConsumo||[];
      consulta='pronto';consultadoEm=Date.now();
    }else{
      consulta='falha';
      aviso=r?.restrito?'O histórico privado está disponível apenas para o titular autorizado.':
        r?.semSessao?'Entre novamente para consultar os extratos.':'Não foi possível carregar o histórico de energia. Tente novamente ou abra seus extratos.';
    }
    redesenhar();
  }
  function periodo(){return M.periodo(dados,mes,filtro);}
  const escolher=(v,id)=>v===id?' selected':'';
  function carregar(){
    return '<input id="cgArquivo" type="file" accept=".xlsx" multiple hidden><button data-cg="arquivo" class="cg-btn">'+svg('M4 15v5h16v-5M12 16V3m-5 5 5-5 5 5')+' Importar extratos</button>';
  }
  function topo(){
    if(aba==='faturas'&&tela==='painel')return cabecalhoContas();
    const lista=M.meses(dados).reverse(),usinas=M.usinas(dados);
    return '<div class="cg-topo"><div class="cg-grupo"><label>Ciclo<select id="cgMes">'+lista.map(m=>'<option value="'+m+'"'+escolher(m,mes)+'>'+rot(m)+(M.periodo(dados,m).completo?'':' · parcial')+'</option>').join('')+'</select></label>'+
      (tela==='painel'?'<label>Usina<select id="cgUsina"><option value="">Todas as usinas</option>'+usinas.map(id=>'<option value="'+id+'"'+escolher(filtro,id)+'>'+esc(usina(id))+' · '+id+'</option>').join('')+'</select></label>':'<span>Simulação conjunta · '+usinas.length+' usinas</span>')+'</div>'+
      '<div class="cg-grupo">'+carregar()+'<button class="cg-btn cg-acao" data-cg="'+(tela==='painel'?'simular':'painel')+'">'+(tela==='painel'?svg(icones[2])+' Simular rateio':'← Voltar à geração')+'</button></div></div>';
  }
  const link='<a href="https://atende.cemig.com.br/" target="_blank" rel="noopener noreferrer">Cemig Atende ↗</a>';
  function fontes(){
    return '<details class="cg-caixa cg-info"><summary>Fontes e atualização'+(pasta?' · pasta conectada':'')+'</summary><p>Baixe a consulta de saldo GD de cada geradora no '+link+' e abra os arquivos Consulta_Saldo_GD em Excel. A leitura confere o rateio por ciclo e ignora relatórios repetidos ou exclusivos de recebedoras.</p>'+
      '<p>A coluna Geração do extrato GD mede o que foi injetado na rede. O total produzido pelas placas requer a medição dos inversores. Transferido é a energia destinada às outras contas. Saldo é o crédito informado no fim do ciclo. Leituras e compensações das recebedoras podem fechar depois da geradora.</p>'+
      '<p>A consulta semanal às segundas-feiras depende da sessão ativa no Cemig Atende. A rotina também confere os PDFs compatíveis da pasta privada de contas. A aba Faturas usa a referência da cobrança. O extrato de energia pode ter outro ciclo de leitura.</p>'+
      '<p>O histórico mostra a última consulta disponível. Arquivos importados e simulações ficam nesta sessão. Nenhuma alteração é enviada à Cemig.</p>'+
      (typeof showDirectoryPicker==='function'?'<button class="cg-btn" data-cg="pasta">'+(pasta?'Desconectar pasta':'Acompanhar pasta de extratos')+'</button><p>Escolha uma pasta dedicada. A cada 5 minutos, com esta seção aberta, ele procura novos extratos GD nessa pasta.</p>':'')+
      '<a target="_blank" rel="noopener noreferrer" href="https://portal.cemig.com.br/wp-content/uploads/2025/02/cartilha-faturamento-gd.pdf#page=17">Regras de distribuição da Cemig ↗</a></details>';
  }
  const dinheiro=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const dataPT=v=>v.split('-').reverse().join('/');
  const tempo=n=>n===null||n===undefined?'Sem base':n===Infinity?'Estável':n===0?'Sem reserva':n<1?(n*30<1?'< 1 dia':Math.round(n*30)+(Math.round(n*30)===1?' dia':' dias')):n>60?'> 60 meses':num(n,1)+(Math.round(n*10)===10?' mês':' meses');
  const unidade=id=>nomes.usinas?.[id]?usina(id)+' · '+id:conta(id);
  function etiqueta(r){
    if(r.fatura)return 'Fatura de '+rot(r.mes);
    if(r.conflito)return 'Divergência no extrato';
    if(r.saldo==null)return 'Aguardando leitura';
    return 'Saldo de '+rot(r.mes)+(r.provisorio?' · parcial':r.pendente?' · última leitura':'');
  }
  function tarjeta(r){
    const {uc,saldo,pendente,provisorio,consumo,entrada,ritmo,sem,com}=r;
    const risco=r.conflito||com==null?'neutro':com<1?'critico':com<3?'atencao':'ok';
    const notas=[
      r.conflito?'Os extratos divergem. Confira a medição antes de alterar o rateio.':'',
      provisorio?'O saldo já aparece no extrato, mas o consumo ainda está pendente. Último saldo com leitura de consumo em '+rot(r.mesUltimo)+' · '+kwh(r.ultimo)+'.':
      pendente&&!r.conflito?'O consumo de '+rot(mes)+' ainda não aparece no extrato GD. A estimativa parte do último saldo com consumo informado.':'',
      r.inicio?'Consumo médio de '+rot(r.inicio)+' a '+rot(r.fim)+' · '+kwh(consumo)+'/mês.':'Sem três leituras de consumo consecutivas recentes.',
      entrada!==null?(r.usina?'Geração média após transferências':'Crédito mensal estimado')+' · '+kwh(entrada)+'.':'',
      r.usina&&r.demanda!=null?'Compensação média na usina · '+kwh(r.demanda)+'/mês.':'',
      r.expirar>0?'Próxima parcela a expirar · '+kwh(r.expirar)+' em '+rot(r.vencimento)+'.':''
    ].filter(Boolean).join(' ');
    const fat=portal?.faturas?.filter(f=>f.uc===uc&&f.mes<=mes).sort((a,b)=>b.mes.localeCompare(a.mes))[0];
    const valores=r.hist.map(l=>[rot(l.mes),l.consumo?num(l.consumo):'—',num(r.usina?l.geracao:l.recebido),l.consumo?num(l.compensacao):'—',l.conflito||(!l.consumo&&!l.saldo&&!r.usina)?'—':num(l.saldo)+(l.mes===mes&&provisorio?'*':'')]);
    return '<section class="cg-caixa cg-reserva" data-uc="'+uc+'" data-risco="'+risco+'">'+
      '<div class="cg-linha"><h3>'+(r.usina?ponto(uc):'')+esc(unidade(uc))+'</h3><span>'+(r.usina?'Usina':'Conta')+'</span></div>'+
      '<div class="cg-estoque"><strong>'+num(saldo)+(saldo==null?'':' <small>kWh</small>')+'</strong><span>'+etiqueta(r)+'</span></div>'+
      '<div class="cg-cobertura"><div>Sem reposição<b>'+tempo(sem)+'</b></div><div>'+(r.usina?'Com geração':'Com o rateio')+'<b>'+tempo(com)+'</b></div></div>'+
      '<div class="cg-ritmo">'+(ritmo==null?'Histórico insuficiente':ritmo===0?'Geração cobre a compensação':ritmo<0?'Sobra estimada de '+kwh(-ritmo)+'/mês':(saldo===0?'Demanda sem cobertura de ':'Uso da reserva de ')+kwh(ritmo)+'/mês')+'</div>'+
      (r.expirar>0?'<div class="cg-venc">Expiram '+kwh(r.expirar)+' em '+rot(r.vencimento)+'</div>':'<div class="cg-venc">Sem parcela a expirar informada</div>')+
      '<details><summary>Histórico e cálculo</summary><p>'+esc(notas)+'</p>'+
      (fat?'<p>Fatura de '+rot(fat.mes)+' · <b>'+dinheiro(fat.valor)+'</b> · '+esc(fat.status)+(fat.vencimento?' · Vencimento em '+dataPT(fat.vencimento):'')+'</p>':'')+
      tabela('Histórico por instalação em kWh',['Ciclo','Consumo',r.usina?'Injeção':'Crédito','Compensado','Saldo'],valores)+
      '<p>Valores em kWh. O traço indica ausência de leitura confirmada.'+(provisorio?' * Saldo parcial.':'')+'</p></details></section>';
  }
  function saldos(p){
    const mapa=M.reservas(dados,mes,null,portal);
    const lista=p.contas.map(c=>mapa[c.uc]).filter(Boolean).sort((a,b)=>(a.com??Infinity)-(b.com??Infinity));
    const geradoras=p.ids.map(x=>mapa[x]).filter(Boolean);
    const curto=lista.filter(r=>r.com!=null&&r.com<1);
    return '<section class="cg-saldos"><div class="cg-linha"><h2>Saldo e duração por instalação</h2><span>'+rot(mes)+' · projeção em kWh</span></div>'+
      (curto.length?'<div class="cg-radar"><b>Reserva abaixo de um mês</b> '+curto.map(r=>esc(conta(r.uc))+' · '+tempo(r.com).toLowerCase()).join(' &nbsp; / &nbsp; ')+'</div>':'')+
      (lista.some(r=>r.pendente)?'<p>Consumo pendente no extrato GD de '+rot(mes)+'. Veja a data junto ao saldo. Os zeros sem leitura não substituem o último saldo conhecido.</p>':'')+
      (filtro?'<p>A duração considera todas as fontes que abastecem a conta, mesmo com o filtro de usina.</p>':'')+
      '<div class="cg-grade">'+[...lista,...geradoras].map(tarjeta).join('')+'</div>'+
      '<details class="cg-metodo"><summary>Como estimamos o tempo de reserva</summary>'+
      '<p><b>Sem reposição</b> divide o saldo pelo consumo médio das três últimas leituras consecutivas. Usamos o consumo medido como referência conservadora. O total compensável pode ser menor.</p>'+
      '<p><b>Com o rateio</b> desconta do consumo médio os créditos previstos pelas cotas selecionadas, usando o excedente médio das usinas de '+rot(M.ant(mes,2))+' a '+rot(mes)+'. Para a geradora, comparamos a compensação local com a geração que fica após as transferências. Estável indica que o ritmo médio não reduz a reserva.</p>'+
      '<p>Um mês equivale a 30 dias na projeção. Nas contas com fatura detalhada, descontamos o mínimo da ligação para a projeção com rateio e consideramos um ciclo de espera. A duração começa no saldo projetado e pode mudar com geração, consumo, vencimentos e datas de leitura. A parcela a expirar é apenas a próxima informada. O crédito destinado e a compensação da fatura podem ocorrer em ciclos distintos. Cada saldo é contado uma vez.</p></details></section>';
  }
  const brl=v=>Number.isFinite(v)?dinheiro(v):'—';
  const cicloConta=()=>mesFatura||mes;
  const contas=(m=cicloConta(),id=ucFatura)=>M.contasMensais(portal,m,id);
  const sequenciaFaturas=()=>[...new Set([mes,...(portal?.faturas||[]).map(f=>f.mes)])].sort().reverse();
  function cabecalhoContas(){
    const opcoes=sequenciaFaturas().map(m=>'<option value="'+esc(m)+'"'+escolher(m,cicloConta())+'>'+rot(m)+'</option>').join('');
    const ucs=contas(cicloConta(),'').ucs;
    return '<div class="cg-topo"><div class="cg-grupo"><label>Referência<select id="cgRef">'+opcoes+'</select></label>'+
      '<label>Conta<select id="cgUC"><option value="">Todas as ativas</option>'+ucs.map(id=>'<option value="'+esc(id)+'"'+escolher(id,ucFatura)+'>'+esc(unidade(id))+'</option>').join('')+'</select></label></div>'+
      '<button class="cg-btn" data-cg="faturasCSV">'+svg('M4 15v5h16v-5M12 3v13m-5-5 5 5 5-5')+' Faturas do ano · CSV</button></div>';
  }
  function baixarFaturas(){
    const r=contas(),dec=v=>Number.isFinite(v)?String(v).replace('.',','):'';
    const texto=v=>'"'+String(v??'').replace(/^[\s=+@-]+/,'').replaceAll('"','""')+'"';
    const linhas=[['Referência','Instalação','Valor (R$)','Pago confirmado (R$)','Situação','Vencimento','Consumo (kWh)','Origem','Consulta']];
    for(const m of r.ano)for(const f of m.linhas)linhas.push([m.mes,texto(unidade(f.uc)),dec(f.valor),f.status==='Pago'?dec(f.valor):'',texto(f.status),f.vencimento||'',dec(f.consumo),texto(f.origem||'Portal'),f.consulta||'']);
    download('Cemig-contas-'+cicloConta().slice(0,4)+'.csv','\uFEFF'+linhas.map(l=>l.join(';')).join('\r\n'),'text/csv;charset=utf-8');
  }
  const iconesFatura=[icones[3],'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9ZM8 12l3 3 5-6',
    'M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5M4 14a8 8 0 0 0 14 4l3-3m0 5v-5h-5',
    'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9ZM12 7v5l3 2'];
  function blocos(itens,simbolos=icones){
    return '<div class="cg-cards">'+itens.map(([t,v,nota,alvo],i)=>{
      const tag=alvo?'button':'div';
      return '<'+tag+' class="cg-caixa cg-card"'+(alvo?' data-ir="'+alvo+'"':'')+'><span><i>'+svg(simbolos[i])+'</i>'+t+'</span>'+
        '<strong>'+v+'</strong><small>'+nota+'</small></'+tag+'>';
    }).join('')+'</div>';
  }
  function historicoContas(r){
    const max=Math.max(1,...r.ano.map(m=>m.total||0)),ano=cicloConta().slice(0,4);
    const ativas=r.ano.filter(m=>m.total!=null);
    if(!ativas.length)return '';
    const parciais=ativas.filter(m=>m.linhas.length<r.ucs.length).map(m=>meses[+m.mes.slice(5)-1]);
    const porMes=ativas.map(m=>['<button class="cg-link" data-fatura="'+m.mes+'">'+rot(m.mes)+'</button>',
      brl(m.total),'<b>'+brl(m.pago)+'</b>',brl(m.automatico),brl(m.outros),m.linhas.length+' de '+r.ucs.length]);
    const legenda=[['pago','Pago'],['automatico','Débito automático'],['outros','Outras situações']];
    const barras=r.ano.map((m,i)=>{
      const msg=rot(m.mes)+(m.total==null?' · sem fatura':' · '+brl(m.total)+' · pago '+brl(m.pago)+' · '+m.linhas.length+' de '+r.ucs.length+' contas');
      return '<button data-fatura="'+m.mes+'" aria-pressed="'+(m.mes===r.atual.mes)+'" title="'+esc(msg)+'" aria-label="'+esc(msg)+'"'+(m.total==null?' disabled':'')+'>'+
        '<small>'+brl(m.total).replace(/^R\$\s*/,'')+'</small><span>'+(m.total===0?'<b>0</b>':legenda.map(([k])=>'<i class="cg-'+k+'" style="height:'+100*(m[k]||0)/max+'%"></i>').join(''))+'</span>'+meses[i]+'</button>';
    }).join('');
    const historico=r.ucs.map(id=>{
      const fs=r.ano.map(m=>m.linhas.find(f=>f.uc===id));
      return [esc(unidade(id)),...fs.map(f=>brl(f?.valor)),fs.some(Boolean)?dinheiro(soma(fs.filter(Boolean),'valor')):'—'];
    });
    for(const [k,label] of [['total','Cobrado'],...legenda])historico.push(['<b>'+label+'</b>',...r.ano.map(m=>'<b>'+brl(m[k])+'</b>'),'<b>'+brl(soma(ativas,k))+'</b>']);
    return '<section class="cg-caixa cg-faturas"><div class="cg-linha"><h2>Contas de '+ano+' em reais</h2><span>'+ativas.reduce((s,a)=>s+a.linhas.length,0)+' faturas · '+brl(soma(ativas,'total'))+' cobrados</span></div>'+
      '<div class="cg-legenda">'+legenda.map(([k,label])=>'<span><i class="cg-ponto cg-'+k+'"></i>'+label+' <b>'+brl(soma(ativas,k))+'</b></span>').join('')+'</div>'+
      '<div class="cg-colunas">'+barras+'</div><p>Selecione o mês para consultar as contas. O traço indica mês sem documento. '+
      (parciais.length?'Meses com cobertura parcial · <b>'+parciais.join(', ')+'</b>. ':'')+'Os totais incluem somente as faturas disponíveis.</p>'+
      '<details class="cg-metodo cg-pagamentos"><summary>Quanto foi cobrado e pago em cada mês</summary>'+
      tabela('Total por referência',['Mês','Cobrado','Pago','Débito automático','Outros','Contas'],porMes)+'</details>'+
      '<details class="cg-metodo"><summary>Valores por instalação e mês</summary>'+tabela('Histórico das faturas em reais',['Instalação',...meses,'Ano'],historico)+'</details></section>';
  }
  function faturas(){
    if(!portal?.faturas?.length)return '<section class="cg-caixa"><h2>Faturas da Cemig</h2><p>Sem contas importadas para esta consulta. O consumo no extrato GD não informa o valor pago.</p></section>';
    const r=contas(),a=r.atual,linhas=a.linhas;
    const cobertura=linhas.length+' de '+r.ucs.length+' contas';
    const tipo=s=>linhas.filter(l=>l.status===s).length;
    const pagos=tipo('Pago'),deb=tipo('Débito automático');
    const geradoras=linhas.filter(l=>nomes.usinas?.[l.uc]);
    const card=blocos([
      ['Cobrado no mês',brl(a.total),cobertura+(linhas.length<r.ucs.length?' · parcial':'')],
      ['Pago confirmado',brl(a.pago),pagos?pagos+' com baixa':'Sem baixa confirmada'],
      ['Débito automático',brl(a.automatico),deb?deb+' sem baixa':'Nenhuma indicação'],
      ['Outras situações',brl(a.outros),linhas.length-deb-pagos+' a conferir ou isentas']
    ],iconesFatura);
    const tabelaMes=r.ucs.map(id=>{
      const f=linhas.find(l=>l.uc===id);
      const nome=esc(unidade(id));
      if(!f)return [nome,'—','—','<span class="cg-menos">Sem fatura</span>','—','—','—'];
      const classe=f.status==='Pago'?'cg-mais':f.status==='Débito automático'?'cg-azul':'cg-menos';
      return [nome,'<b>'+brl(f.valor)+'</b>',f.status==='Pago'?brl(f.valor):'—','<span class="'+classe+'">'+esc(f.status)+'</span>',f.vencimento?dataPT(f.vencimento):'—',num(f.consumo),esc(f.origem||'Portal')];
    });
    const pendentes=r.ucs.filter(id=>!linhas.some(f=>f.uc===id));
    const aviso=pendentes.map(id=>{
      const ant=portal.faturas.filter(f=>f.uc===id&&f.mes<a.mes).map(f=>f.mes).sort().at(-1);
      return esc(unidade(id))+' sem fatura em '+rot(a.mes)+(ant?' · última anterior em '+rot(ant):'')+'.';
    });
    const inativas=(portal.encerrados||[]).flatMap(id=>contas(a.mes,id).ano.flatMap(m=>m.linhas));
    const maior=linhas.slice().sort((x,y)=>y.valor-x.valor)[0];
    const destaque=linhas.length>1&&a.total>0?'<p class="cg-destaque"><b>'+esc(unidade(maior.uc))+'</b> tem a maior fatura do mês. São <b>'+brl(maior.valor)+'</b>, ou <b>'+num(100*maior.valor/a.total)+'%</b> do total disponível.</p>':'';
    const origem=portal.consulta?'Última consulta ao portal em '+dataPT(portal.consulta):'Consulta sem data';
    return card+'<section class="cg-caixa cg-faturas cg-mes-contas"><div class="cg-linha"><h2>Faturas de '+rot(a.mes)+'</h2><span>'+origem+'</span></div>'+
      '<p>'+(geradoras.length&&!ucFatura?'Geradoras com fatura ('+geradoras.length+') <b>'+brl(soma(geradoras,'valor'))+'</b> · Demais contas '+brl(linhas.length>geradoras.length?soma(linhas.filter(l=>!nomes.usinas?.[l.uc]),'valor'):null)+'. ':'')+
      'Valores pelo mês de referência. A confirmação de pagamento vem da Cemig. A data do débito bancário pode ser diferente.</p>'+
      destaque+tabela('Faturas por conta',['Instalação','Cobrado','Pago','Situação','Vencimento','Consumo (kWh)','Fonte'],tabelaMes)+
      (aviso.length?'<p class="cg-menos">'+aviso.join(' ')+'</p>':'')+
      '<p>Débito automático indica a forma de pagamento. O valor só entra em “Pago” após a baixa. Um traço indica informação indisponível.</p></section>'+
      historicoContas(r)+(!ucFatura&&portal.encerrados?.length?'<details class="cg-caixa cg-info"><summary>Contratos encerrados · fora dos totais das ativas</summary><p>'+portal.encerrados.map(id=>esc(unidade(id))).join(' / ')+'.</p>'+
        (inativas.length?tabela('Faturas históricas de contratos encerrados',['Instalação','Referência','Cobrado','Situação'],inativas.map(f=>[esc(unidade(f.uc)),rot(f.mes),brl(f.valor),esc(f.status)])):'')+'</details>':'');
  }
  const secoes=[
    ['visao','Visão geral','M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
    ['consumo','Consumo',icones[1]],
    ['valores','Valores','M3 20V4m0 16h18M7 14l4-5 4 3 6-8m-5 0h5v5'],
    ['faturas','Faturas',icones[3]],
    ['rateio','Rateio e saldos',icones[2]]
  ];
  function abas(){
    return '<div class="cg-abas" role="group" aria-label="Análises de energia">'+secoes.map(([id,label,icone])=>
      '<button data-aba="'+id+'" aria-pressed="'+(aba===id)+'">'+svg(icone)+label+'</button>').join('')+'</div>';
  }
  function resumo(c){
    const ultimo=c.serie.at(-1),r=contas(mes,filtro),a=r.atual;
    const energia=(chave,label,link)=>{
      const v=ultimo.variacoes[chave];
      const nota=v.delta==null?'Sem comparação anual':assinado(v.delta)+(v.percentual==null?'':' · '+assinado(v.percentual,'%'))+' em um ano';
      return [label,num(v.atual)+(v.atual==null?'':' <small>kWh</small>'),nota,link];
    };
    const cobertura=filtro?'Só a geradora':a.linhas.length+'/'+r.ucs.length+' contas';
    return blocos([energia('geracao','Energia injetada','valores'),energia('consumo','Consumo da rede','consumo'),energia('transferido','Distribuído','rateio'),
      ['Faturas do mês',brl(a.total),a.total==null?'Sem faturas no mês':cobertura+' · '+(a.linhas.some(f=>f.status==='Pago')?'Pago '+brl(a.pago):'Sem baixa confirmada'),'faturas']]);
  }
  function tendencia(r){
    const moeda=escala==='reais',serie=r.serie;
    const pares=moeda?['valorInjecao','valorConsumo']:['geracao','consumo'];
    const fmt=moeda?brl:kwh;
    const max=Math.max(1,...serie.flatMap(l=>pares.map(k=>l[k]||0)));
    const passo=10**Math.floor(Math.log10(max/4));
    const teto=Math.ceil(max/4/passo)*passo*4;
    const eixo=Array.from({length:5},(_,i)=>'<span style="top:'+i*25+'%">'+num(teto*(4-i)/4)+'</span>').join('');
    const x=i=>(i+.5)*50,y=v=>180*(1-v/teto);
    const curvas=pares.map((k,n)=>{
      let inicio=true,d='';
      serie.forEach((l,i)=>{
        if(l[k]==null){inicio=true;return;}
        d+=(inicio?'M':'L')+x(i)+' '+y(l[k]);inicio=false;
      });
      return d?'<path class="cg-curva'+n+'" d="'+d+'" vector-effect="non-scaling-stroke"/>':'';
    }).join('');
    const legenda=l=>rot(l.mes)+' · Injeção '+fmt(l[pares[0]])+' · Rede '+fmt(l[pares[1]]);
    const pontos=serie.map(l=>'<button data-ponto="'+l.mes+'" aria-label="'+esc(legenda(l))+'">'+
      pares.map((k,n)=>l[k]==null?'':'<i class="cg-curva'+n+'" style="top:'+y(l[k])/1.8+'%"></i>').join('')+
      '<small>'+meses[+l.mes.slice(5)-1]+'</small></button>').join('');
    return '<section class="cg-caixa cg-serie"><div class="cg-linha"><h2>Injeção e consumo da rede</h2><div class="cg-unidade" role="group" aria-label="Unidade do gráfico">'+
      [['kwh','kWh'],['reais','R$']].map(([id,t])=>'<button data-escala="'+id+'" aria-pressed="'+(escala===id)+'">'+t+'</button>').join('')+'</div></div>'+
      '<div class="cg-legenda"><span><i class="cg-ponto cg-curva0"></i>Injeção</span><span><i class="cg-ponto cg-curva1"></i>Consumo das geradoras</span></div>'+
      '<div class="cg-trend"><div class="cg-eixo">'+eixo+'</div><svg viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true">'+curvas+'</svg>'+pontos+'</div>'+
      '<output id="cgLeitura">'+legenda(serie.at(-1))+'</output><p>'+(moeda?'Equivalência estimada pela tarifa do mês, sem tributos. Consulte a cobrança em Faturas.':
      'A injeção já desconta o uso direto das placas. O consumo da rede é a energia que entrou nas geradoras.')+'</p></section>';
  }
  function ponte(r){
    const c=r.ponte,ano=+mes.slice(0,4),t=c.transferido;
    const cab='<section class="cg-caixa cg-ponte"><h2>O que mudou no rateio?</h2>';
    if(!c.meses.length)return cab+'<p>Para explicar a mudança, precisamos de injeção, consumo, compensação, saldo e rateio das mesmas usinas nos dois anos.</p><button class="cg-btn" data-ir="consumo">Consultar leituras</button></section>';
    const faixa=c.meses.map(m=>meses[+m.slice(5)-1]).join(' · ');
    const fatores=[['Injeção na rede',c.geracao.delta],['Efeito da compensação local',-c.compensacao.delta],['Uso líquido de saldo',c.movSaldo.delta]];
    const ajuste=Math.round((t.delta-fatores.reduce((s,x)=>s+x[1],0))*100)/100;
    if(ajuste)fatores.push(['Ajustes a conferir',ajuste]);
    const max=Math.max(1,...fatores.map(f=>Math.abs(f[1])));
    const linhas=fatores.map(([label,v])=>'<div class="cg-fator"><span>'+label+'</span><span class="cg-regua"><i class="'+(v<0?'cg-perda':'cg-ganho')+'" style="width:'+Math.abs(v)*50/max+'%"></i></span><b>'+assinado(v,'')+'</b></div>').join('');
    return cab+'<p>'+faixa+' &nbsp; · &nbsp; '+(ano-1)+' → '+ano+'</p><div class="cg-delta"><strong>'+num(t.base)+' → '+kwh(t.atual)+'</strong><b class="'+(t.delta<0?'cg-menos':'cg-mais')+'">'+(t.percentual==null?'':assinado(t.percentual,'%'))+'</b></div>'+
      '<div class="cg-fatores">'+linhas+'</div><div class="cg-linha cg-resultado"><b>Variação distribuída</b><b>'+assinado(t.delta)+'</b></div>'+
      '<p>Consumo da rede <b>'+variacaoConsumo(c.consumo)+'</b>. Cada kWh adicional compensado na geradora reduz em um kWh o disponível para rateio, mantidos os outros fatores.</p></section>';
  }
  function leitura(r){
    const c=r.ponte,ano=+mes.slice(0,4),comuns=r.serie.filter(l=>c.meses.includes(l.mes));
    if(!comuns.length)return '';
    const itens=r.porUsina.map(u=>{
      const lista=u.linhas.filter(l=>c.meses.includes(l.mes)),base=u.linhas.filter(l=>c.meses.includes(M.ant(l.mes,-12)));
      return {id:u.usina,delta:Math.round(100*(soma(lista,'consumo')-soma(base,'consumo')))/100};
    }).sort((a,b)=>b.delta-a.delta);
    const maior=itens[0],d=c.consumo.delta;
    const foco=comuns.reduce((a,b)=>a.variacoes.consumo.delta>b.variacoes.consumo.delta?a:b);
    const onde=d>0&&maior.delta>0&&maior.delta<=d&&itens.length>1?esc(usina(maior.id))+' concentrou <b>'+num(100*maior.delta/d)+'%</b> do aumento de consumo da rede ('+assinado(maior.delta)+'). ':'';
    const quando=foco.variacoes.consumo.delta>0?rot(foco.mes)+' teve a maior alta, de <b>'+kwh(foco.variacoes.consumo.delta)+'</b>.':'';
    const {ano:anoContas,ucs}=contas(mes,filtro);
    const linhas=comuns.map(l=>{
      const f=anoContas.find(a=>a.mes===l.mes);
      return [rot(l.mes),num(l.geracao),assinado(l.variacoes.geracao.delta,''),num(l.consumo),assinado(l.variacoes.consumo.delta,''),
        num(l.compensacao),num(l.transferido),assinado(l.variacoes.transferido.delta,''),brl(f?.total)+(f?.linhas.length&&f.linhas.length<ucs.length?' *':''),brl(f?.pago)];
    });
    return '<section class="cg-caixa cg-leitura"><div class="cg-linha"><h2>Quando o consumo mudou?</h2><button class="cg-link" data-ir="consumo">Ver por usina →</button></div>'+
      '<p>'+onde+quando+' Variação em kWh sobre o mesmo mês de '+(ano-1)+'.</p>'+
      tabela('Energia em kWh e faturas em reais',['Ciclo','Injeção','Δ injeção','Da rede','Δ consumo','Compensado','Rateio','Δ rateio','Cobrado','Pago'],linhas)+
      '<p>Valores em reais por referência das faturas '+(filtro?'da geradora selecionada':'das contas ativas')+'. * Total parcial. Pagamentos dependem de baixa na Cemig. <button class="cg-link" data-ir="faturas">Conferir contas</button></p></section>';
  }
  function producao(p){
    const referencia=p.ids.map(id=>M.desempenho(dados,mes,id)).sort((a,b)=>(a.variacao??Infinity)-(b.variacao??Infinity));
    const sinal=n=>n>0?'+':'';
    const dif=(a,b)=>a==null||!b?'—':sinal(a-b)+num(100*(a/b-1),1)+'%';
    return '<section class="cg-desempenho"><div class="cg-linha"><h2>Injeção e alertas por usina</h2><span>Referência mensal · até 12 ciclos anteriores</span></div>'+
      '<div class="cg-dupla">'+referencia.map(r=>{
        const v=r.variacao,neg=v<0;
        const desc={pendente:'Leitura pendente',zerada:'Injeção zerada',revisar:'Conferir injeção',abaixo:'Abaixo da média',normal:'Na média ou acima',insuficiente:'Sem referência'}[r.nivel];
        const comparacao=v==null?desc:sinal(v)+num(v,1)+'%';
        const txt=r.diferenca==null?desc:kwh(Math.abs(r.diferenca))+(neg?' abaixo':r.diferenca>0?' acima':' de diferença')+' da média';
        return '<div class="cg-caixa cg-producao" data-nivel="'+r.nivel+'" data-usina="'+r.usina+'"><div class="cg-linha"><h3>'+titulo(r.usina)+'</h3><b>'+comparacao+'</b></div>'+
          '<div class="cg-medida"><strong>'+kwh(r.atual)+'</strong><span>Média de '+r.n+' ciclos · <b>'+kwh(r.media)+'</b></span></div>'+
          '<div class="cg-meta" aria-hidden="true"><i style="background:'+cor(r.usina)+';width:'+(r.media?Math.min(100,(r.atual||0)*80/r.media):0)+'%"></i></div>'+
          '<div class="cg-sinal">'+(r.nivel==='zerada'?'Sem injeção no ciclo conferido. ':'')+txt+(r.seguidos>1?' · '+r.seguidos+' ciclos seguidos':'')+'</div>'+
          '<div class="cg-legenda">'+rot(M.ant(mes))+' · '+dif(r.atual,r.anterior)+' &nbsp; / &nbsp; '+rot(M.ant(mes,12))+' · '+dif(r.atual,r.homologo)+'</div></div>';
      }).join('')+'</div>'+
      '<details class="cg-metodo"><summary>Como avaliar uma queda na injeção</summary><p>O marcador na barra indica a média de até 12 meses anteriores da mesma usina. Exigimos ao menos três leituras completas. As duas variações menores comparam o ciclo escolhido ao mês anterior e ao mesmo mês do ano passado.</p>'+
      '<p>Qualquer queda aparece no painel. Uma queda de 15% ou mais, dois ciclos seguidos abaixo da média ou injeção zerada pedem conferência prioritária. Leituras pendentes ficam separadas.</p>'+
      '<p>O extrato GD informa a energia registrada pela Cemig. Para investigar uma queda, compare os dias de leitura, a geração no aplicativo do inversor, os alertas de indisponibilidade e o consumo local no mesmo intervalo. A medição da rede não comprova falha nas placas.</p></details></section>';
  }
  const estimar=()=>M.valorGeracao(dados,mes,filtro,medicoes,investimentos);
  const medir=()=>M.consumoGeradoras(dados,mes,filtro,[...medicoes,...historicoConsumo]);
  const assinado=(v,unidade=' kWh')=>v==null?'—':(v>0?'+':'')+num(v)+unidade;
  const variacaoConsumo=c=>c.delta==null?'Sem base':assinado(c.delta)+(c.percentual==null?'':' ('+assinado(c.percentual,'%')+')');
  function consumoLocal(r){
    const ano=Number(mes.slice(0,4)),c=r.comparativo;
    const nomesMeses=r.meses.map(m=>meses[Number(m.slice(5))-1]);
    const faixa=nomesMeses.length>2&&Number(r.meses.at(-1).slice(5))-Number(r.meses[0].slice(5))===nomesMeses.length-1?
      nomesMeses[0]+' a '+nomesMeses.at(-1):nomesMeses.join(', ');
    const linha=(nome,v)=>'<div><small>'+nome+'</small><b>'+v+'</b></div>';
    const cards=r.porUsina.map(u=>{
      const a=u.atual;
      const nota=a.movSaldo>0?'Uso de créditos anteriores · '+kwh(a.movSaldo):a.movSaldo<0?'Aumento de saldo · '+kwh(-a.movSaldo):'';
      return '<article><div class="cg-linha"><h3>'+titulo(u.usina)+'</h3><strong>'+kwh(a.consumo)+'</strong></div>'+
        '<div class="cg-comparacoes">'+linha('Ante '+rot(M.ant(mes)),variacaoConsumo(u.anterior))+
        linha('Ante '+rot(M.ant(mes,12)),variacaoConsumo(u.homologo))+
        linha(u.media.base==null?'Média anterior':'Média ('+u.n+') · '+kwh(u.media.base),variacaoConsumo(u.media))+'</div>'+
        '<div class="cg-legenda"><span>Compensado aqui <b>'+kwh(a.compensacao)+'</b></span><span>Sem compensação <b>'+kwh(a.semCompensacao)+'</b></span><span>Rateio <b>'+kwh(a.transferido)+'</b></span></div>'+
        (a.conflito?'<b class="cg-menos">Confira as leituras divergentes.</b>':'')+
        (nota?'<b class="cg-menos">'+nota+'</b>':'')+'</article>';
    }).join('');
    const total=r.meses.length?'<div class="cg-periodo"><div class="cg-linha"><b>'+faixa+' · '+ano+' × '+(ano-1)+'</b><span>Mesmos meses nos dois anos</span></div>'+
      '<div class="cg-impactos">'+linha('Consumo da rede',variacaoConsumo(c.consumo))+
      linha('Injeção',assinado(c.geracao.delta))+linha('Compensação local',assinado(c.compensacao.delta))+
      linha('Uso líquido do saldo',assinado(c.movSaldo.delta))+linha('Distribuição às contas',assinado(c.transferido.delta))+'</div>'+
      '<div class="cg-legenda">'+r.porUsina.map(u=>'<span>'+titulo(u.usina)+' · '+num(u.comparativo.consumo.base)+' → '+kwh(u.comparativo.consumo.atual)+' · <b>'+variacaoConsumo(u.comparativo.consumo)+'</b></span>').join('')+'</div></div>':
      '<p>Sem meses com consumo confirmado nas mesmas geradoras nos dois anos até '+rot(mes)+'.</p>';
    const linhas=r.porUsina.flatMap(u=>u.linhas.map((l,i)=>({l,anterior:u.linhas[i+12]})))
      .filter(({l})=>l.consumo!=null||l.geracao!=null||l.conflito)
      .sort((a,b)=>b.l.mes.localeCompare(a.l.mes)).map(({l,anterior})=>[
        rot(l.mes),titulo(l.usina),num(l.dias),num(l.consumo),anterior?.consumo==null||l.consumo==null?'—':assinado(l.consumo-anterior.consumo,''),
        num(l.geracao),num(l.compensacao),num(l.semCompensacao),num(l.movSaldo),num(l.transferido)]);
    const inversores=r.porUsina.filter(u=>u.atual.consumo!=null&&u.atual.geracao!=null&&!u.atual.conflito).map(u=>
      '<label>'+titulo(u.usina)+' · injeção de '+kwh(u.atual.geracao)+
      '<input type="text" inputmode="decimal" maxlength="12" autocomplete="off" placeholder="Produção em kWh" data-inversor="'+esc(u.usina)+'">'+
      '<output aria-live="polite"></output></label>').join('');
    const dif=r.homologo.delta==null?'':' · '+variacaoConsumo(r.homologo)+' ante '+rot(M.ant(mes,12));
    return '<section class="cg-caixa cg-consumo"><div class="cg-linha"><h2>Consumo das geradoras</h2><span>'+rot(mes)+' · '+kwh(r.atual.consumo)+' da rede'+dif+'</span></div>'+
      '<div class="cg-dupla">'+cards+'</div>'+total+
      '<details class="cg-metodo cg-hist-consumo"><summary>Conferir consumo, créditos e rateio mês a mês</summary>'+
      '<p>Valores em kWh. A variação compara o mesmo mês do ano anterior. Uso de saldo positivo indica redução da reserva. Um traço indica ausência de dado confirmado. Os ciclos podem ter durações diferentes.</p>'+
      tabela('Consumo mensal nas geradoras',['Ciclo','Usina','Dias','Da rede','Var. anual','Injeção','Compensado','Sem compensação','Uso do saldo','Rateio'],linhas)+
      '<p>A média usa de 3 a 12 leituras anteriores. O rateio vem do extrato da Cemig. Uma compensação pode usar créditos anteriores. Vencimentos e ajustes também podem movimentar o saldo.</p></details>'+
      (inversores?'<details class="cg-metodo cg-inversores"><summary>Calcular o consumo direto das placas com o inversor</summary>'+
        '<p>Informe os kWh produzidos no mesmo intervalo de leitura de '+rot(mes)+', sem ponto de milhar. A diferença entre produção e injeção estima o uso direto. Somamos esse uso ao consumo da rede. A simulação fica apenas nesta tela.</p>'+
        '<div class="cg-dupla">'+inversores+'</div></details>':'')+'</section>';
  }
  function simularInversor(input){
    const v=input.value.trim(),a=medir().porUsina.find(u=>u.usina===input.dataset.inversor)?.atual;
    const out=input.nextElementSibling;
    if(!a||!v){out.textContent='';return;}
    if(!/^\d{1,9}(?:[,.]\d{1,2})?$/.test(v)){out.textContent='Digite os kWh sem separador de milhar, com até duas casas decimais.';return;}
    const calc=M.consumoDireto(a,Number(v.replace(',','.')));
    out.textContent=calc?'Uso direto de '+kwh(calc.direto)+' · Consumo total de '+kwh(calc.total)+
      (calc.valorDireto==null?'':' · Uso direto estimado em '+dinheiro(calc.valorDireto)):
      'A produção está abaixo da injeção. Confira a usina e o período de leitura.';
  }
  function valores(consumo){
    const r=estimar(),agora=r.linhas[0];
    const brl=v=>Number.isFinite(v)?dinheiro(v):'—';
    const percentual=v=>v==null?'—':num(v)+'%';
    const anos=v=>v==null?'—':num(v,1)+' anos';
    const item=(label,v,nota)=>'<div><small>'+label+'</small><strong>'+v+'</strong><small>'+nota+'</small></div>';
    const apuradas=r.linhas.filter(l=>l.valor!=null);
    const origem=apuradas.length?'Primeira medição com valor em '+rot(apuradas.at(-1).mes)+'. ':'';
    const extratos=r.linhas.flatMap(l=>l.partes.filter(p=>p.credito!=null));
    const porUsina=r.porId.map(u=>'<div class="cg-capital"><b>'+titulo(u.usina)+'</b>'+
      '<span>'+rot(mes)+' <b>'+brl(u.linhas[0].valor)+'</b></span><span>'+u.n+' meses <b>'+brl(u.valor)+'</b></span>'+
      '<span>Investimento <b>'+brl(u.aporte)+'</b></span><span>Equivalência <b>'+percentual(u.proporcao)+'</b></span></div>').join('');
    const cab=['Ciclo','Injeção (kWh)','R$/kWh',...r.porId.map(u=>usina(u.usina)+' (R$)')];
    const linhas=r.linhas.map(l=>[rot(l.mes),num(l.geracao),num(l.taxa,5),...l.partes.map(p=>p.conflito?'Revisar':brl(p.valor))]);
    if(r.porId.length>1){
      cab.push('Total estimado');
      linhas.forEach((l,i)=>l.push('<b>'+brl(r.linhas[i].valor)+'</b>'));
    }
    return '<section class="cg-caixa cg-invest"><div class="cg-linha"><h2>Valor da energia e investimento</h2><span>Estimativa bruta · '+esc(filtro?usina(filtro):'Todas as usinas')+'</span></div>'+
      '<div class="cg-montantes">'+item(rot(mes),brl(agora.valor),kwh(agora.geracao))+
      item('Acumulado medido',brl(r.valor),r.n+' de 60 meses')+
      item('Investimento estimado',brl(r.aporte),r.proporcao==null?'Sem relação calculada':'Valor equivalente a '+percentual(r.proporcao))+
      item('Últimos 12 meses',brl(r.referencia12),rot(M.ant(mes,11))+' a '+rot(mes))+'</div>'+
      (r.porId.length>1?porUsina:'')+
      (consumo.comparativo.consumo.reais!=null?'<p class="cg-valor-consumo">'+(consumo.meses.length===1?'No mês comparável':'Nos '+consumo.meses.length+' meses comparáveis')+', a variação do consumo da rede ('+assinado(consumo.comparativo.consumo.delta)+') equivale a <b>'+dinheiro(consumo.comparativo.consumo.reais)+'</b> pela tarifa de '+rot(mes)+' (R$ '+num(consumo.taxa,5)+'/kWh). Essa referência não representa cobrança adicional. A compensação local já reduz o que vai para as outras contas.</p>':'')+
      '<p>'+origem+'Os meses sem leitura ficam em aberto. O valor da energia injetada é uma referência bruta. A economia líquida e o retorno efetivo ainda dependem das faturas e dos custos.</p>'+
      '<details class="cg-metodo cg-hist-reais"><summary>Ver os 60 meses em reais e baixar a planilha</summary>'+
      '<div class="cg-linha"><span>O total exige medição e tarifa de todas as usinas selecionadas. O traço indica dado ausente.</span><button class="cg-btn" data-cg="reais">Baixar CSV</button></div>'+
      tabela('Valor mensal da energia injetada',cab,linhas)+'</details>'+
      '<details class="cg-metodo"><summary>Créditos identificados nas faturas das geradoras ('+extratos.length+')</summary>'+
      '<p>Abatimentos de energia nas próprias geradoras. Créditos usados nas contas que recebem o rateio precisam das respectivas faturas. Estes valores ficam fora da soma estimada.</p>'+
      (extratos.length?tabela('Abatimentos documentados',['Ciclo','Usina','Crédito na fatura'],extratos.map(p=>[rot(p.mes),titulo(p.usina),brl(p.credito)])):'')+'</details>'+
      '<details class="cg-metodo"><summary>Como avaliar o investimento</summary>'+
      (r.anos!=null?'<p>Se toda a energia injetada fosse aproveitada pela tarifa de referência e os últimos 12 meses se repetissem, seriam necessários <b>'+anos(r.anos)+'</b> para igualar o investimento inicial em valor bruto. O prazo parte do investimento integral. A data de entrada em operação é desconhecida.</p>':'')+
      '<p>Multiplicamos os kWh injetados de cada usina pela tarifa convencional B1 normal ou B3 da Cemig-D no primeiro dia do mês, com bandeira verde e sem tributos. Arredondamos por usina e mês. A equivalência divide o acumulado medido pelo investimento informado.</p>'+
      '<p>Para apurar o retorno real, confira os abatimentos de todas as contas, o consumo direto das placas e os gastos com manutenção e financiamento. A estimativa não inclui esses ajustes.</p>'+
      '<p>Fontes de tarifa · <a href="https://www.cemig.com.br/valores-e-tarifas/tarifas-vigentes/" target="_blank" rel="noopener noreferrer">Cemig</a> e <a href="https://dadosabertos.aneel.gov.br/dataset/tarifas-distribuidoras-energia-eletrica" target="_blank" rel="noopener noreferrer">ANEEL</a>.</p></details></section>';
  }
  function baixarValores(){
    const r=estimar(),consumo=medir();
    const dec=v=>Number.isFinite(v)?String(v).replace('.',','):'';
    const linhas=[['Ciclo','Usina','Injeção (kWh)','Tarifa convencional (R$/kWh)','Estimativa bruta (R$)','Crédito local na fatura (R$)','Situação da injeção','Consumo da rede (kWh)','Dias','Variação anual do consumo (kWh)','Compensação local (kWh)','Sem compensação (kWh)','Uso líquido do saldo (kWh)','Rateio (kWh)']];
    for(const [i,l] of r.linhas.entries())for(const p of l.partes){
      const hist=consumo.porUsina.find(u=>u.usina===p.usina).linhas;
      const a=hist[i],b=hist[i+12];
      const dif=b?.consumo==null||a.consumo==null?'':dec(Math.round((a.consumo-b.consumo)*100)/100);
      const nome=String(usina(p.usina)).replace(/^[\s=+@-]+/,'').replaceAll('"','""');
      linhas.push([p.mes,'"'+nome+'"',dec(p.geracao),dec(p.taxa),dec(p.valor),dec(p.credito),p.conflito?'Revisar':p.geracao==null?'Sem leitura':p.taxa==null?'Sem tarifa':'Medido',
        dec(a.consumo),dec(a.dias),dif,dec(a.compensacao),dec(a.semCompensacao),dec(a.movSaldo),dec(a.transferido)]);
    }
    download('Cemig-valores-'+mes+'.csv','\uFEFF'+linhas.map(l=>l.join(';')).join('\r\n'),'text/csv;charset=utf-8');
  }
  function comparativo(){
    const ref=mes;
    const c=M.compararAnos(dados,ref,filtro,medicoes);
    const pares=c.linhas.filter(l=>l.delta!=null);
    const cab='<div class="cg-linha"><h2>Energia injetada em '+c.ano+' × '+c.anterior+'</h2><span>'+esc(filtro?usina(filtro):'Todas as usinas')+' · kWh</span></div>';
    if(!c.n)return '<section class="cg-caixa cg-comparar">'+cab+'<p>Sem meses em comum até '+rot(ref)+'. Selecione um ciclo posterior ou importe os extratos do mesmo período de '+c.anterior+'.</p></section>';
    const dif=n=>n==null?'—':(n>0?'+':'')+num(n);
    const variacao=n=>n==null?'—':'<b class="'+(n<0?'cg-menos':n>0?'cg-mais':'')+'">'+dif(n)+'%</b>';
    const nome=r=>meses[+r.mes.slice(5)-1];
    const faixa=c.n===1?nome(pares[0]):+pares.at(-1).mes.slice(5)-Number(pares[0].mes.slice(5))===c.n-1?
      nome(pares[0])+' a '+nome(pares.at(-1)):pares.map(nome).join(', ');
    const escala=Math.max(1,...pares.flatMap(l=>[l.base,l.atual]));
    const linha=l=>'<tr><th scope="row">'+nome(l)+'</th><td>'+num(l.base)+'</td><td><strong>'+num(l.atual)+'</strong></td>'+
      '<td class="cg-par" aria-hidden="true"><i style="width:'+100*l.base/escala+'%"></i><i style="width:'+100*l.atual/escala+'%"></i></td>'+
      '<td>'+dif(l.delta)+'</td><td>'+variacao(l.variacao)+'</td></tr>';
    const unidades=(filtro?[filtro]:M.usinas(dados)).map(id=>{
      const s=M.compararAnos(dados,ref,id,medicoes);
      const comuns=s.linhas.filter(l=>pares.some(p=>p.mes===l.mes));
      const ant=soma(comuns,'base'),agora=soma(comuns,'atual');
      return '<div><span>'+titulo(id)+'</span>'+variacao(ant?(agora-ant)*100/ant:null)+
        '<small>'+num(ant)+' → '+num(agora)+' kWh</small></div>';
    }).join('');
    const faltam=c.linhas.filter(l=>l.delta==null);
    const nota=faltam.length?'Comparação parcial. Sem par de leituras em '+faltam.map(nome).join(', ')+'. Esses meses ficam fora dos totais.':'Somente meses com leitura nos dois anos. A duração de cada ciclo pode variar.';
    return '<section class="cg-caixa cg-comparar">'+cab+
      '<div class="cg-anos"><div class="cg-ano-destaque"><div class="cg-linha"><span>'+faixa+' · '+c.n+(c.n===1?' mês':' meses')+'</span>'+variacao(c.variacao)+'</div>'+
      '<strong>'+kwh(c.atual)+'</strong><small>'+kwh(c.base)+' em '+c.anterior+' · '+dif(c.delta)+' kWh</small><div class="cg-por-usina">'+unidades+'</div></div>'+
      '<div class="cg-meses"><table aria-label="Injeção mensal comparada em kWh"><thead><tr><th>Mês</th><th><i></i>'+c.anterior+'</th><th><i></i>'+c.ano+'</th><th class="cg-par" aria-hidden="true"></th><th>Δ kWh</th><th>Var. %</th></tr></thead>'+
      '<tbody>'+pares.map(linha).join('')+'</tbody></table></div></div><p>'+nota+'</p></section>';
  }
  function grafico(p){
    const todos=M.meses(dados),fim=todos.at(-1),inicio=todos[0];
    const ciclos=[];
    for(let i=0;i<12&&M.ant(fim,i)>=inicio;i++)ciclos.unshift(M.periodo(dados,M.ant(fim,i),filtro));
    if(mes<ciclos[0].mes)ciclos.unshift(p);
    const max=Math.max(1,...ciclos.map(c=>c.geracao||0));
    const txt=c=>c.validos.length?rot(c.mes)+' · '+kwh(c.geracao)+(c.completo?'':' · parcial')+' · '+c.validos.map(l=>usina(l.usina)+' '+kwh(l.geracao)).join(' · '):rot(c.mes)+' · Sem leitura';
    const barras=ciclos.map(c=>'<button class="cg-barra" data-ciclo="'+c.mes+'" aria-pressed="'+(c.mes===mes)+'" aria-label="'+esc(txt(c))+'" title="'+esc(txt(c))+'"><span class="cg-trilho">'+
      (c.geracao==null?'<b>—</b>':c.validos.map(l=>'<i style="height:'+(100*l.geracao/max)+'%;background:'+cor(l.usina)+'"></i>').join(''))+'</span><span>'+meses[+c.mes.slice(5)-1]+(!c.completo?'*':'')+'</span></button>').join('');
    return '<section class="cg-caixa cg-graf"><div class="cg-linha"><h2>Injeção mensal</h2><span>kWh</span></div><div class="cg-legenda">'+p.ids.map(id=>'<span>'+titulo(id)+'</span>').join('')+'</div><div class="cg-barras">'+barras+'</div><div class="cg-legenda">'+rot(ciclos[0].mes)+' a '+rot(fim)+(ciclos.some(c=>!c.completo)?' · * Leitura parcial':'')+'</div><div class="cg-resumo">'+p.ids.map(id=>'<div>'+titulo(id)+'<strong>'+kwh(p.validos.find(r=>r.usina===id)?.geracao)+'</strong></div>').join('')+'</div></section>';
  }
  function distribuicao(p){
    const mapa=M.reservas(dados,mes,null,portal);
    const itens=p.contas.map(t=>{
      const r=mapa[t.uc];
      const peso=p.transferido?100*t.recebido/p.transferido:null;
      return '<details class="cg-conta"><summary><span>'+esc(conta(t.uc))+'</span><strong>'+kwh(t.recebido)+'</strong><em>'+pct(peso==null?null:Math.round(peso*10)/10)+'</em><span class="cg-faixa">'+t.origens.map(l=>'<i style="width:'+(p.transferido?100*l.recebido/p.transferido:0)+'%;background:'+cor(l.usina)+'"></i>').join('')+'</span><small class="cg-compacto">'+(r&&r.saldo!=null?'Saldo '+rot(r.mes)+(r.provisorio?' parcial':'')+' · '+kwh(r.saldo)+' <b>'+tempo(r.com)+'</b>':'Saldo a conferir')+'</small></summary>'+
        t.origens.map(l=>'<div class="cg-linha"><span>'+titulo(l.usina)+' · cota '+pct(l.quota)+'</span><b>'+kwh(l.recebido)+'</b></div>').join('')+
        '<p>'+(t.conflito?'Há informações divergentes para esta conta.':(r?.fatura?'Fatura de '+rot(r.mes)+' · Saldo confirmado '+kwh(r.saldo):(t.leitura?'Consumo '+kwh(t.consumo)+' · Compensação '+kwh(t.compensacao):'Consumo sem leitura confirmada')+(t.leitura||t.saldo?' · Saldo informado '+kwh(t.saldo):'')+(t.expirar>0?' · A expirar '+kwh(t.expirar)+' em '+rot(t.vencimento):'')))+'</p></details>';
    }).join('');
    return '<section class="cg-caixa"><div class="cg-linha"><h2>Créditos por conta</h2><span>'+rot(mes)+'</span></div><p>Parcela do total distribuído. Abra uma conta para ver as cotas por usina.</p>'+(itens||'<p>Sem distribuição confirmada neste ciclo.</p>')+'</section>';
  }
  const tabela=(rotulo,colunas,linhas)=>'<div class="g-scroll" role="region" tabindex="0" aria-label="'+esc(rotulo)+'"><table class="g-table"><thead><tr>'+colunas.map((k,i)=>'<th scope="col" class="'+(i?'g-num':'')+'">'+esc(k)+'</th>').join('')+'</tr></thead><tbody>'+linhas.map(r=>'<tr><th scope="row">'+r[0]+'</th>'+r.slice(1).map((t,i)=>'<td class="g-num" data-rotulo="'+esc(colunas[i+1])+'">'+t+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function historico(){
    const ps=M.meses(dados).reverse().map(m=>M.periodo(dados,m,filtro));
    const cab=['Ciclo','Injeção','Da rede','Compensada','Transferida','Leitura'];
    const ultimos=ps.filter(r=>r.completo).slice(0,12);
    const total=ultimos.length?'<div class="cg-fecho">'+ultimos.length+' ciclos completos · '+rot(ultimos.at(-1).mes)+' a '+rot(ultimos[0].mes)+' · Injeção de '+kwh(soma(ultimos,'geracao'))+' · Compensação de '+kwh(soma(ultimos,'compensacao'))+' · Distribuição de '+kwh(soma(ultimos,'transferido'))+'</div>':'';
    return '<details class="cg-caixa cg-info"><summary>Histórico mensal por usina e conta</summary>'+total+
      '<div class="cg-linha"><p>Valores em kWh. Meses parciais mostram somente as usinas conferidas.</p><button class="cg-btn" data-cg="csv">Baixar CSV</button></div>'+
      tabela('Injeção por mês em kWh',cab,ps.map(r=>['<button class="cg-link" data-ciclo="'+r.mes+'">'+rot(r.mes)+'</button>',num(r.geracao),num(r.consumo),num(r.compensacao),num(r.transferido),r.completo?'Conferida':'Parcial']))+
      '<h3>Recebimento por conta · kWh</h3>'+M.usinas(dados).filter(id=>!filtro||filtro===id).map(id=>{
        const linhas=ps.map(p=>p.validos.find(l=>l.usina===id)).filter(Boolean);
        const contas=[...new Set(linhas.flatMap(l=>l.contas.map(t=>t.uc)))].sort();
        return '<h4>'+titulo(id)+'</h4>'+tabela('Créditos mensais', ['Ciclo',...contas.map(conta)],linhas.map(l=>[rot(l.mes),...contas.map(id=>num(l.contas.find(c=>c.uc===id)?.recebido))]));
      }).join('')+'</details>';
  }
  function csv(){
    const linhas=[['Ciclo','Usina','Instalação final','Conta','UC final','Cota da usina (%)','Recebido (kWh)','Injeção da usina (kWh)','Consumo da rede na usina (kWh)','Compensado na usina (kWh)','Transferido (kWh)','Situação']];
    for(const g of dados.filter(g=>!filtro||g.usina===filtro)){
      linhas.push([g.mes,usina(g.usina),'UC '+g.usina,'Total da geradora','','','',...['geracao','consumo','compensacao','transferido'].map(k=>g.completo?num(g[k]):''),g.completo?'Conferida':'A conferir']);
      if(g.completo)for(const t of g.contas)linhas.push([g.mes,usina(g.usina),'UC '+g.usina,conta(t.uc),'UC '+t.uc,num(t.quota,5),num(t.recebido),'','','','','Recebimento']);
    }
    const texto=linhas.map(r=>r.map(c=>'"'+String(c).replaceAll('"','""')+'"').join(';')).join('\r\n');
    download('Cemig-GD-'+(filtro||'usinas')+'-'+M.meses(dados).at(-1)+'.csv','\uFEFF'+texto,'text/csv;charset=utf-8');
  }
  function planoMensal(){
    const hoje=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}).slice(0,7);
    return M.rateioMensal(dados,mes,portal,hoje);
  }
  function chamadaRateio(s,curta=false){
    const mudar=s.estado==='redistribuir',pendente=s.estado==='pendente';
    const nomesAlterados=s.usinas?.filter(g=>g.cotas.some(c=>c.atual!==c.proposta)).map(g=>esc(usina(g.usina)));
    const chamada=mudar?'Revisar rateio · '+nomesAlterados.join(' e '):
      pendente?'Aguardando dados para o rateio':s.estado==='acompanhar'?'Acompanhar reservas':'Manter o rateio';
    const criticas=s.contas.filter(c=>c.revisar).map(c=>esc(conta(c.uc)));
    const nota=pendente?(curta?esc(s.motivos[0]):s.motivos.map(v=>esc(v)).join(' ')):
      (criticas.length?'Reserva projetada baixa ou esgotada em '+criticas.join(' e ')+'. ':'')+
      (mudar?'Revisar na primeira fatura após a mudança.':s.estado==='acompanhar'?'Sem troca vantajosa com a reserva disponível.':'O cenário atual dispensa mudança de percentuais.');
    const destaque=mudar?'<div class="cg-cifra"><strong class="cg-mais">'+(s.economia==null?kwh(s.ganho):brl(s.economia))+'</strong><small>Redução média simulada por mês</small></div>':'';
    return '<div class="cg-decisao" data-estado="'+s.estado+'"><div><small>RATEIO MENSAL · '+rot(mes)+' · TODAS AS USINAS</small><h2>'+chamada+'</h2><p>'+nota+'</p></div>'+
      destaque+(curta?'<button class="cg-btn" data-ir="rateio">Ver análise →</button>':mudar?'<button class="cg-btn cg-acao" data-cg="testar">Simular proposta</button>':'')+'</div>';
  }
  function analiseRateio(curta=false){
    // Não reconstituir um conselho histórico com dados de hoje.
    if(mes!==M.ultimo(dados)&&mes!==M.meses(dados).at(-1))
      return curta?'':'<div class="cg-alerta">Ciclo histórico. <button class="cg-link" data-cg="ultimo">Ver análise recente</button></div>';
    const s=planoMensal(),abertura='<section class="cg-caixa cg-plano">'+chamadaRateio(s,curta);
    if(curta||s.estado==='pendente')return abertura+'</section>';
    const itens=s.usinas.map(g=>{
      const muda=g.cotas.some(c=>c.proposta!==c.atual);
      return '<div class="cg-origem-plano"><div class="cg-linha"><h3>'+titulo(g.usina)+'</h3><span>'+(muda?'Ajustar':'Manter')+' · '+num(g.media,0)+' kWh/mês</span></div>'+
        '<div class="cg-parcela"><small>Beneficiária</small><small>Hoje</small><small>Proposta</small></div>'+
        g.cotas.slice().sort((a,b)=>b.proposta-a.proposta).map(c=>'<div class="cg-parcela"><span>'+esc(conta(c.uc))+'</span><span>'+pct(c.atual)+'</span><b class="'+(c.proposta===c.atual?'':'cg-nova')+'">'+pct(c.proposta)+'</b></div>').join('')+
        (g.retido?'<div class="cg-parcela"><span>Retido na usina</span><span>'+pct(g.retido)+'</span><b>'+pct(g.retido)+'</b></div>':'')+
        '<div class="cg-parcela cg-total"><b>Total</b><b>100%</b><b>100%</b></div></div>';
    }).join('');
    const linhas=s.contas.slice().sort((a,b)=>a.cobertura-b.cobertura).map(c=>[
      esc(conta(c.uc)),rot(c.ref),brl(c.valor),num(c.consumo,1),num(c.saldo),num(c.atual),'<b>'+num(c.proposta)+'</b>',
      '<b class="'+(c.revisar?'cg-menos':'cg-mais')+'">'+tempo(c.cobertura)+'</b>']);
    const limites=s.contas.filter(c=>c.proposta<c.atual&&c.limite>0).map(c=>esc(conta(c.uc))+' em '+kwh(c.limite));
    const demanda=s.contas.reduce((v,c)=>v+c.demanda,0),oferta=s.usinas.reduce((v,g)=>v+g.media,0);
    const casos=s.cenarios.map(c=>'<div><small>'+rot(c.mes)+' · '+kwh(c.transferido)+'</small><b>'+(c.economia==null?kwh(c.kwh):brl(c.economia))+'</b></div>').join('');
    return abertura+'<div class="cg-dupla">'+itens+'</div>'+
      '<p>Excedente médio de <b>'+num(oferta,0)+' kWh/mês</b> para uma demanda compensável de <b>'+num(demanda,0)+' kWh/mês</b>. '+
      (demanda>oferta?'A reserva ou a compra de energia precisa cobrir os '+num(demanda-oferta,0)+' kWh restantes. ':'')+
      (limites.length?'Reavaliar quando o saldo se aproximar de dois meses de demanda. <b>'+limites.join(' e ')+'.</b>':'')+'</p>'+
      '<details class="cg-metodo cg-conta-plano"><summary>Consumo, reservas e economia por cenário</summary>'+
      tabela('Projeções por beneficiária em kWh',['Beneficiária','Referência','Fatura','Média (kWh)','Saldo (kWh)','Crédito atual¹','Proposto¹','Reserva após ajuste'],linhas)+
      '<p>¹ Créditos mensais em kWh com o excedente médio dos três ciclos. O saldo vem da última fatura disponível de cada conta. A reserva projetada considera um ciclo de espera com os créditos do extrato e depois os percentuais propostos.</p>'+
      '<h3>Redução estimada por volume distribuído</h3><div class="cg-casos">'+casos+'</div>'+
      '<p>Cada cenário repete o excedente daquele mês, mantendo o consumo médio das três últimas leituras e o mínimo de cada ligação. A estimativa usa a tarifa de energia das faturas, preserva a iluminação pública e não altera contas emitidas. Se faltar tarifa, mostramos a diferença em kWh.</p>'+
      '<p>Usamos pontos percentuais inteiros e mantemos os vínculos, com pelo menos 1% onde já há essa participação. A prioridade é cobrir faltas sem esgotar reservas de outras contas. Os saldos ficam nas unidades originais. O resultado varia com o consumo e a geração.</p></details>'+
      '<small>Nenhuma alteração é enviada à Cemig.</small></section>';
  }
  function orientar(s){
    if(s.estado==='redistribuir')return '<p>Teste os percentuais da análise mensal e confira o efeito com o excedente deste ciclo. '+(s.economia==null?'':'Redução média simulada nos três cenários de '+brl(s.economia)+'.')+'</p>';
    return '<p>'+esc(s.motivos.join(' ')||'A análise indica manter o rateio.')+' Você pode testar outras cotas manualmente.</p>';
  }
  function saida(p){
    const calc=M.simular(p,alteracoes);
    if(calc.erro)return '<div class="cg-alerta" role="alert">'+esc(calc.erro)+'</div>';
    const atual=M.reservas(dados,mes,null,portal),novo=M.reservas(dados,mes,alteracoes,portal);
    return tabela('Simulação de recebimentos em kWh',['Conta','Recebido','Simulado','Variação','Saldo (kWh)','Duração atual','Após ajuste'],calc.contas.map(t=>{
      const r=atual[t.uc];
      return [esc(conta(t.uc)),num(t.antes),'<b>'+num(t.previsto)+'</b>','<b class="'+(t.delta>0?'cg-mais':t.delta<0?'cg-menos':'')+'">'+(t.delta>0?'+':'')+num(t.delta)+'</b>',num(r?.saldo)+' · '+rot(r?.mes)+(r?.provisorio?'*':''),tempo(r?.com??null),tempo(novo[t.uc]?.com??null)];
    }))+'<div class="cg-linha"><strong>Total mantido · '+kwh(soma(calc.contas,'previsto'))+'</strong><span>Energia em kWh</span></div>';
  }
  function efeito(p){
    const r=M.simular(p,alteracoes);
    if(r.erro)return '<div class="cg-menos" role="status">'+esc(r.erro)+'</div>';
    const deltas=r.contas.filter(c=>c.delta);
    if(!deltas.length)return '';
    return '<div class="cg-efeito">'+deltas.map(c=>'<span>'+esc(conta(c.uc))+' <b class="'+(c.delta>0?'cg-mais':'cg-menos')+'">'+(c.delta>0?'+':'')+kwh(c.delta)+'</b></span>').join('')+'</div>';
  }
  function simulador(p){
    if(!p.completo||!p.contas.length)return '<div class="cg-alerta">O rateio precisa das usinas conferidas no mesmo mês. <button data-cg="ultimo" class="cg-link">Ver último mês completo</button></div>';
    const s=planoMensal();
    if(!Object.keys(alteracoes).length)alteracoes=M.base(p);
    return '<section class="cg-caixa cg-sug"><div class="cg-linha"><h2>Redistribuição para um próximo ciclo</h2><span>Simulação · '+rot(mes)+'</span></div>'+
      orientar(s)+'<div class="cg-grupo">'+(s.estado==='redistribuir'?'<button class="cg-btn cg-acao" data-cg="sugestao">Testar sugestão</button>':'')+
      '<button class="cg-btn" data-cg="restaurar">Repor cotas do extrato</button></div><div id="cgEfeito" aria-live="polite" style="grid-column:1/-1">'+efeito(p)+'</div></section>'+
      '<div class="cg-dupla">'+p.validos.map(g=>'<section class="cg-caixa"><div class="cg-linha"><h2>'+titulo(g.usina)+'</h2><b>'+kwh(g.transferido)+'</b></div>'+
        '<p>Instalação •'+g.usina+' · '+(g.quota?pct(g.quota)+' mantidos na usina':'A soma das cotas deve ser 100%')+'</p>'+
        g.contas.map(t=>{
          const chave=M.chave(g.usina,t.uc);
          return '<label class="cg-cota"><span>'+esc(conta(t.uc))+'<small>Cota no extrato · '+pct(t.quota)+'</small></span><input aria-label="'+esc(usina(g.usina)+' · '+conta(t.uc)+' em %')+'" inputmode="decimal" type="text" maxlength="9" data-cota="'+chave+'" value="'+(Number.isFinite(alteracoes[chave])?num(alteracoes[chave],5):'')+'"> %</label>';
        }).join('')+'<div class="cg-linha"><span>Total da usina</span><strong data-total="'+g.usina+'"></strong></div></section>').join('')+'</div>'+
      '<section class="cg-caixa"><h2>Impacto por conta</h2><div id="cgResultado" aria-live="polite">'+saida(p)+'</div>'+
      '<p>A compensação local já foi considerada no excedente transferido. Os kWh simulados usam esse excedente do ciclo. A duração usa médias de três ciclos e as cotas indicadas. Quando há fatura detalhada, considera o mínimo de faturamento e um ciclo de espera. O asterisco identifica um saldo parcial. A simulação mantém o saldo na conta original. Confira os saldos com leitura pendente antes de decidir.</p><b>Nenhuma solicitação é enviada à Cemig.</b></section>';
  }
  function totais(){
    const p=periodo();
    for(const g of p.validos){
      const el=document.querySelector('[data-total="'+g.usina+'"]');
      if(!el)continue;
      const n=Math.round(g.contas.reduce((s,t)=>s+alteracoes[M.chave(g.usina,t.uc)],g.quota)*1e5)/1e5;
      el.textContent=Number.isFinite(n)?pct(n):'Confira as cotas';el.className=n===100?'cg-mais':'cg-menos';
    }
  }
  function painel(p){
    if(aba==='faturas')return faturas();
    const consumo=medir();
    const u=M.meses(dados).at(-1),a=M.periodo(dados,u,filtro),parcial=!a.completo;
    const posterior=parcial&&u>mes?' <button class="cg-link" data-ciclo="'+u+'">'+rot(u)+' parcial · ver leitura</button>':'';
    const nota=p.completo?'':'<div class="cg-alerta">Parcial · '+p.faltam.map(t=>esc(usina(t))).join(', ')+' sem fechamento. '+(p.validos.length?'Totais apenas das geradoras conferidas.':'Sem valores consolidados.')+' <button data-cg="ultimo" class="cg-link">Último ciclo completo</button></div>';
    const origem='<div class="cg-origem">Saldo GD · Cemig · '+(p.completo?'Injeção e rateio conferidos':'Leitura parcial')+(corte?' · Dados de '+new Date(corte).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):'')+posterior+'</div>'+nota;
    if(aba==='visao')return origem+resumo(consumo)+analiseRateio(true)+'<div class="cg-paineis">'+tendencia(consumo)+ponte(consumo)+'</div>'+leitura(consumo);
    if(aba==='consumo')return origem+consumoLocal(consumo)+producao(p)+comparativo();
    if(aba==='valores')return origem+valores(consumo);
    return origem+analiseRateio()+'<div class="cg-dupla">'+grafico(p)+distribuicao(p)+'</div>'+
      '<section class="cg-caixa"><div class="cg-linha"><h2>Usinas e rateio</h2><span>Créditos de '+rot(p.mes)+'</span></div>'+
      p.ids.map(id=>{
        const g=p.validos.find(l=>l.usina===id),r=M.reservas(dados,mes,null,portal)[id];
        return '<div class="cg-usina"><span><b>'+titulo(id)+'</b><small>Instalação •'+id+'</small></span><span>'+ (g?'Distribuído <b>'+kwh(g.transferido)+'</b><small>Saldo '+kwh(g.saldo)+' · '+tempo(r.com)+'</small>':'Sem fechamento')+'</span><div>'+(g?.contas||[]).map(c=>'<span>'+esc(conta(c.uc))+' <b>'+pct(c.quota)+'</b></span>').join('')+'</div></div>';
      }).join('')+'</section>'+saldos(p)+historico();
  }
  function pagina(){
    if(!autorizada()){limpar();return '<div class="cg-caixa">O acesso aos extratos de energia é restrito à administração financeira.</div>';}
    // Uma sessão longa busca o novo ciclo ao reabrir a visão. Preservar
    // simulações e importações locais, que ainda não foram salvas.
    if(consulta==='pronto'&&!importado&&!pasta&&tela==='painel'&&aba==='visao'&&
      Date.now()-consultadoEm>6*3600e3&&mes===M.ultimo(dados))limpar();
    iniciar();
    if(!dados.length&&!state.copiaPrivada&&consulta!=='falha')return '<div id="cg" class="g-body"><section class="cg-caixa" role="status">Consultando os extratos de geração e os saldos das unidades…</section></div>';
    const corpo=dados.length?(tela==='painel'?abas():'')+topo()+(tela==='painel'?painel(periodo()):simulador(periodo())):
      '<section class="cg-caixa"><h2>Conecte os extratos de geração</h2><p>Abra os arquivos de saldo GD das geradoras para calcular a geração mensal e o crédito de cada conta.</p>'+(consulta==='falha'?'<button class="cg-btn" data-cg="reler">Tentar novamente</button> ':'')+carregar()+'</section>';
    return '<div id="cg" class="g-body">'+(aviso?'<div class="cg-alerta" role="status">'+esc(aviso)+'</div>':'')+corpo+fontes()+'</div>';
  }
  function redesenhar(foco=''){
    if(state.view!=='cemig'||!autorizada())return;
    const fontesAbertas=document.querySelector('#cg .cg-info:last-child')?.open;
    $$('pageContent').innerHTML=pagina();
    montar();
    if(fontesAbertas)document.querySelector('#cg .cg-info:last-child').open=true;
    if(foco)document.querySelector(foco)?.focus({preventScroll:true});
  }
  async function importar(arquivos,automatico=false){
    if(ocupado||!autorizada())return;
    const marca=versao,antes=aviso,base=dados;
    ocupado=true;
    try{
      if(!arquivos.length){aviso='Nenhum extrato de saldo GD foi encontrado.';return;}
      if(arquivos.length>60)throw Error();
      await garantirXLSX();
      let novos=[],data=corte;
      for(const file of arquivos){
        if(file.size>4000000||!file.name.toLowerCase().endsWith('.xlsx'))throw Error();
        const wb=XLSX.read(await file.arrayBuffer(),{type:'array',sheets:0,sheetRows:5002,cellFormula:false,cellHTML:false});
        const ws=wb.Sheets[wb.SheetNames[0]];
        if(!ws?.['!ref']||ws['!fullref']||XLSX.utils.decode_range(ws['!ref']).e.c>=40)throw Error();
        const lotes=CemigExtrato.extrair(XLSX.utils.sheet_to_json(ws,{header:1,defval:null,raw:true}));
        if(lotes.length)data=Math.max(data,file.lastModified||0);
        novos.push(...lotes);
      }
      if(marca!==versao||!autorizada())return;
      if(!novos.length){aviso='Estes extratos são das recebedoras. Use também o de cada geradora para identificar a origem.';return;}
      const unidos=CemigExtrato.mesclar(dados,novos);
      if(JSON.stringify(unidos)===JSON.stringify(dados)){
        if(automatico)return;
        aviso='Os dados já estavam no painel. Nenhuma energia foi somada outra vez.';return;
      }
      importado=true;dados=unidos;corte=data;mes=M.ultimo(dados);filtro='';tela='painel';aba='visao';mesFatura=ucFatura='';alteracoes={};
      aviso='Dados atualizados nesta sessão. Último ciclo com todas as geradoras conferidas · '+rot(M.meses(dados).filter(m=>M.periodo(dados,m).completo).at(-1));
    }catch{
      if(marca===versao)aviso='Carga interrompida. Verifique se os arquivos são extratos GD de autoconsumo geral, um por geradora, sem dados conflitantes. A base anterior foi mantida.';
    }finally{
      if(marca===versao){ocupado=false;if(!automatico||aviso!==antes||base!==dados)redesenhar();}
    }
  }
  async function lerPasta(auto){
    const dir=pasta;
    if(!dir||!autorizada()||(auto&&state.view!=='cemig'))return;
    const arquivos=[];
    try{
      for await(const [nome,handle] of dir.entries()){
        if(handle.kind==='file'&&/^Consulta_Saldo_GD(?: \(\d+\))?\.xlsx$/i.test(nome))arquivos.push(await handle.getFile());
      }
      if(pasta===dir)await importar(arquivos,auto);
    }catch{
      if(pasta!==dir)return;
      clearInterval(timer);pasta=null;aviso='Pasta indisponível. Conecte a pasta novamente.';redesenhar();
    }
  }
  async function ligarPasta(){
    if(pasta){clearInterval(timer);timer=null;pasta=null;versao++;ocupado=false;aviso='Pasta desconectada.';redesenhar();return;}
    const v=versao;
    try{
      const dir=await showDirectoryPicker({mode:'read'});
      if(v!==versao||!autorizada())return;
      pasta=dir;timer=setInterval(()=>lerPasta(true),300000);
      await lerPasta(false);
    }catch(e){if(e.name!=='AbortError'&&v===versao){aviso='Este navegador não abriu a pasta. Use Importar extratos.';redesenhar();}}
  }
  function montar(){
    const el=$$('cg');if(!el||!autorizada())return;
    if(!dados.length&&!state.copiaPrivada&&consulta!=='falha'){consultar();return;}
    if(tela==='simular')totais();
    const mostrarPonto=e=>{
      const b=e.target.closest('[data-ponto]'),leitura=$$('cgLeitura');
      if(b&&leitura&&autorizada()){
        leitura.textContent=b.getAttribute('aria-label');
        el.querySelector('.cg-trend .cg-em-foco')?.classList.remove('cg-em-foco');
        b.classList.add('cg-em-foco');
      }
    };
    el.onpointerover=mostrarPonto;
    el.addEventListener('focusin',mostrarPonto);
    el.onchange=e=>{
      if(!autorizada())return;
      const id=e.target.id;
      if(id==='cgArquivo'){if(e.target.files?.length)importar([...e.target.files]);return;}
      if(id==='cgMes'){mes=e.target.value;mesFatura='';}
      else if(id==='cgUsina'){filtro=e.target.value;ucFatura=filtro;}
      else if(id==='cgUC')ucFatura=e.target.value;
      else if(id==='cgRef')mesFatura=e.target.value;
      else return;
      aviso='';alteracoes={};redesenhar('#'+id);
    };
    el.oninput=e=>{
      if(e.target.dataset.inversor&&autorizada()){simularInversor(e.target);return;}
      const k=e.target.dataset.cota;if(!k||!autorizada()||!Object.hasOwn(alteracoes,k))return;
      const v=e.target.value.trim();
      alteracoes[k]=/^\d{1,3}([,.]\d{1,5})?$/.test(v)?Number(v.replace(',','.')):NaN;
      const p=periodo();totais();$$('cgEfeito').innerHTML=efeito(p);$$('cgResultado').innerHTML=saida(p);
    };
    el.onclick=e=>{
      const b=e.target.closest('button');if(!b||!autorizada())return;
      const a=b.dataset.cg,m=b.dataset.ciclo;
      if(a==='reler'){limpar();redesenhar();return;}
      if(a==='arquivo'){$$('cgArquivo').click();return;}
      if(a==='pasta'){ligarPasta();return;}
      if(a==='csv'){csv();return;}
      if(a==='faturasCSV'){baixarFaturas();return;}
      const alvo=b.dataset.aba||b.dataset.ir;
      if(alvo){
        aba=alvo;aviso='';
        if(b.dataset.ir==='faturas'){ucFatura=filtro;mesFatura=mes;}
        if(aba==='faturas'&&!mesFatura&&mes===M.ultimo(dados)&&sequenciaFaturas()[0]>mes)mesFatura=sequenciaFaturas()[0];
        redesenhar('[data-aba="'+aba+'"]');
        if(b.dataset.ir)$$('cg').scrollIntoView({block:'start'});
        return;
      }
      if(b.dataset.escala){escala=b.dataset.escala;redesenhar('[data-escala="'+escala+'"]');return;}
      if(b.dataset.fatura){
        mesFatura=b.dataset.fatura;redesenhar('#cgRef');$$('cg').scrollIntoView({block:'start'});return;
      }
      if(a==='reais'){baixarValores();return;}
      aviso='';
      if(m||a==='ultimo'){mes=m||M.ultimo(dados,filtro);mesFatura='';alteracoes={};}
      else if(a==='simular'||a==='painel'){
        if(a==='simular'){usinaAnterior=filtro;filtro='';}else filtro=usinaAnterior;
        tela=a;alteracoes={};
      }
      else if(a==='sugestao'||a==='testar'){
        const s=planoMensal();
        if(s.estado!=='redistribuir'){redesenhar();return;}
        if(a==='testar'){usinaAnterior=filtro;filtro='';tela='simular';}
        alteracoes=s.cotas;
        redesenhar('[data-cg="sugestao"]');
        if(a==='testar')$$('cg').scrollIntoView({block:'start'});
        return;
      }
      else if(a==='restaurar')alteracoes=M.base(periodo());
      else return;
      redesenhar(m?'[data-ciclo="'+m+'"]':a==='simular'||a==='painel'?'.cg-acao':'[data-cg="'+a+'"]');
      if(m&&b.classList.contains('cg-link'))$$('cg').scrollIntoView({block:'start'});
    };
  }
  window.addEventListener('storage',e=>{
    if(!state.copiaPrivada&&sessao&&(e.key===null||e.key==='impresilk_dre_cracha')&&sessao!==AUTH.cracha()){
      limpar();
      const el=$$('cg');
      if(el)el.textContent='A sessão mudou. Atualize o painel para conferir o acesso.';
    }
  });
  return {pagina,montar,limpar};
})();
