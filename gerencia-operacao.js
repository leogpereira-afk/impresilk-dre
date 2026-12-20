// Consulta do realizado e da posição de títulos. Os saldos já são líquidos de baixas.
// Os quadros são apurados antes de pesquisa visual, ordenação e paginação.
(() => {
  'use strict';
  const txt = v => String(v ?? '').trim();
  const normal = v => txt(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const cent = n => Number.isFinite(n) ? Math.round(n*100) : null;
  const soma = (xs,fn=x=>x.valor) => xs.reduce((a,x)=>a+cent(fn(x)),0)/100;
  const diff = (a,b) => Number.isFinite(a) && Number.isFinite(b) ? (cent(a)-cent(b))/100 : null;
  const data = v => /^\d{4}-\d\d-\d\d$/.test(v || '') ? v.split('-').reverse().join('/') : '—';
  const hora = v => v && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}) : 'sem hora de coleta';
  const depois = (d,n) => data(d)==='—' || !Number.isFinite(Date.parse(d)) ? null : new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
  const dinheiro = (ctx,v) => Number.isFinite(v) ? ctx.money(v) : 'Não apurado';
  const razao = (v,t) => Number.isFinite(v) && t>0 ? (100*v/t).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:2})+'%' : 'Sem base';
  const idOk = v => !!txt(v) && !/^(none|null|nao informad[ao]|undefined)$/i.test(normal(v));
  const noPeriodo = (d,p) => (!p.de || d>=p.de) && (!p.ate || d<=p.ate);
  const porConta = (code,c) => code===c || code?.startsWith(c+'.');
  const opcoes = (xs,nome='Todos') => [['',nome], ...[...new Set(xs.filter(Boolean))].sort(new Intl.Collator('pt-BR',{numeric:true}).compare).map(s=>[s,s])];
  const quadro = (title,value,sub,detail,action) => ({title,value,sub,detail,action});
  const texto = (ctx,t,w=false) => '<p class="'+(w?'g-warn':'g-note')+'">'+ctx.esc(t)+'</p>';
  const box = (t,s) => '<section class="g-box"><h2>'+t+'</h2>'+s+'</section>';
  const tools = s => '<div class="g-tools">'+s+'</div>';
  const grade = (ctx,h,linhas) => linhas.length ? ctx.table(h,linhas.map(l=>l.map(v=>ctx.esc(v??'—')))) : texto(ctx,'Sem registros detalhados neste recorte.');
  const resumo = (ctx,lista) => grade(ctx,['Informação','Valor'],lista);
  const filtro = (ctx,id) => {
    const p=ctx.params||{};
    const set=(k,v)=>ctx.go(id,{...p,[k]:v,pagina:0});
    return {
      select:(k,n,opts)=>ctx.select(n,opts,p[k] || opts[0][0],v=>set(k,v)),
      input:(k,n,t='text')=>ctx.input(n,p[k]||'',v=>set(k,v),t),
      limpar:()=>ctx.btn('Limpar filtros',()=>ctx.go(id,id==='pessoas'?{papel:p.papel}:{})),
      ativos:campos=>Object.entries(campos).filter(([k])=>p[k]).map(([k,v])=>ctx.btn(v+' · '+(data(p[k])!=='—'?data(p[k]):p[k])+' ×',()=>set(k,''))).join('')
    };
  };
  function paginar(ctx,id,itens,cabecalho,colunas,detalhe) {
    const tam=40, p=ctx.params||{}, total=Math.max(1,Math.ceil(itens.length/tam)), pagina=Math.min(total-1,Math.max(0,Number.parseInt(p.pagina,10)||0));
    const subset=itens.slice(pagina*tam,pagina*tam+tam);
    const btnPag=(n,s)=>ctx.btn(s,()=>ctx.go(id,{...p,pagina:n}));
    const pager=tools((pagina>0?btnPag(pagina-1,'Anterior'):'')+texto(ctx,itens.length+' registro(s) · Página '+(pagina+1)+' de '+total)+(pagina+1<total?btnPag(pagina+1,'Próxima'):''));
    const grid=subset.length ? ctx.table(['Ficha',...cabecalho],subset.map(x=>[ctx.btn('Abrir',()=>detalhe(x)),...colunas(x).map(v=>ctx.esc(v??'—'))])) : texto(ctx,'Nenhum registro no detalhe para essa seleção.');
    return pager+grid;
  }
  function chaveEvento(e) {
    return [e.empresa,e.tituloId,e.pagamentoId].every(idOk) ? JSON.stringify([txt(e.empresa),e.natureza,txt(e.tituloId),txt(e.parcela),txt(e.pagamentoId)]) : null;
  }
  function vinculo(e,reg) {
    if (!e.contaGerencial || !reg.trilhaClassificacao?.versao || reg.trilhaClassificacao.versao!==e.regraClassificacao) return '';
    return txt(e.contaGerencial);
  }
  // Títulos de receita operacional são rateados por produto no ERP. A falta do
  // vínculo pagamento/produto não prova que a venda ficou sem classificação.
  function motivo(e) {
    if (porConta(e.contaGerencial,'1.7')) return 'Entrada a identificar';
    if (porConta(e.contaGerencial,'2.99')) return 'Saída pendente de detalhamento';
    if (e.contaGerencial) return '';
    if (!e.mapa) return 'Versão gerencial ausente';
    return e.natureza==='entrada' && e.ordensServico.length ? 'Sem vínculo individual ao produto' : 'Sem vínculo gerencial confirmado';
  }
  const chaveSuspeita = e=>JSON.stringify([e.empresa,e.natureza,e.data,cent(e.valor),e.contaOrigem,e.contraparteId]);
  function movimentos(ctx) {
    const meses = ctx.f?.labels?.length ? ctx.f.labels : [ctx.periodo];
    const registros = meses.map(l=>ctx.records?.find(x=>x.label===l) || ctx.f?.itens?.find(i=>i.label===l)?.reg);
    const itens=[], fortes=new Map(), semelhantes=new Map(), suspeitas=[], resumos=[], semTrilha=[], suspensos=[];
    let invalidos=0;
    registros.forEach((reg,i)=>{
      if(!reg) {suspensos.push(meses[i]);return;}
      const entrada=reg.cells?.find(c=>c.code==='1')?.value, saida=reg.cells?.find(c=>c.code==='2')?.value;
      if(Number.isFinite(entrada) && Number.isFinite(saida)) resumos.push({periodo:reg.label,entrada,saida});
      if(!reg.eventos?.length) {semTrilha.push(reg.label);return;}
      for (const e of reg.eventos) {
        if(!e || !['entrada','saida'].includes(e.natureza) || cent(e.valor)==null || data(e.data)==='—') {invalidos++;continue;}
        const contaGerencial=vinculo(e,reg), mapa=!!reg.trilhaClassificacao?.versao;
        const x={...e, contaGerencial, mapa, periodo:reg.label, em:reg.qualidade?.coletadoEm||reg.atualizadoEm, conciliado:reg.qualidade?.conciliado===true,
          nomeGerencial:contaGerencial ? reg.cells?.find(c=>c.code===contaGerencial)?.name : '',
          ordensServico:[...new Set((Array.isArray(e.ordensServico)?e.ordensServico:[]).map(txt).filter(Boolean))]};
        x.motivo=motivo(x);
        const key=chaveEvento(x), existente=key && fortes.get(key);
        if(existente) {
          existente.repeticoes.push(x);
          if(existente.data===x.data && cent(existente.valor)===cent(x.valor) && existente.contaGerencial===x.contaGerencial) {
            existente.ordensServico=[...new Set([...existente.ordensServico,...x.ordensServico])];
            continue;
          }
          x.conflito=existente.conflito=true;
        } else if(key) { x.repeticoes=[];fortes.set(key,x); }
        itens.push(x);
        const s=chaveSuspeita(x);
        if(!semelhantes.has(s)) semelhantes.set(s,[]);
        semelhantes.get(s).push(x);
      }
    });
    for(const x of fortes.values()) if(x.repeticoes.length) suspeitas.push({motivo:x.conflito?'ID repetido com dados divergentes · revisar':'Mesmo ID e valor · repetição descontada',itens:[x,...x.repeticoes]});
    for(const xs of semelhantes.values()) if(xs.length>1) suspeitas.push({motivo:'Mesmo dia, natureza, conta e valor · revisar',itens:xs});
    for(const [i,g] of suspeitas.entries()) for(const x of g.itens) (x.suspeitas ||= []).push(i+1);
    const pares = new Map();
    for (const x of itens) if (x.transferenciaConfirmada===true && idOk(x.transferenciaId)) {
      const chave=txt(x.transferenciaId);
      if(!pares.has(chave))pares.set(chave,[]);
      pares.get(chave).push(x);
    }
    for (const par of pares.values()) if (par.length===2 && par[0].natureza!==par[1].natureza && cent(par[0].valor)===cent(par[1].valor)) {
      for(const x of par)x.interna=true;
    }
    const elegiveis=itens.filter(e=>!e.interna);
    const valores = natureza => itens.length ? soma(elegiveis.filter(x=>x.natureza===natureza)) : null;
    const somaResumo = k=>resumos.length ? soma(resumos,r=>r[k]) : null;
    const resumoEntradas=somaResumo('entrada'), resumoSaidas=somaResumo('saida'), somenteResumo=!itens.length && resumos.length>0;
    const entradas=somenteResumo?resumoEntradas:valores('entrada'), saidas=somenteResumo?resumoSaidas:valores('saida'), liquido=diff(entradas,saidas);
    const completa=!suspensos.length&&!semTrilha.length&&!invalidos&&resumos.length===meses.length&&
      diff(soma(itens.filter(x=>x.natureza==='entrada')),resumoEntradas)===0 && diff(soma(itens.filter(x=>x.natureza==='saida')),resumoSaidas)===0;
    return {itens,entradas,saidas,liquido,completa,somenteResumo,suspeitas,semTrilha,suspensos,resumos,resumoEntradas,resumoSaidas,invalidos};
  }

  function carteira(papel,d) {
    const pagar=papel==='pagar', vazio={disponivel:false,aberto:null,vencido:null,hoje:null,proximos:null,completa:false,titulos:[],provisoes:[],antigas:[],semData:[],dados:d};
    if(!d?.disponivel || !d.totais)return vazio;
    const detalhada=Array.isArray(d.detalhes), base=d.posicao?.base, em=d.posicao?.em, ate=depois(d.posicao?.carga,pagar?60:90);
    const detalhes=detalhada?d.detalhes:(pagar?d.titulos:d.titulosVencidos)||[];
    const status=k=>detalhes.filter(x=>x.status===k);
    const titulos=detalhada?status('aberto'):detalhes.map(x=>({...x,nome:pagar?x.fornecedor:x.cliente,status:'aberto'}));
    const quantidade=pagar?d.totais.quantidade:d.totais.titulos;
    const aberto=pagar?d.totais.titulos:d.totais.aberto;
    const subtotal=soma(titulos), restante=diff(aberto,subtotal);
    const completa=quantidade===titulos.length && restante===0 && titulos.every(t=>cent(t.valor)!=null && Number.isInteger(t.dias));
    const somaSe=test=>completa ? soma(titulos.filter(test)) : null;
    const vencido=pagar?(Array.isArray(d.grupos) && d.grupos.length && d.grupos.every(g=>Number.isFinite(g.vencido)) ? soma(d.grupos,g=>g.vencido) : somaSe(t=>t.dias>0)) : d.totais.vencido;
    return {disponivel:true,dados:d,base,em,ate,titulos,completa,detalhada,quantidade,aberto,vencido,subtotal,restante,
      hoje:ate>=base?somaSe(t=>t.dias===0):null,proximos:ate>=depois(base,7)?somaSe(t=>t.dias<0 && t.dias>=-7):null,
      provisoes:status('provisao'),antigas:status('antiga'),semData:status('semData')};
  }
  function posicao(ctx) {
    const consultar=(fonte,extra={})=>ctx.load(fonte,async()=>{
      const r=await api('indicadores',{fonte,...extra});
      if(!r?.ok || r.fonte!==fonte)throw Error(r?.erro||'Fonte financeira indisponível.');
      return r;
    });
    const a=consultar('capitalGiro',{detalhar:true}), giro=a.data;
    const b=giro?.carteiras || a.loading ? {} : consultar('recebiveis');
    return {pagar:carteira('pagar',giro?.carteiras?.pagar||giro?.pagar),receber:carteira('receber',giro?.carteiras?.receber||b.data),giro,
      loading:!!(a.loading||b.loading),error:a.error || b.error || null};
  }
  function dashboard(ctx) {
    const {pagar:p,receber:r,loading}=posicao(ctx);
    const valor=(n)=>n==null&&loading?'Consultando…':dinheiro(ctx,n);
    const fim=depois(p.base,7);
    const curto=p.hoje==null || p.proximos==null ? null : (cent(p.hoje)+cent(p.proximos))/100;
    return [
      quadro('Recebíveis vencidos',valor(r.vencido),razao(r.vencido,r.aberto)+' · '+data(r.base),
        ()=>texto(ctx,'Saldo vencido sobre '+dinheiro(ctx,r.aberto)+' em aberto. Posição de '+hora(r.em)+'. Valores anteriores ao corte ficam fora.')+
          grade(ctx,['Cliente','Atraso','Saldo'],r.titulos.filter(t=>t.dias>0).sort((a,b)=>b.dias-a.dias).slice(0,8).map(t=>[t.nome,t.dias+' dias',ctx.money(t.valor)])),
        ()=>ctx.go('receber',{faixa:'vencido',ordem:'atraso'})),
      quadro('Pagamentos próximos',valor(curto),curto==null?'Falta agenda completa':'Hoje a '+data(fim),
        ()=>texto(ctx,'Posição de '+hora(p.em)+'. Inclui hoje e os sete dias seguintes. Sem atrasados e provisões.')+
          resumo(ctx,[['Hoje',dinheiro(ctx,p.hoje)],['D+1 a D+7',dinheiro(ctx,p.proximos)]])+
          grade(ctx,['Vence em','Credor','Saldo'],p.titulos.filter(t=>t.dias<=0&&t.dias>=-7).sort((a,b)=>b.dias-a.dias).slice(0,10).map(t=>[data(t.vencimento),t.nome,ctx.money(t.valor)])),
        ()=>ctx.go('pagar',{de:p.base,ate:fim}))
    ];
  }
  function lancamentos(ctx) {
    const m=movimentos(ctx), p=ctx.params||{}, id='lancamentos', ui=filtro(ctx,id);
    const altera=patch=>ctx.go(id,{...p,...patch,pagina:0});
    const semVinculo=x=>x.mapa && !!x.motivo && x.motivo!=='Sem vínculo individual ao produto';
    const atende=x=>(!p.natureza || x.natureza===p.natureza) && noPeriodo(x.data,p)
      && (!p.conta || (p.conta==='sem'? !x.contaGerencial : porConta(x.contaGerencial,p.conta)))
      && (!p.os || x.ordensServico.some(o=>normal(o)===normal(p.os)))
      && (!p.origem || x.contaOrigem===p.origem)
      && (!p.revisao || (p.revisao==='sem'?semVinculo(x):p.revisao==='mapa'?!x.mapa:p.revisao==='pares'?x.interna:x.suspeitas?.length));
    const escopo=m.itens.filter(atende), xs=escopo.filter(x=>!x.interna);
    const filtrado=!!(p.natureza||p.conta||p.os||p.de||p.ate||p.origem||p.revisao);
    const tem=m.itens.length>0, soResumo=m.somenteResumo&&!filtrado;
    const valor=(n)=>dinheiro(ctx,n);
    const porLado=k=>tem?soma(xs.filter(x=>x.natureza===k)):soResumo?(k==='entrada'?m.entradas:m.saidas):null;
    const entrada=porLado('entrada'),saida=porLado('saida'),liquido=diff(entrada,saida);
    const sem=xs.filter(semVinculo), semMapa=xs.filter(x=>!x.mapa), temMapa=m.itens.some(x=>x.mapa);
    const semValor=temMapa&&(!xs.length||xs.length>semMapa.length)?soma(sem,x=>Math.abs(x.valor)):null;
    const grupos=[...new Set(escopo.flatMap(x=>x.suspeitas||[]))].map(i=>m.suspeitas[i-1]);
    const rotulo=soResumo?'Resumo do período':m.completa?'Baixas do período':'Subtotal disponível';
    const nomeConta=x=>x.contaGerencial?[x.contaGerencial,x.nomeGerencial].filter(Boolean).join(' · '):'Sem vínculo';
    const titulo=x=>idOk(x.tituloId)?x.tituloId:'Sem ID';
    const origem=x=>[x.contaOrigem,x.nomeConta].filter(Boolean).join(' · ')||'Sem conta de origem';
    const tipo=x=>x.natureza==='entrada'?'Entrada':'Saída';
    const detalhe=itens=>texto(ctx,'Mubisys · '+rotulo+' · '+hora(ctx.f?.atualizadoEm)+'. Baixas por data, sem duplicar O.S. vinculadas. O extrato bancário é uma fonte separada.')+
      (tem?grade(ctx,['Data','Título','Conta original','Valor'],itens.slice(0,12).map(x=>[data(x.data),titulo(x),origem(x),valor(x.valor)])):
      soResumo?grade(ctx,['Mês','Entradas','Saídas'],m.resumos.map(r=>[r.periodo,valor(r.entrada),valor(r.saida)])):texto(ctx,'Falta trilha para o filtro selecionado.'));
    const cabecalho=['Baixa','Movimento','Título','Plano gerencial','Valor','Empresa','Pagamento','Origem no ERP','O.S.','Conferência'];
    const colunas=x=>[data(x.data),tipo(x),titulo(x),nomeConta(x),valor(x.valor),x.empresa,idOk(x.pagamentoId)?x.pagamentoId:'Sem ID',origem(x),x.ordensServico.join(', ')||'—',
      [x.interna?'Transferência interna':'',x.suspeitas?.length?'Grupo '+x.suspeitas.join(', '):'',x.motivo].filter(Boolean).join(' · ')||'Vínculo na carga'];
    const sub=x=>rotulo+' · '+(tem?x.length+' baixa(s)':soResumo?m.resumos.length+' mês(es)':'Sem trilha');
    const entradas=xs.filter(x=>x.natureza==='entrada'),saidas=xs.filter(x=>x.natureza==='saida');
    const cards=[
      quadro('Entradas realizadas',valor(entrada),sub(entradas),()=>texto(ctx,'Soma das entradas, incluindo empréstimos e outras origens. Não representa apenas vendas.')+detalhe(entradas),()=>altera({natureza:'entrada'})),
      quadro('Saídas realizadas',valor(saida),sub(saidas),()=>texto(ctx,'Soma dos pagamentos, incluindo dívidas, compras e investimentos.')+detalhe(saidas),()=>altera({natureza:'saida'})),
      quadro('Movimento líquido',valor(liquido),'Entradas menos saídas',()=>resumo(ctx,[['Entradas',valor(entrada)],['Saídas',valor(saida)],['Transferências internas documentadas',escopo.filter(x=>x.interna).length+' ponta(s)']])+detalhe(xs),()=>altera({busca:''})),
      quadro('Sem classificação',valor(semValor),semValor==null?'Falta vínculo gerencial':(semMapa.length?'Subtotal · ':'')+sem.length+' para revisar',()=>texto(ctx,'Valor absoluto de entradas a identificar, saídas sem detalhamento e baixas sem destino comprovado. Receitas ligadas a O.S. sem rateio individual aparecem à parte.')+(semMapa.length?texto(ctx,semMapa.length+' baixa(s) sem versão de classificação. O valor não pode ser atribuído por semelhança de código.'):'')+detalhe(semValor==null?semMapa:sem),()=>altera({revisao:semValor==null?'mapa':'sem'})),
      quadro('Possíveis duplicidades',tem?String(grupos.length):'Sem trilha',tem?'Grupos para revisar':'Faltam os IDs',()=>texto(ctx,'Repetições com o mesmo ID comprovado e valor contam uma vez. Coincidência de conta, dia e valor segue no movimento.')+
        grade(ctx,['Evidência','Títulos','Valor unitário'],grupos.slice(0,30).map(g=>[g.motivo,g.itens.map(titulo).join(', '),valor(g.itens[0].valor)])),()=>altera({revisao:'repetidas'}))
    ];
    const ficha=x=>ctx.drawer('Baixa · '+titulo(x),resumo(ctx,[
      ['Empresa',x.empresa],['Natureza',tipo(x)],['Valor',valor(x.valor)],['Baixa',data(x.data)],['Parcela',x.parcela],['ID de pagamento',idOk(x.pagamentoId)?x.pagamentoId:'Ausente · posição '+(x.indiceNaColeta??'—')],
      ['Conta original',origem(x)],['Gerencial',nomeConta(x)],['Versão da classificação',x.regraClassificacao],['O.S.',x.ordensServico.join(', ')||'—'],['Coleta',hora(x.em)],
      ['Conciliação mensal',x.conciliado?'Informada na origem':'Sem confirmação'],
      ['Situação',x.motivo||'Vínculo registrado pela coleta']
    ])+texto(ctx,'Competência, vencimento, crédito, banco da baixa, centro, contraparte e rateio por O.S. não acompanham esta trilha.')+
      (x.suspeitas||[]).map(i=>texto(ctx,m.suspeitas[i-1].motivo)+grade(ctx,['Data','Título','Pagamento','Valor'],m.suspeitas[i-1].itens.map(t=>[data(t.data),titulo(t),t.pagamentoId,valor(t.valor)]))).join('')+
      tools((x.contaGerencial?ctx.btn('Abrir no plano',()=>ctx.go('detalhe',{conta:x.contaGerencial,texto:x.contaGerencial})):ctx.btn('Conferir origem',()=>ctx.go('auditoria')))+ctx.btn('DRE Gerencial',()=>ctx.go('dre'))));
    const linhas=escopo.filter(x=>!p.busca || normal([...colunas(x),x.data].join(' ')).includes(normal(p.busca))).sort((a,b)=>b.data.localeCompare(a.data)||b.valor-a.valor);
    const contas=opcoes([...m.itens.map(x=>x.contaGerencial),p.conta==='sem'?'':p.conta],'Todas');
    const filtros=tools(ui.select('natureza','Natureza',[['','Ambas'],['entrada','Entrada'],['saida','Saída']])+ui.input('de','Baixa de','date')+ui.input('ate','Até','date')+
      ui.select('conta','Plano gerencial',[...contas,['sem','Sem vínculo']])+ui.select('origem','Conta no ERP',opcoes(m.itens.map(x=>x.contaOrigem),'Todas'))+ui.input('os','O.S. exata')+
      ui.select('revisao','Revisão',[['','Todas'],['sem','Sem classificação'],['mapa','Sem versão'],['repetidas','Possíveis duplicidades'],['pares','Transferências pareadas']])+ui.limpar())+
      tools(ui.ativos({natureza:'Natureza',de:'De',ate:'Até',conta:'Plano',origem:'ERP',os:'O.S.',revisao:'Revisão'}));
    const diferenca=diff(diff(m.entradas,m.saidas),diff(m.resumoEntradas,m.resumoSaidas));
    const resumoDaGrade=texto(ctx,'Caixa realizado · '+rotulo+'. A fonte não permite filtrar por banco da baixa, centro ou contraparte. Só retiramos transferências internas com o par comprovado.')+
      (m.semTrilha.length?texto(ctx,'Apenas resumo em '+m.semTrilha.join(', ')+'.'+(soResumo?'':' Esses meses ficam fora das baixas detalhadas.'),true):'')+
      (m.suspensos.length?texto(ctx,'Sem coleta em '+m.suspensos.join(', ')+'.',true):'')+
      (m.invalidos?texto(ctx,m.invalidos+' movimento(s) sem valor, data ou natureza válida fora do subtotal.',true):'')+
      (!filtrado&&tem&&diferenca!=null?texto(ctx,diferenca===0?'Movimento líquido confere com o resumo de caixa. A conferência bancária é independente.':'Diferença entre as baixas detalhadas e o resumo de caixa de '+valor(diferenca)+'.',diferenca!==0):'')+
      (semMapa.length?texto(ctx,semMapa.length+' baixa(s) sem versão do vínculo entre ERP e DRE. Os valores ficam fora do quadro de classificação.'): '')+
      (xs.some(x=>x.motivo==='Sem vínculo individual ao produto')?texto(ctx,xs.filter(x=>x.motivo==='Sem vínculo individual ao produto').length+' baixa(s) de entrada com O.S. sem vínculo individual ao produto. Sem rateio automático.'):'');
    const resumoRows=m.resumos.map(r=>[r.periodo,valor(r.entrada),valor(r.saida)]);
    return {cards,html:box('Baixas do Mubisys',filtros+resumoDaGrade+(soResumo?grade(ctx,['Mês','Entradas','Saídas'],resumoRows):
      tools(ui.input('busca','Buscar título, pagamento ou O.S.'))+paginar(ctx,id,linhas,cabecalho,colunas,ficha))),
      rows:soResumo?[['Mês','Entradas','Saídas'],...resumoRows]:[cabecalho,...linhas.map(colunas)]};
  }

  const faixas=[['vencido','Vencido'],['hoje','Hoje'],['proximos','D+1 a D+7'],['mes','D+8 a D+30'],['depois','Após D+30']];
  const atrasos=[['d1','1 a 30 dias'],['d31','31 a 60 dias'],['d61','61 a 90 dias'],['d91','Acima de 90 dias']];
  const faixa=d=>d>0?'vencido':d===0?'hoje':d>=-7?'proximos':d>=-30?'mes':'depois';
  const atraso=d=>d>90?'d91':d>60?'d61':d>30?'d31':d>0?'d1':'';
  const atrasoLabel=d=>d==null?'Sem data':d>0?d+' dias':d===0?'Hoje':'Em '+(-d)+' dia(s)';
  const parte=t=>t.nome || 'Sem nome';
  const situacao=t=>t.status==='provisao'?'Provisão':t.status==='antiga'?'Dívida antiga':t.status==='semData'?'Sem data':t.dias>0?'Vencido':t.dias===0?'Hoje':'A vencer';
  const grupoParte=t=>t.contraparteId || 'sem';
  function ranking(titulos) {
    const mapa=new Map(), sem=[];
    for (const t of titulos) {
      if(!t.contraparteId) {sem.push(t);continue;}
      const g=mapa.get(t.contraparteId)||{id:t.contraparteId,nome:parte(t),itens:[],dias:0};
      g.itens.push(t);g.dias=Math.max(g.dias,t.dias);mapa.set(g.id,g);
    }
    return {itens:[...mapa.values()].map(g=>({...g,valor:soma(g.itens),vencido:soma(g.itens.filter(t=>t.dias>0))})).sort((a,b)=>b.valor-a.valor),sem};
  }
  function titulos(id,ctx) {
    const p=ctx.params||{}, pessoas=id==='pessoas', papel=pessoas?(p.papel==='pagar'?'pagar':'receber'):id;
    const pagar=papel==='pagar', nome=pagar?'Fornecedor':'Cliente', ui=filtro(ctx,id);
    const pos=posicao(ctx), c=pos[papel], d=c.dados, valor=n=>dinheiro(ctx,n);
    const altera=patch=>ctx.go(id,{...p,papel,...patch,pagina:0});
    const mudarPapel=k=>ctx.go(id,{papel:k});
    const abas=pessoas?tools(ctx.btn('Clientes',()=>mudarPapel('receber'),!pagar?'g-primary':'')+ctx.btn('Fornecedores',()=>mudarPapel('pagar'),pagar?'g-primary':'')):'';
    const cabecalho=[nome,'Vencimento','Saldo','Prazo','Título','O.S.','Nota',pagar?'Centro no ERP':'Emissão','Original','Baixado','Situação'];
    const colunas=t=>[parte(t),data(t.vencimento),valor(t.valor),atrasoLabel(t.dias),t.id||'Sem ID',t.os||'—',t.nf||'—',pagar?t.categoria||'Sem vínculo':data(t.emissao),
      Number.isFinite(t.valorTitulo)?valor(t.valorTitulo):'—',Number.isFinite(t.pago)?valor(t.pago):'—',situacao(t)];
    const filtra=t=>(!p.parte || grupoParte(t)===p.parte) && (!p.centro || (t.categoria||'sem')===p.centro)
      && (!p.de&&!p.ate || t.vencimento && noPeriodo(t.vencimento,p));
    const escopo=c.titulos.filter(filtra);
    const xs=escopo.filter(t=>(!p.faixa||p.faixa===faixa(t.dias))&&(!p.atraso||p.atraso===atraso(t.dias)));
    const recorte=!!(p.parte||p.de||p.ate||p.centro||p.faixa||p.atraso);
    const total=(arr,original)=>!c.disponivel?null:!recorte ? (Number.isFinite(original)?original:null) : (c.completa||xs.length)?soma(arr):null;
    const venc=xs.filter(t=>t.dias>0), hoje=xs.filter(t=>t.dias===0), proximos=xs.filter(t=>t.dias<0&&t.dias>=-7);
    const ab=total(xs,c.aberto), ve=total(venc,c.vencido), hj=c.ate>=c.base?total(hoje,c.hoje):null, pro=c.ate>=depois(c.base,7)?total(proximos,c.proximos):null;
    const parcial=recorte&&!c.completa;
    const incompleto=!c.completa && c.disponivel;
    const provisoes=c.provisoes.filter(filtra).filter(t=>!p.faixa&&!p.atraso || t.dias!=null&&(!p.faixa||p.faixa===faixa(t.dias))&&(!p.atraso||p.atraso===atraso(t.dias)));
    const prov=!c.disponivel?null:!recorte?d.projetado?.valor:c.detalhada&&!p.parte?soma(provisoes):null;
    const totalTitulos=recorte?xs.length:c.quantidade;
    const posicaoDia='Posição de '+data(c.base)+' · carga de '+hora(c.em)+' · até '+data(c.ate);
    const condicao=pos.loading?'Consultando…':pos.error?'Falha de leitura':'Sem posição';
    const fonte=c.disponivel?posicaoDia:'Mubisys · '+condicao;
    const nota=c.disponivel?(parcial?'Subtotal do detalhe':data(c.base)):condicao;
    const top=ranking(xs), cinco=top.itens.slice(0,5), identificados=top.itens.length>0;
    const peso=identificados && c.completa ? razao(soma(cinco),ab) : 'Sem apuração';
    const rateio=texto(ctx,'Os vínculos por documento válido são agrupados apenas nesta posição, no papel selecionado. Homônimos sem identificação ficam separados.')+
      (c.disponivel?texto(ctx,valor(soma(top.sem))+' sem vínculo individual no detalhe · '+razao(soma(top.sem),ab)+' do aberto.'):texto(ctx,condicao));
    const preview=(lista,formula)=>()=>texto(ctx,formula)+texto(ctx,fonte)+(incompleto?texto(ctx,'Detalhe parcial. A posição completa vem dos totais independentes do servidor.',true):'')+
      grade(ctx,[nome,'Vencimento','Saldo'],lista.slice().sort((a,b)=>b.valor-a.valor).slice(0,10).map(t=>[parte(t),data(t.vencimento),valor(t.valor)]))+
      (lista.length>10?texto(ctx,'Mostrando os 10 maiores de '+lista.length+' títulos disponíveis.'):'' );
    const v=n=>c.disponivel?valor(n):condicao;
    const atrasoMax=venc.length?Math.max(...venc.map(t=>t.dias)):null;
    const qtd=(n)=>Number.isFinite(n)?n+(n===1?' título':' títulos'):'Falta detalhe';
    const porFaixa=(faixa,ordem='vencimento')=>()=>altera({faixa,atraso:'',ordem,lista:'',busca:''});
    const curto=quadro('Próximos 7 dias',v(pro),pro==null?'Agenda incompleta':nota+' · D+1 a D+7',
      ()=> (c.completa && pro!=null?grade(ctx,['Data','Títulos','Saldo'],Array.from({length:7},(_,i)=>{
        const dia=proximos.filter(t=>t.dias===-(i+1));
        return [data(depois(c.base,i+1)),dia.length,valor(soma(dia))];
      })):'')+preview(proximos,'Vencimentos contratuais do dia seguinte a '+data(depois(c.base,7))+'. Não inclui o que vence hoje.')(),porFaixa('proximos'));
    const aberto=quadro(pessoas?'Em aberto':pagar?'A pagar em aberto':'A receber em aberto',v(ab),nota+' · '+qtd(totalTitulos),
      preview(xs,'Saldo líquido de baixas, incluindo vencidos elegíveis. Não descontar os valores já pagos outra vez.'),()=>altera({lista:'',busca:''}));
    const vencido=quadro('Vencido',v(ve),nota+' · '+razao(ve,ab)+' do aberto',
      preview(venc,'Vencimento anterior à posição. Maior atraso no detalhe de '+(atrasoMax==null?'—':atrasoMax+' dia(s)')+'. Títulos anteriores ao corte estão separados.'),porFaixa('vencido','atraso'));
    const cards=pessoas?[
      quadro('Contrapartes com saldo',!c.disponivel?condicao:identificados?String(top.itens.length):'Sem ID válido',nome+' · '+(incompleto?'parcial':nota),()=>rateio+texto(ctx,fonte),()=>altera({lista:'',busca:''})),
      aberto,vencido,curto,
      quadro('Concentração dos cinco maiores',peso,identificados?valor(soma(cinco))+' identificados':'Falta vínculo de cadastro',
        ()=>texto(ctx,'Cinco maiores saldos identificados sobre o aberto total da aba. A posição precisa fechar com o detalhe.')+
          resumo(ctx,[['Identificados no grupo',identificados?valor(soma(cinco)):'Sem identificação'],['Aberto',valor(ab)],['Vence hoje',valor(hj)]])+rateio+
          grade(ctx,[nome,'Em aberto','Participação'],cinco.map(g=>[g.nome,valor(g.valor),razao(g.valor,ab)])),()=>altera({ordem:'valor',lista:''}))
    ]:[
      aberto,vencido,
      quadro('Vence hoje',v(hj),hj==null?'Falta agenda completa':nota+' · '+qtd(hoje.length),
        preview(hoje,'Títulos em aberto com vencimento na data da posição. O dia de hoje não conta como atraso.'),porFaixa('hoje')),
      curto,
      pagar?quadro('Provisões',v(prov),'Fora do aberto · '+nota,
        ()=>texto(ctx,'Previsões de folha, cartão e recorrências. Confirmar se já viraram títulos antes de projetar. Conversões vinculadas retiradas · '+(d?.convertidas ?? 'sem registro')+'.')+
          (c.detalhada?preview(provisoes,'Separadas do saldo a pagar. Valores sem data não entram na agenda diária.')():grade(ctx,['Categoria','Quantidade','Valor'],(d?.projetado?.categorias||[]).map(g=>[g.rotulo,g.quantidade,valor(g.valor)]))),
        ()=>altera({lista:'provisao',busca:''})):
        quadro('Inadimplência',!c.disponivel?condicao:parcial?'Detalhe parcial':razao(ve,ab),'Vencido sobre aberto',
          ()=>resumo(ctx,[['Vencido',valor(ve)],['Aberto',valor(ab)],['Dívida antiga fora do corte',valor(d?.antigas?.valor)]])+
            preview(venc,'Mesmo corte e horizonte. Não confundir com provisão de perda ou atraso de pagamento já baixado.')(),porFaixa('vencido','valor'))
    ];
    const atalhos=tools(ctx.btn(pagar?'Capital de giro':'Recebíveis e aging',()=>ctx.go(pagar?'giro':'recebiveis'))+
      ctx.btn(pessoas?(pagar?'Contas a Pagar':'Contas a Receber'):'Clientes / Fornecedores',()=>ctx.go(pessoas?papel:'pessoas',{papel}))+ctx.btn('Planejamento',()=>ctx.go('planejamento')));
    if(!c.disponivel)return {cards,html:abas+box(pagar?'Compromissos com fornecedores':'Carteira de clientes',texto(ctx,d?.avisos?.[0]||condicao,!pos.loading)+atalhos),rows:[]};

    const grupos=ranking(c.titulos);
    const filtros=tools(ui.select('faixa','Vencimentos',[['','Todos'],...faixas])+ui.select('atraso','Atraso',[['','Todas as faixas'],...atrasos])+
      ui.input('de','Vence de','date')+ui.input('ate','Até','date')+
      (grupos.itens.length?ui.select('parte',nome,[['','Todos'],['sem','Sem vínculo'],...grupos.itens.map(g=>[g.id,g.nome+' · '+g.id])]):'')+
      (pagar?ui.select('centro','Centro no ERP',[...opcoes(c.titulos.map(t=>t.categoria)),['sem','Sem vínculo']]):'')+ui.limpar())+
      tools(ui.ativos({faixa:'Vencimento',atraso:'Atraso',de:'De',ate:'Até',parte:nome,centro:'Centro'}));
    const cobertura=texto(ctx,fonte+' · '+(d.qualidade||'Posição da carteira')+' · '+(pagar?'Contas a pagar':'Contas a receber')+' · independente do mês da DRE.')+
      (pos.error?texto(ctx,'A atualização falhou. Confira o carimbo antes de usar esta posição.',true):'')+
      (pos.giro?.detalheRestrito?texto(ctx,'Detalhamento ampliado restrito ao perfil de administração.',true):'')+
      (incompleto?texto(ctx,'O servidor fornece '+c.titulos.length+' de '+c.quantidade+' títulos'+(!c.detalhada?(pagar?' · até 200 maiores':' · até 200 vencidos'):'')+'. Diferença sem detalhe de '+valor(c.restante)+'. '+(recorte?'Subtotal do detalhe. Total do filtro não apurado.':'Os saldos e atrasos dos quadros usam o total do servidor.'),true):'')+
      (d.qualidade==='Parcial' || d.ausentes || d.repetidos?texto(ctx,[...(d.avisos||[]),d.repetidos?d.repetidos+' linha(s) repetida(s) fora da soma.':''].filter(Boolean).join(' '),true):'');
    const resumoFaixas=faixas.map(([k,label])=>{
      const list=xs.filter(t=>faixa(t.dias)===k);
      const n=k==='vencido'?ve:k==='hoje'?hj:k==='proximos'?pro:c.completa && c.ate>=depois(c.base,30)?soma(list):null;
      return [ctx.btn(label,porFaixa(k)),c.completa?String(list.length):'—',ctx.esc(valor(n)),ctx.esc(razao(n,ab))];
    });
    const resumoAtrasos=atrasos.map(([k,label],i)=>{
      const list=venc.filter(t=>atraso(t.dias)===k);
      const faixaServidor=!recorte&&!pagar?d.faixas?.find(f=>f.id===['d1_30','d31_60','d61_90','d91'][i]):null;
      const n=c.completa?soma(list):faixaServidor?.valor;
      return [ctx.btn(label,()=>altera({faixa:'vencido',atraso:k,lista:'',busca:''})),String(c.completa?list.length:faixaServidor?.quantidade??'—'),ctx.esc(valor(n)),ctx.esc(razao(n,ve))];
    });
    const faixasHtml='<div class="g-grid">'+box('Agenda de vencimentos',ctx.table(['Prazo','Títulos','Saldo','% do aberto'],resumoFaixas))+box('Composição dos atrasos',ctx.table(['Atraso','Títulos','Saldo','% vencido'],resumoAtrasos))+'</div>';
    const exposicao=pessoas?box(pagar?'Fornecedores com saldo':'Clientes com saldo',rateio+
      (top.itens.length?ctx.table([nome,'Saldo','Vencido','Atraso máximo','% do aberto'],top.itens.slice(0,10).map(g=>[
        ctx.btn(g.nome+' · '+g.id,()=>altera({parte:g.id,lista:'',busca:''})),ctx.esc(valor(g.valor)),ctx.esc(valor(g.vencido)),g.dias+' dias',ctx.esc(razao(g.valor,ab))]))+texto(ctx,'Até dez maiores com identificação. Use o filtro para abrir os demais.'):'')+
      (top.sem.length?ctx.btn('Ver sem vínculo',()=>altera({parte:'sem',lista:'',busca:''})):'')):'';
    const fora=box('Fora do saldo em aberto',texto(ctx,'Corte de dívida antiga em '+data(d.corte?.data)+'. Valores da posição integral, fora dos filtros de saldo.')+
      grade(ctx,['Exclusão','Quantidade','Saldo'],[['Anteriores ao corte',d.antigas?.quantidade,valor(d.antigas?.valor)],['Sem vencimento',d.semVencimento?.quantidade,valor(d.semVencimento?.valor)]])+
      (pagar?'':texto(ctx,'Prazo médio concedido na posição · '+(d.prazo?.concedido?.dias==null?'não apurado':d.prazo.concedido.dias+' dias')+'. O prazo efetivo exige emissão e baixa comprovadas.'))+atalhos);
    const ficha=t=>{
      const outros=t.contraparteId?c.titulos.filter(f=>f.contraparteId===t.contraparteId):[];
      const concedido=t.emissao&&t.vencimento?Math.round((Date.parse(t.vencimento)-Date.parse(t.emissao))/86400000):null;
      const info=resumo(ctx,[[nome,parte(t)],['Empresa',t.empresa||'Impresilk + Universo · consolidado'],['Título',t.id||'Sem ID'],['Parcela',t.parcela],['Posição',hora(c.em)],
        ['Status',situacao(t)],['Vencimento',data(t.vencimento)],['Prazo',atrasoLabel(t.dias)],['Emissão',data(t.emissao)],['Prazo concedido',concedido==null?'—':concedido+' dias'],
        ['Original',valor(t.valorTitulo)],['Baixado',valor(t.pago)],['Saldo informado',valor(t.valor)],['Nota',t.nf],['O.S.',t.os],['Centro',t.categoria]])+
        texto(ctx,pagar?'O saldo da origem já considera baixas. A carga não confirma encargos, descontos, aprovação, pedido ou risco da produção.':'O saldo da origem já considera baixas. Sem promessa, contato, responsável ou baixa efetiva confirmados por esta carteira.')+
        (outros.length?texto(ctx,'Posição integral deste vínculo · '+outros.length+' título(s) · '+valor(soma(outros))+'.'):'')+
        tools((t.contraparteId?ctx.btn('Ver títulos deste vínculo',()=>ctx.go('pessoas',{papel,parte:t.contraparteId})): '')+
          (!pagar&&t.status==='aberto'&&t.dias<=0&&t.id?ctx.btn('Simular atraso de 7 dias',()=>ctx.go('planejamento',{atrasoId:t.id,atrasoEmpresa:t.empresa,atrasoParcela:t.parcela})):ctx.btn('Planejamento',()=>ctx.go('planejamento')))+(t.os?ctx.btn('Buscar baixas pela O.S.',()=>ctx.go('lancamentos',{busca:t.os})):''));
      ctx.drawer((pagar?'Compromisso':'Cobrança')+' · '+parte(t),info);
    };
    const listas=[['','Em aberto'],['antiga','Dívida antiga'],['semData','Sem vencimento'],...(pagar?[['provisao','Provisões']]:[])];
    const base=p.lista==='antiga'?c.antigas:p.lista==='semData'?c.semData:p.lista==='provisao'?provisoes:xs;
    const linhas=base.filter(t=>!p.busca || normal([...colunas(t),t.descricao,t.parcela,t.vencimento].join(' ')).includes(normal(p.busca))).sort((a,b)=>
      p.ordem==='valor'?b.valor-a.valor:p.ordem==='nome'?parte(a).localeCompare(parte(b),'pt-BR'):p.ordem==='atraso'?b.dias-a.dias||b.valor-a.valor:(a.vencimento||'9999').localeCompare(b.vencimento||'9999')||b.valor-a.valor);
    const mensagem=p.lista==='antiga'||p.lista==='semData'?'Esta lista usa as exclusões integrais. Os quadros mostram os saldos elegíveis.':p.lista==='provisao'?'Estas previsões ficam fora dos títulos em aberto.':'Busca e ordem afetam apenas a relação. Os quadros refletem os filtros financeiros.';
    const lista=box(pagar?'Títulos a pagar':'Títulos a receber',tools(ui.select('lista','Exibir',listas)+ui.input('busca','Buscar nome, título ou O.S.')+
      ui.select('ordem','Ordenar por',[['vencimento','Vencimento'],['valor','Maior saldo'],['atraso','Maior atraso'],['nome',nome]]))+
      texto(ctx,mensagem)+(p.lista&&!c.detalhada?texto(ctx,'A fonte resumida não enviou o detalhe das exclusões e previsões.'):paginar(ctx,id,linhas,cabecalho,colunas,ficha)));
    return {cards,html:abas+box('Posição consolidada',cobertura+filtros)+exposicao+lista+faixasHtml+fora,rows:[[fonte],[pagar?'Fornecedores':'Clientes',listas.find(([k])=>k===(p.lista||''))?.[1]||'',recorte?'Com filtro financeiro':'Posição integral'],cabecalho,...linhas.map(colunas)]};
  }
  function pagina(id,ctx) {
    return id==='lancamentos'?lancamentos(ctx):titulos(id,ctx);
  }
  window.GOperacao={pagina,posicao,movimentos,carteira,dashboard};
})();
