/* Dados GD independentes da DRE. Arquivos abertos na sessão, sem gravação no ERP. */
var CemigUI=(()=>{
  'use strict';
  const M=CemigModelo, meses=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const rot=m=>m?meses[+m.slice(5)-1]+'/'+m.slice(0,4):'—';
  const num=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:d}):'—';
  const kwh=n=>Number.isFinite(n)?num(n)+' kWh':'—';
  const pct=n=>n==null?'—':num(n,5)+'%';
  const soma=(a,k)=>M.somar(a,k);
  let portal=null,dados=[],nomes={},mes='',filtro='',tela='painel',alteracoes={},aviso='',corte=0,versao=0,pasta=null,timer=null,ocupado=false;
  const autorizada=()=>!!state.D&&(state.copiaPrivada&&location.protocol==='file:'||!!state.permissoes?.admin&&AUTH.temCracha());
  let consulta='',sessao='',medicoes=[],investimentos={};
  const usina=x=>nomes.usinas?.[x]||'Usina •'+x;
  const conta=x=>(nomes.contas?.[x]||'Conta')+' · '+x;
  const paleta=['#3556ce','#008777','#9b62ca','#c87d11','#4283bc'];
  const cor=id=>paleta[M.usinas(dados).indexOf(id)%paleta.length];
  const ponto=id=>'<i class="cg-ponto" style="background:'+cor(id)+'"></i>';
  const titulo=(id)=>ponto(id)+esc(usina(id));
  const svg=(d)=>'<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  const icones=['M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0','M3 10 12 3l9 7v11H3ZM13 9l-4 5h5l-3 4','M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4','M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8m-8 4h6'];
  function limpar(){
    consulta=sessao='';medicoes=[];investimentos={};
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
      consulta='pronto';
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
    const lista=M.meses(dados).reverse(),usinas=M.usinas(dados);
    return '<div class="cg-topo"><div class="cg-grupo"><label>Ciclo<select id="cgMes">'+lista.map(m=>'<option value="'+m+'"'+escolher(m,mes)+'>'+rot(m)+(M.periodo(dados,m).completo?'':' · parcial')+'</option>').join('')+'</select></label>'+
      (tela==='painel'?'<label>Usina<select id="cgUsina"><option value="">Todas as usinas</option>'+usinas.map(id=>'<option value="'+id+'"'+escolher(filtro,id)+'>'+esc(usina(id))+' · '+id+'</option>').join('')+'</select></label>':'<span>Simulação conjunta · '+usinas.length+' usinas</span>')+'</div>'+
      '<div class="cg-grupo">'+carregar()+'<button class="cg-btn cg-acao" data-cg="'+(tela==='painel'?'simular':'painel')+'">'+(tela==='painel'?svg(icones[2])+' Simular rateio':'← Voltar à geração')+'</button></div></div>';
  }
  const link='<a href="https://atende.cemig.com.br/" target="_blank" rel="noopener noreferrer">Cemig Atende ↗</a>';
  function fontes(){
    return '<details class="cg-caixa cg-info"><summary>Fontes e atualização'+(pasta?' · pasta conectada':'')+'</summary><p>Baixe a consulta de saldo GD de cada geradora no '+link+' e abra os arquivos Consulta_Saldo_GD em Excel. A leitura confere o rateio por ciclo e ignora relatórios repetidos ou exclusivos de recebedoras.</p>'+
      '<p>Geração é a coluna do extrato da Cemig. O total produzido pelas placas requer a medição dos inversores. Transferido é a energia destinada às outras contas. Saldo é o crédito informado no fim do ciclo. Leituras e compensações das recebedoras podem fechar depois da geradora.</p>'+
      '<p>O histórico mostra a última consulta disponível. Arquivos importados e simulações ficam nesta sessão. Nenhuma alteração é enviada à Cemig.</p>'+
      (typeof showDirectoryPicker==='function'?'<button class="cg-btn" data-cg="pasta">'+(pasta?'Desconectar pasta':'Acompanhar pasta de extratos')+'</button><p>Escolha uma pasta dedicada. A cada 5 minutos, com esta seção aberta, ele procura novos extratos GD nessa pasta.</p>':'')+
      '<a target="_blank" rel="noopener noreferrer" href="https://portal.cemig.com.br/wp-content/uploads/2025/02/cartilha-faturamento-gd.pdf#page=17">Regras de distribuição da Cemig ↗</a></details>';
  }
  const dinheiro=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const dataPT=v=>v.split('-').reverse().join('/');
  const tempo=n=>n===null||n===undefined?'Sem base':n===Infinity?'Estável':n===0?'Sem reserva':n<1?(n*30<1?'< 1 dia':Math.round(n*30)+(Math.round(n*30)===1?' dia':' dias')):n>60?'> 60 meses':num(n,1)+(Math.round(n*10)===10?' mês':' meses');
  const unidade=id=>nomes.usinas?.[id]?usina(id)+' · '+id:conta(id);
  function etiqueta(r){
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
      tabela('Histórico por instalação em kWh',['Ciclo','Consumo',r.usina?'Geração':'Crédito','Compensado','Saldo'],valores)+
      '<p>Valores em kWh. O traço indica ausência de leitura confirmada.'+(provisorio?' * Saldo parcial.':'')+'</p></details></section>';
  }
  function saldos(p){
    const mapa=M.reservas(dados,mes);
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
      '<p>Um mês equivale a 30 dias na projeção. A duração começa no saldo indicado e pode mudar com geração, consumo, vencimentos e datas de leitura. A parcela a expirar é apenas a próxima informada. O crédito destinado e a compensação da fatura podem ocorrer em ciclos distintos. Cada saldo é contado uma vez.</p></details></section>';
  }
  function faturas(p){
    if(!portal?.faturas?.length)return '';
    const ano=mes.slice(0,4),f=portal.faturas.filter(l=>l.mes<=mes&&l.mes.startsWith(ano)&&(!filtro||p.ids.includes(l.uc)||p.contas.some(t=>l.uc===t.uc)));
    if(!f.length)return '';
    const ultima=[...new Set(f.map(l=>l.uc))].map(id=>f.filter(a=>a.uc===id).sort((a,b)=>b.mes.localeCompare(a.mes))[0]);
    const incluir=ultima.filter(l=>l.vencimento);
    const base=ano+' · '+f.length+' faturas · '+dinheiro(soma(f,'valor'));
    const extra=portal.semGD?.filter(x=>!mapaAtivo(x,p))||[];
    return '<section class="cg-caixa cg-faturas"><div class="cg-linha"><h2>Faturas e vencimentos</h2><span>Consulta em '+dataPT(portal.consulta)+'</span></div>'+
      '<p>'+base+(incluir.length?' · '+incluir.length+' em débito automático, somando <b>'+dinheiro(soma(incluir,'valor'))+'</b>.':'')+' Valores exibidos até '+rot(mes)+'.</p>'+
      tabela('Última fatura disponível por instalação',['Instalação','Referência','Consumo (kWh)','Fatura','Vencimento','Situação'],ultima.map(l=>[esc(unidade(l.uc)),rot(l.mes),num(l.consumo),dinheiro(l.valor),l.vencimento?dataPT(l.vencimento):'—',esc(l.status)]))+
      '<p>O mês da fatura pode diferir do ciclo GD. Débito automático indica a forma de pagamento. A quitação depende da baixa.</p>'+
      (!filtro&&extra.length?'<p>'+extra.map(x=>esc(conta(x))).join(', ')+' · sem registros de saldo GD na consulta de '+dataPT(portal.consulta)+'.</p>':'')+
      '<details class="cg-metodo"><summary>Histórico das faturas de '+ano+'</summary>'+
      tabela('Valores das faturas em reais',['Instalação',...meses.slice(0,+mes.slice(5)),'Total'],ultima.map(l=>{const linhas=f.filter(t=>t.uc===l.uc);return [esc(unidade(l.uc)),...meses.slice(0,+mes.slice(5)).map((_,i)=>{const a=linhas.find(t=>+t.mes.slice(5)===i+1);return a?dinheiro(a.valor):'—';}),dinheiro(soma(linhas,'valor'))];}))+
      '<p>O traço indica que a consulta não trouxe fatura para aquele mês.</p></details>'+
      (!filtro&&portal.encerrados?.length?'<details class="cg-metodo"><summary>Contratos encerrados na consulta · '+portal.encerrados.length+'</summary><p>'+portal.encerrados.map(uc=>esc(conta(uc))).join(' / ')+'.</p><p>O último saldo histórico de uma conta encerrada não entra na reserva das contas ativas.</p></details>':'')+'</section>';
  }
  function mapaAtivo(x,p){return p.ids.includes(x)||p.contas.some(t=>t.uc===x);}
  function resumo(p){
    const texto=p.completo?p.validos.length+' de '+p.ids.length+' usinas conferidas':'Parcial · '+p.validos.length+' de '+p.ids.length+' usinas';
    const cards=[['Geração no extrato',p.geracao,texto],['Compensada nas usinas',p.compensacao,'Na própria instalação'],['Distribuída às contas',p.transferido,p.geracao>0?pct(Math.round(1000*p.transferido/p.geracao)/10)+' da geração no extrato':'Sem base para percentual'],['Contas beneficiárias',p.validos.length?p.contas.length:null,'Sem repetir contas em comum']];
    return '<div class="cg-cards">'+cards.map(([t,v,l],i)=>'<div class="cg-caixa cg-card"><span><i>'+svg(icones[i])+'</i>'+t+'</span><strong>'+num(v)+(i<3&&v!=null?' <small>kWh</small>':'')+'</strong><small>'+esc(l)+'</small></div>').join('')+'</div>';
  }
  function producao(p){
    const referencia=p.ids.map(id=>M.desempenho(dados,mes,id)).sort((a,b)=>(a.variacao??Infinity)-(b.variacao??Infinity));
    const sinal=n=>n>0?'+':'';
    const dif=(a,b)=>a==null||!b?'—':sinal(a-b)+num(100*(a/b-1),1)+'%';
    return '<section class="cg-desempenho"><div class="cg-linha"><h2>Geração e alertas por usina</h2><span>Referência mensal · até 12 ciclos anteriores</span></div>'+
      '<div class="cg-dupla">'+referencia.map(r=>{
        const v=r.variacao,neg=v<0;
        const desc={pendente:'Leitura pendente',zerada:'Geração zerada',revisar:'Conferir geração',abaixo:'Abaixo da média',normal:'Na média ou acima',insuficiente:'Sem referência'}[r.nivel];
        const comparacao=v==null?desc:sinal(v)+num(v,1)+'%';
        const txt=r.diferenca==null?desc:kwh(Math.abs(r.diferenca))+(neg?' abaixo':r.diferenca>0?' acima':' de diferença')+' da média';
        return '<div class="cg-caixa cg-producao" data-nivel="'+r.nivel+'" data-usina="'+r.usina+'"><div class="cg-linha"><h3>'+titulo(r.usina)+'</h3><b>'+comparacao+'</b></div>'+
          '<div class="cg-medida"><strong>'+kwh(r.atual)+'</strong><span>Média de '+r.n+' ciclos · <b>'+kwh(r.media)+'</b></span></div>'+
          '<div class="cg-meta" aria-hidden="true"><i style="background:'+cor(r.usina)+';width:'+(r.media?Math.min(100,(r.atual||0)*80/r.media):0)+'%"></i></div>'+
          '<div class="cg-sinal">'+(r.nivel==='zerada'?'Sem geração no ciclo conferido. ':'')+txt+(r.seguidos>1?' · '+r.seguidos+' ciclos seguidos':'')+'</div>'+
          '<div class="cg-legenda">'+rot(M.ant(mes))+' · '+dif(r.atual,r.anterior)+' &nbsp; / &nbsp; '+rot(M.ant(mes,12))+' · '+dif(r.atual,r.homologo)+'</div></div>';
      }).join('')+'</div>'+
      '<details class="cg-metodo"><summary>Como avaliar uma queda de geração</summary><p>O marcador na barra indica a média de até 12 meses anteriores da mesma usina. Exigimos ao menos três leituras completas. As duas variações menores comparam o ciclo escolhido ao mês anterior e ao mesmo mês do ano passado.</p>'+
      '<p>Qualquer queda aparece no painel. Uma queda de 15% ou mais, dois ciclos seguidos abaixo da média ou geração zerada pedem conferência prioritária. Leituras pendentes ficam separadas.</p>'+
      '<p>O extrato GD informa a energia registrada pela Cemig. Para investigar uma queda, compare os dias de leitura, a geração no aplicativo do inversor, os alertas de indisponibilidade e o consumo local no mesmo intervalo. A medição da rede não comprova falha nas placas.</p></details></section>';
  }
  const estimar=()=>M.valorGeracao(dados,mes,filtro,medicoes,investimentos);
  function valores(){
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
    const r=estimar();
    const dec=v=>Number.isFinite(v)?String(v).replace('.',','):'';
    const linhas=[['Ciclo','Usina','Injeção (kWh)','Tarifa convencional (R$/kWh)','Estimativa bruta (R$)','Crédito local na fatura (R$)','Situação']];
    for(const l of r.linhas)for(const p of l.partes){
      const nome=String(usina(p.usina)).replace(/^[\s=+@-]+/,'').replaceAll('"','""');
      linhas.push([p.mes,'"'+nome+'"',dec(p.geracao),dec(p.taxa),dec(p.valor),dec(p.credito),p.conflito?'Revisar':p.geracao==null?'Sem leitura':p.taxa==null?'Sem tarifa':'Medido']);
    }
    download('Cemig-valores-'+mes+'.csv','\uFEFF'+linhas.map(l=>l.join(';')).join('\r\n'),'text/csv;charset=utf-8');
  }
  function comparativo(){
    const ciclos=M.meses(dados),fim=ciclos.at(-1);
    const inicial=mes.slice(0,4)===ciclos[0].slice(0,4);
    const ref=inicial&&fim.slice(0,4)!==mes.slice(0,4)?(Number(mes.slice(0,4))+1)+'-12':mes;
    const c=M.compararAnos(dados,ref,filtro,medicoes);
    const pares=c.linhas.filter(l=>l.delta!=null);
    const cab='<div class="cg-linha"><h2>Geração de '+c.ano+' × '+c.anterior+'</h2><span>'+esc(filtro?usina(filtro):'Todas as usinas')+' · kWh</span></div>';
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
      '<div class="cg-meses"><table aria-label="Geração mensal comparada em kWh"><thead><tr><th>Mês</th><th><i></i>'+c.anterior+'</th><th><i></i>'+c.ano+'</th><th class="cg-par" aria-hidden="true"></th><th>Δ kWh</th><th>Var. %</th></tr></thead>'+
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
    return '<section class="cg-caixa cg-graf"><div class="cg-linha"><h2>Geração mensal</h2><span>kWh</span></div><div class="cg-legenda">'+p.ids.map(id=>'<span>'+titulo(id)+'</span>').join('')+'</div><div class="cg-barras">'+barras+'</div><div class="cg-legenda">'+rot(ciclos[0].mes)+' a '+rot(fim)+(ciclos.some(c=>!c.completo)?' · * Leitura parcial':'')+'</div><div class="cg-resumo">'+p.ids.map(id=>'<div>'+titulo(id)+'<strong>'+kwh(p.validos.find(r=>r.usina===id)?.geracao)+'</strong></div>').join('')+'</div></section>';
  }
  function distribuicao(p){
    const mapa=M.reservas(dados,mes);
    const itens=p.contas.map(t=>{
      const r=mapa[t.uc];
      const peso=p.transferido?100*t.recebido/p.transferido:null;
      return '<details class="cg-conta"><summary><span>'+esc(conta(t.uc))+'</span><strong>'+kwh(t.recebido)+'</strong><em>'+pct(peso==null?null:Math.round(peso*10)/10)+'</em><span class="cg-faixa">'+t.origens.map(l=>'<i style="width:'+(p.transferido?100*l.recebido/p.transferido:0)+'%;background:'+cor(l.usina)+'"></i>').join('')+'</span><small class="cg-compacto">'+(r&&r.saldo!=null?'Saldo '+rot(r.mes)+(r.provisorio?' parcial':'')+' · '+kwh(r.saldo)+' <b>'+tempo(r.com)+'</b>':'Saldo a conferir')+'</small></summary>'+
        t.origens.map(l=>'<div class="cg-linha"><span>'+titulo(l.usina)+' · cota '+pct(l.quota)+'</span><b>'+kwh(l.recebido)+'</b></div>').join('')+
        '<p>'+(t.conflito?'Há informações divergentes para esta conta.':(t.leitura?'Consumo '+kwh(t.consumo)+' · Compensação '+kwh(t.compensacao):'Consumo sem leitura confirmada')+(t.leitura||t.saldo?' · Saldo informado '+kwh(t.saldo):'')+(t.expirar>0?' · A expirar '+kwh(t.expirar)+' em '+rot(t.vencimento):''))+'</p></details>';
    }).join('');
    return '<section class="cg-caixa"><div class="cg-linha"><h2>Créditos por conta</h2><span>'+rot(mes)+'</span></div><p>Parcela do total distribuído. Abra uma conta para ver as cotas por usina.</p>'+(itens||'<p>Sem distribuição confirmada neste ciclo.</p>')+'</section>';
  }
  const tabela=(rotulo,colunas,linhas)=>'<div class="g-scroll" role="region" tabindex="0" aria-label="'+esc(rotulo)+'"><table class="g-table"><thead><tr>'+colunas.map((k,i)=>'<th scope="col" class="'+(i?'g-num':'')+'">'+esc(k)+'</th>').join('')+'</tr></thead><tbody>'+linhas.map(r=>'<tr><th scope="row">'+r[0]+'</th>'+r.slice(1).map(t=>'<td class="g-num">'+t+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function historico(){
    const ps=M.meses(dados).reverse().map(m=>M.periodo(dados,m,filtro));
    const cab=['Ciclo','Geração','Compensada','Transferida','Leitura'];
    const ultimos=ps.filter(r=>r.completo).slice(0,12);
    const total=ultimos.length?'<div class="cg-fecho">'+ultimos.length+' ciclos completos · '+rot(ultimos.at(-1).mes)+' a '+rot(ultimos[0].mes)+' · Geração de '+kwh(soma(ultimos,'geracao'))+' · Compensação de '+kwh(soma(ultimos,'compensacao'))+' · Distribuição de '+kwh(soma(ultimos,'transferido'))+'</div>':'';
    return '<details class="cg-caixa cg-info"><summary>Histórico mensal por usina e conta</summary>'+total+
      '<div class="cg-linha"><p>Valores em kWh. Meses parciais mostram somente as usinas conferidas.</p><button class="cg-btn" data-cg="csv">Baixar CSV</button></div>'+
      tabela('Geração por mês em kWh',cab,ps.map(r=>['<button class="cg-link" data-ciclo="'+r.mes+'">'+rot(r.mes)+'</button>',num(r.geracao),num(r.compensacao),num(r.transferido),r.completo?'Conferida':'Parcial']))+
      '<h3>Recebimento por conta · kWh</h3>'+M.usinas(dados).filter(id=>!filtro||filtro===id).map(id=>{
        const linhas=ps.map(p=>p.validos.find(l=>l.usina===id)).filter(Boolean);
        const contas=[...new Set(linhas.flatMap(l=>l.contas.map(t=>t.uc)))].sort();
        return '<h4>'+titulo(id)+'</h4>'+tabela('Créditos mensais', ['Ciclo',...contas.map(conta)],linhas.map(l=>[rot(l.mes),...contas.map(id=>num(l.contas.find(c=>c.uc===id)?.recebido))]));
      }).join('')+'</details>';
  }
  function csv(){
    const linhas=[['Ciclo','Usina','Instalação final','Conta','UC final','Cota da usina (%)','Recebido (kWh)','Geração da usina (kWh)','Compensado na usina (kWh)','Transferido (kWh)','Situação']];
    for(const g of dados.filter(g=>!filtro||g.usina===filtro)){
      linhas.push([g.mes,usina(g.usina),'UC '+g.usina,'Total da geradora','','','',...['geracao','compensacao','transferido'].map(k=>g.completo?num(g[k]):''),g.completo?'Conferida':'A conferir']);
      if(g.completo)for(const t of g.contas)linhas.push([g.mes,usina(g.usina),'UC '+g.usina,conta(t.uc),'UC '+t.uc,num(t.quota,5),num(t.recebido),'','','','Recebimento']);
    }
    const texto=linhas.map(r=>r.map(c=>'"'+String(c).replaceAll('"','""')+'"').join(';')).join('\r\n');
    download('Cemig-GD-'+(filtro||'usinas')+'-'+M.meses(dados).at(-1)+'.csv','\uFEFF'+texto,'text/csv;charset=utf-8');
  }
  function orientar(p,s){
    const ref=s.ref;
    if(!ref||!s.passos.length)return '<p>'+(ref?'Não foi identificado ajuste entre as contas atuais com reserva suficiente.':'Sem dois ciclos consecutivos de consumo confirmado para todas as contas. Ajuste os percentuais apenas para simular.')+'</p>';
    return '<p>'+s.passos.map(t=>'<b>'+esc(usina(t.usina))+'</b> · Teste transferir '+num(t.pontos)+' pontos percentuais de '+esc(conta(t.de))+' para '+esc(conta(t.para))+'.').join(' ')+'</p>'+
      '<p>Referência de consumo médio de '+rot(ref.inicio)+' e '+rot(ref.fim)+' e saldo ao fim do segundo mês. Limite simulado de 10 pontos por usina. Confira as leituras mais recentes antes de decidir.</p>';
  }
  function saida(p,s){
    const calc=M.simular(p,alteracoes);
    if(calc.erro)return '<div class="cg-alerta" role="alert">'+esc(calc.erro)+'</div>';
    const atual=M.reservas(dados,mes),novo=M.reservas(dados,mes,alteracoes);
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
    const s=M.sugerir(dados,p);
    if(!Object.keys(alteracoes).length)alteracoes=M.base(p);
    return '<section class="cg-caixa cg-sug"><div class="cg-linha"><h2>Redistribuição para um próximo ciclo</h2><span>Simulação · '+rot(mes)+'</span></div>'+
      orientar(p,s)+'<div class="cg-grupo">'+(s.passos.length?'<button class="cg-btn cg-acao" data-cg="sugestao">Testar sugestão</button>':'')+
      '<button class="cg-btn" data-cg="restaurar">Repor cotas do extrato</button></div><div id="cgEfeito" aria-live="polite" style="grid-column:1/-1">'+efeito(p)+'</div></section>'+
      '<div class="cg-dupla">'+p.validos.map(g=>'<section class="cg-caixa"><div class="cg-linha"><h2>'+titulo(g.usina)+'</h2><b>'+kwh(g.transferido)+'</b></div>'+
        '<p>Instalação •'+g.usina+' · '+(g.quota?pct(g.quota)+' mantidos na usina':'A soma das cotas deve ser 100%')+'</p>'+
        g.contas.map(t=>{
          const chave=M.chave(g.usina,t.uc);
          return '<label class="cg-cota"><span>'+esc(conta(t.uc))+'<small>Cota no extrato · '+pct(t.quota)+'</small></span><input aria-label="'+esc(usina(g.usina)+' · '+conta(t.uc)+' em %')+'" inputmode="decimal" type="text" maxlength="9" data-cota="'+chave+'" value="'+(Number.isFinite(alteracoes[chave])?num(alteracoes[chave],5):'')+'"> %</label>';
        }).join('')+'<div class="cg-linha"><span>Total da usina</span><strong data-total="'+g.usina+'"></strong></div></section>').join('')+'</div>'+
      '<section class="cg-caixa"><h2>Impacto por conta</h2><div id="cgResultado" aria-live="polite">'+saida(p,s)+'</div>'+
      '<p>Os kWh simulados usam o excedente deste ciclo. A duração usa médias de três ciclos e as cotas indicadas. O asterisco identifica um saldo parcial. A simulação mantém o saldo na conta original. Confira os saldos com leitura pendente antes de decidir.</p><b>Nenhuma solicitação é enviada à Cemig.</b></section>';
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
    const u=M.meses(dados).at(-1),a=M.periodo(dados,u,filtro),parcial=!a.completo;
    const posterior=parcial&&u>mes?' <button class="cg-link" data-ciclo="'+u+'">'+rot(u)+' parcial · ver leitura</button>':'';
    const nota=p.completo?'':'<div class="cg-alerta">Parcial · '+p.faltam.map(t=>esc(usina(t))).join(', ')+' sem fechamento. '+(p.validos.length?'Totais apenas das geradoras conferidas.':'Sem valores consolidados.')+' <button data-cg="ultimo" class="cg-link">Último ciclo completo</button></div>';
    return '<div class="cg-origem">Saldo GD · Cemig · '+(p.completo?'Geração e rateio conferidos':'Leitura parcial')+(corte?' · Dados de '+new Date(corte).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):'')+posterior+'</div>'+nota+
      resumo(p)+valores()+producao(p)+comparativo()+'<div class="cg-dupla">'+grafico(p)+distribuicao(p)+'</div>'+
      '<section class="cg-caixa"><div class="cg-linha"><h2>Usinas e rateio</h2><span>Créditos de '+rot(p.mes)+'</span></div>'+
      p.ids.map(id=>{
        const g=p.validos.find(l=>l.usina===id),r=M.reservas(dados,mes)[id];
        return '<div class="cg-usina"><span><b>'+titulo(id)+'</b><small>Instalação •'+id+'</small></span><span>'+ (g?'Distribuído <b>'+kwh(g.transferido)+'</b><small>Saldo '+kwh(g.saldo)+' · '+tempo(r.com)+'</small>':'Sem fechamento')+'</span><div>'+(g?.contas||[]).map(c=>'<span>'+esc(conta(c.uc))+' <b>'+pct(c.quota)+'</b></span>').join('')+'</div></div>';
      }).join('')+'</section>'+saldos(p)+faturas(p)+historico();
  }
  function pagina(){
    if(!autorizada()){limpar();return '<div class="cg-caixa">O acesso aos extratos de energia é restrito à administração financeira.</div>';}
    iniciar();
    if(!dados.length&&!state.copiaPrivada&&consulta!=='falha')return '<div id="cg" class="g-body"><section class="cg-caixa" role="status">Consultando os extratos de geração e os saldos das unidades…</section></div>';
    const corpo=dados.length?topo()+(tela==='painel'?painel(periodo()):simulador(periodo())):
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
      dados=unidos;corte=data;mes=M.ultimo(dados);filtro='';tela='painel';alteracoes={};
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
    el.onchange=e=>{
      if(!autorizada())return;
      const id=e.target.id;
      if(id==='cgArquivo'){if(e.target.files?.length)importar([...e.target.files]);return;}
      if(id==='cgMes')mes=e.target.value;
      else if(id==='cgUsina')filtro=e.target.value;
      else return;
      aviso='';alteracoes={};redesenhar('#'+id);
    };
    el.oninput=e=>{
      const k=e.target.dataset.cota;if(!k||!autorizada()||!Object.hasOwn(alteracoes,k))return;
      const v=e.target.value.trim();
      alteracoes[k]=/^\d{1,3}([,.]\d{1,5})?$/.test(v)?Number(v.replace(',','.')):NaN;
      const p=periodo();totais();$$('cgEfeito').innerHTML=efeito(p);$$('cgResultado').innerHTML=saida(p,M.sugerir(dados,p));
    };
    el.onclick=e=>{
      const b=e.target.closest('button');if(!b||!autorizada())return;
      const a=b.dataset.cg,m=b.dataset.ciclo;
      if(a==='reler'){limpar();redesenhar();return;}
      if(a==='arquivo'){$$('cgArquivo').click();return;}
      if(a==='pasta'){ligarPasta();return;}
      if(a==='csv'){csv();return;}
      if(a==='reais'){baixarValores();return;}
      aviso='';
      if(m||a==='ultimo'){mes=m||M.ultimo(dados,filtro);alteracoes={};}
      else if(a==='simular'||a==='painel'){tela=a;filtro='';alteracoes={};}
      else if(a==='sugestao'){alteracoes=M.sugerir(dados,periodo()).cotas;}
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
