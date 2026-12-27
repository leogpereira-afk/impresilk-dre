/* Tesouraria • consulta da DFC, conferência diária e simulação em memória.
   A posição de hoje nunca substitui a posição histórica do mês selecionado. */
(() => {
  'use strict';
  const estados = new WeakMap();
  function estado(ctx) {
    const key = ctx.session || ctx.cfg || ctx;
    if (!estados.has(key)) estados.set(key, {
      modo:'real', frequencia:'mes', saldo:'', reserva:'', fator:'', manuais:[], removidos:new Set(),
      tipo:'saida', descricao:'', dia:'', valor:'', origem:'', natureza:'', semana:'', conta:'', data:''
    });
    return estados.get(key);
  }
  const definido = v => (typeof v==='number' || typeof v==='string'&&v.trim()!=='') && Number.isFinite(Number(v));
  const cent = v => definido(v) ? Math.round(Number(v)*100) : null;
  const real = v => v == null ? null : v/100;
  const moeda = (c,n,falta='—') => n == null ? falta : c.money(real(n));
  const valido = d => /^\d{4}-\d\d-\d\d$/.test(d||'') && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
  const mais = (d,n) => new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
  const distancia = (de,ate) => Math.round((Date.parse(ate)-Date.parse(de))/86400000);
  const data = (v,curta=false) => valido(v) ? v.split('-').reverse().slice(0,curta?2:3).join('/') : '—';
  const instante = v => v && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}) : 'sem horário';
  const soma = (itens,fn) => itens.reduce((s,m)=>s+fn(m),0);
  const somaIntegras = (xs,k) => xs.length && xs.every(x=>x[k]!=null) ? soma(xs,x=>x[k]) : null;
  const textoValor = v => String(v??'').replace(/\s|R\$/g,'').trim();
  function lerValor(v) {
    const t = textoValor(v);
    const n = t.includes(',') || /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replaceAll('.','').replace(',','.') : t;
    return /^-?\d+(\.\d{1,2})?$/.test(n) && Number.isSafeInteger(cent(n)) ? cent(n) : null;
  }
  const faixa = (x) => x.de===x.ate ? data(x.de) : data(x.de,true)+' a '+data(x.ate,true);
  const bloco = (titulo,html) => '<section class="g-box"><h2>'+titulo+'</h2>'+html+'</section>';
  const nota = (ctx,t,alerta=false) => '<p class="'+(alerta?'g-warn':'g-note')+'">'+ctx.esc(t)+'</p>';
  const tools = h => '<div class="g-tools">'+h+'</div>';
  const ir = (c,tela,p={}) => () => c.go(tela,p);
  const linha = (c,h,rows) => c.table(h,rows.map(r=>r.map(v=>c.esc(String(v??'—')))));
  function quadro(c,title,n,sub,pergunta,regra,detalhe,action,falta) {
    return {title,value:moeda(c,n,falta),sub,action,
      detail:'<h3>'+c.esc(pergunta)+'</h3>'+nota(c,regra)+detalhe};
  }

  // Os valores de todas as linhas calculadas daqui em diante são centavos.
  // Dias no mesmo fuso vêm prontos da coleta. Somar antes de apurar o saldo evita
  // criar mínimos intradiários falsos pela ordem em que as baixas chegam.
  function evolucao(linhas,reserva) {
    let minimo=null, primeiro=null, quando=null, semana=null;
    const medir = (v,ref,s) => {
      if(v==null) return;
      if(minimo==null || v<minimo){minimo=v;quando=ref;semana=s;}
      if(!primeiro && reserva!=null && v<reserva) primeiro=ref;
    };
    for (const x of linhas) {
      medir(x.abertura,'Abertura · '+x.rotulo,x.semana);
      medir(x.final,x.rotulo,x.semana);
    }
    return {minimo,quando,semana,primeiro,necessidade:minimo==null||reserva==null?null:Math.max(0,reserva-minimo)};
  }
  function agrupar(dias,tamanho) {
    const lista=[];
    for(let i=0;i<dias.length;i+=tamanho) {
      const xs=dias.slice(i,i+tamanho),de=xs[0].de,ate=xs.at(-1).ate;
      lista.push({de,ate,rotulo:faixa({de,ate}),abertura:xs[0].abertura,final:xs.at(-1).final,
        entradas:somaIntegras(xs,'entradas'),saidas:somaIntegras(xs,'saidas'),ajuste:somaIntegras(xs,'ajuste')});
    }
    return lista;
  }
  function meses(c) {
    const saldos=dfcSaldos();
    const labels=c.ano && c.f?.labels?.length ? c.f.labels : [c.periodo];
    return labels.map(label=>{
      const m=dfcMes(label), p=F.periodo(label), s=dfcSaldo(label,saldos);
      const r=m.reg, fim=m.ate && m.ate<p.ate ? m.ate : p.ate;
      const entradas=cent(F.valorConta(r,'1')), saidas=cent(F.valorConta(r,'2'));
      const abertura=cent(dfcValorLinha(m,s,'saldoInicial')), ajuste=abertura==null?null:cent(s?.ajuste)??0;
      const final=cent(s?.final), perm=F.permutas(r);
      const ok=[abertura,ajuste,entradas,saidas,final].every(v=>v!=null) && abertura+ajuste+entradas-saidas===final;
      return {label,rotulo:label,de:p.de,ate:fim,abertura,ajuste,entradas,saidas,final:ok?final:null,m,s,perm,
        ateValido:valido(fim)&&fim>=p.de&&(!m.parcial||valido(m.ate)),ok};
    });
  }
  function diasDoMes(mes,semPermuta=false) {
    const {m,de,ate,abertura,ajuste,entradas,saidas,perm}=mes;
    const porDia=m.reg?.previaERP?.porDia;
    const eventos=m.reg?.eventos?.length?m.reg.eventos:
      porDia?.receita&&porDia?.despesa?['receita','despesa'].flatMap(k=>Object.entries(porDia[k]).map(([data,valor])=>({data,valor,natureza:k==='receita'?'entrada':'saida'}))):null;
    if(!mes.ateValido || !Array.isArray(eventos) || !eventos.length || entradas==null || saidas==null) return null;
    const dias=Array.from({length:distancia(de,ate)+1},(_,i)=>{
      const d=mais(de,i);return {de:d,ate:d,rotulo:data(d),entradas:0,saidas:0,ajuste:i===0?ajuste:0};
    });
    function aplicar(movs,campo,sinal) {
      for(const e of movs) {
        if(!valido(e.data)||e.data<de||e.data>ate||!['entrada','saida'].includes(e[campo])||cent(e.valor)==null) return false;
        dias[distancia(de,e.data)][e[campo]+'s']+=sinal*cent(e.valor);
      }
      return true;
    }
    if(!aplicar(eventos,'natureza',1)||somaIntegras(dias,'entradas')!==entradas||somaIntegras(dias,'saidas')!==saidas) return null;
    if(semPermuta) {
      if(!perm.disponivel) return null;
      const det=m.reg.permutasDetalhes;
      if((perm.entradas||perm.saidas)&&(!det?.totaisConferemDRE||!Array.isArray(det.itens))) return null;
      if(!aplicar(det?.itens||[],'lado',-1)||somaIntegras(dias,'entradas')!==cent(perm.entradasSemPermuta)||somaIntegras(dias,'saidas')!==cent(perm.saidasSemPermuta)) return null;
    }
    let saldo=abertura;
    for(const x of dias) {
      x.abertura=saldo;
      x.final=saldo=saldo==null||x.ajuste==null?null:saldo+x.ajuste+x.entradas-x.saidas;
    }
    return dias;
  }
  function historico(c,frequencia) {
    const ms=meses(c), series=ms.map(m=>diasDoMes(m));
    const comDias=series.every(Boolean), dias=comDias?series.flat():[];
    const cheio=ms.every((m,i)=>m.ok && (!i || m.abertura===ms[i-1].final && !ms[i-1].m.parcial));
    const linhas=frequencia==='mes'||!comDias?ms:frequencia==='dia'?dias:ms.flatMap((m,i)=>agrupar(series[i],7));
    const reserva=cent(c.cfg?.gestao?.plano?.reserva);
    const min=evolucao(comDias?dias:ms,reserva);
    return {ms,linhas,comDias,cheio,reserva,min,entradas:somaIntegras(ms,'entradas'),saidas:somaIntegras(ms,'saidas'),
      abertura:ms[0].abertura,final:cheio?ms.at(-1).final:null};
  }
  function gradeFluxo(c,lista,reserva) {
    const cab=['Período','Abertura','Entradas','Saídas','Fluxo líquido','Ajustes','Encerramento','Reserva'];
    const rows=lista.map(x=>[x.rotulo,...[x.abertura,x.entradas,x.saidas,x.entradas==null||x.saidas==null?null:x.entradas-x.saidas,x.ajuste,x.final,reserva].map(real)]);
    const html=c.table(cab,rows.map((r,i)=>[
      c.btn(r[0],ir(c,'lancamentos',{de:lista[i].de,ate:lista[i].ate})),
      ...r.slice(1).map(v=>v==null?'—':c.esc(c.money(v)))
    ]));
    return {html,rows:[cab,...rows]};
  }
  function grafico(c,linhas,projecao=false,reserva=null) {
    let valores=[linhas[0]?.abertura,...linhas.map(x=>x.final)];
    let nome=projecao?'Saldo projetado por semana':'Saldo realizado no período';
    if(!projecao && valores.every(v=>v==null) && linhas.length>1) {
      nome='Variação por período · sem saldo de abertura';
      reserva=null;
      valores=[null,...linhas.map(x=>x.entradas==null||x.saidas==null?null:x.entradas-x.saidas)];
    }
    if(valores.filter(v=>v!=null).length<2) return '';
    const pontos=valores.concat(reserva).filter(v=>v!=null);
    const min=Math.min(...pontos),max=Math.max(...pontos);
    const x=i=>10+580*i/(valores.length-1),y=v=>max===min?48:88-80*(v-min)/(max-min);
    const ref=reserva==null?'':'<path stroke="#bf8326" d="M10 '+y(reserva)+' H590" stroke-dasharray="2 3"/>';
    const d=valores.map((v,i)=>v==null?'':((valores[i-1]==null?'M':'L')+x(i)+' '+y(v))).join(' ');
    return '<figure style="margin:10px 0"><svg aria-label="'+nome+'" role="img" viewBox="0 0 600 98" style="width:100%;max-height:164px;display:block" fill="none">'+ref+
      '<path stroke="#4969dc" stroke-width="2.5" '+(projecao?'stroke-dasharray="6 4"':'')+' d="'+d+'"/>'+
      valores.map((v,i)=>v==null?'':'<circle cx="'+x(i)+'" cy="'+y(v)+'" r="'+(valores.length>40?1.6:3)+'" fill="'+(reserva!=null&&v<reserva?'#c54552':'#4969dc')+'"><title>'+c.esc((i?linhas[i-1].rotulo:'Abertura')+' · '+moeda(c,v))+'</title></circle>').join('')+
      '</svg><figcaption class="g-note">'+nome+' · '+c.esc(linhas[0].rotulo)+' a '+c.esc(linhas.at(-1).rotulo)+' · '+c.esc(moeda(c,min))+' a '+c.esc(moeda(c,max))+(reserva==null?'':' · Reserva pontilhada em âmbar')+'</figcaption></figure>';
  }
  function paginaCaixa(c,u) {
    const alternar=tools(c.select('Fluxo',[['real','Realizado'],['prev','Previsto · 13 semanas']],u.modo,v=>{u.modo=v;c.refresh();}));
    if(u.modo==='prev') {
      const p=paginaPlano(c,u,true);
      p.html=alternar+p.html;
      return p;
    }
    const h=historico(c,u.frequencia), {ms,linhas,cheio,min}=h;
    const de=ms[0].de, ate=ms.at(-1).ate, periodo=faixa({de,ate});
    const q=gradeFluxo(c,linhas,h.reserva), m=v=>moeda(c,v);
    const fonte=nota(c,'DFC gerencial · '+periodo+' · '+(ms.some(x=>x.m.parcial)?'parcial até '+data(ate):'base de caixa')+' · última carga '+instante(F.qualidade(ms.at(-1).m.reg).coletadoEm));
    const saldoInfo=ms.map(x=>[x.label,x.s?.origem==='informado'?'Parâmetros':x.s?.origem==='calculado'?'Mês anterior':'Abertura pendente',m(x.abertura),m(x.ajuste),m(x.final)]);
    const abertura=linha(c,['Mês','Origem','Base','Ajuste','Final'],saldoInfo);
    const cab=['Mês','Operação','Investimento','Financiamento','Geração','Diferença para o ERP'];
    const dfc=ms.map(x=>[x.label,...['fco','fci','fcf','geracao','diferenca'].map(k=>x.m.d?.[k]??null)]);
    const tabela=linha(c,cab,dfc.map(([l,...v])=>[l,...v.map(n=>m(cent(n)))]));
    const pcab=['Mês','Entradas sem permuta','Saídas sem permuta','Fluxo monetário','Conferência'];
    const ponte=ms.map(({label,perm:p})=>[label,p.entradasSemPermuta??null,p.saidasSemPermuta??null,p.variacaoSemPermuta??null,p.disponivel?'Forma verificada':'A confirmar']);
    const saldoPend=ms.some(x=>x.m.d?.diferenca)?'Divergência na DFC':ms.some(x=>x.s?.quebra?.motivo==='anterior-parcial')?'Mês anterior parcial':'Falta saldo inicial';
    const notaMin=(!cheio?'Saldo incompleto':min.quando+' · '+(h.comDias?'por dia':'mensal'));
    const reserva=h.reserva==null?'Reserva ainda não informada.':min.primeiro?'Primeiro rompimento em '+min.primeiro+'. Insuficiência máxima de '+m(min.necessidade)+'.':'Sem rompimento da reserva nos pontos disponíveis.';
    const fluxo=linha(c,['Período','Entradas','Saídas'],ms.map(x=>[x.label,m(x.entradas),m(x.saidas)]));
    const cards=[
      quadro(c,'Saldo inicial',h.abertura,'DFC · '+data(de),'Qual saldo iniciou o período?','A base vem do encerramento anterior ou do saldo inicial informado. A diferença reaparece na coluna de ajustes.',fonte+abertura,ir(c,'parametros'),'Aguardando abertura'),
      quadro(c,'Entradas',h.entradas,'Realizado · '+periodo,'De onde vieram as entradas?','Conta 1 da DRE de caixa, incluindo financiamentos. A agenda a receber está em Previsto.',fonte+fluxo,ir(c,'lancamentos',{de,ate,natureza:'entrada'}),'Carga incompleta'),
      quadro(c,'Saídas',h.saidas,'Realizado · '+periodo,'Onde o dinheiro foi aplicado?','Conta 2 da DRE de caixa, incluindo investimentos. Títulos ainda abertos e provisões aparecem na previsão.',fonte+fluxo,ir(c,'lancamentos',{de,ate,natureza:'saida'}),'Carga incompleta'),
      quadro(c,'Saldo final',h.final,'Calculado · '+data(ate),'O saldo fecha com a geração?','Abertura + entradas − saídas + ajustes. O cálculo exige continuidade e conferência entre a DFC e o ERP.',fonte+abertura+tabela,ir(c,'dfc'),saldoPend),
      quadro(c,'Menor saldo',cheio?min.minimo:null,notaMin,'Quando foi o ponto mais baixo?','Menor valor entre a abertura e os encerramentos disponíveis. '+(cheio?reserva:saldoPend),fonte+abertura,ir(c,'diario'),saldoPend)
    ];
    const menu=c.select('Frequência',h.comDias?[['mes','Mensal'],['semana','Semanal no mês'],['dia','Diária']]:[['mes','Mensal']],h.comDias?u.frequencia:'mes',v=>{u.frequencia=v;c.refresh();});
    const ant=window.AntecipacoesDRE?.painel(c,ms.map(x=>x.m.reg));
    const html=alternar+(ant?.html||'')+bloco('Entradas e saídas realizadas',tools(menu)+fonte+
      (h.comDias?'':nota(c,'Frequência mensal. As baixas datadas precisam fechar com as entradas e saídas de cada mês para abrir dias e semanas.',true))+
      (!cheio?nota(c,saldoPend+'. Conferir em Parâmetros a abertura, as lacunas da sequência e os ajustes de cada mês.',true):nota(c,reserva,!!min.primeiro))+
      grafico(c,linhas.length===1&&h.comDias?diasDoMes(ms[0]):linhas,false,h.reserva)+q.html+nota(c,'Selecione um período para consultar as baixas. O fluxo da DRE inclui quitações em permuta e transferências registradas. O saldo calculado ainda depende de conferência bancária.'))+
      bloco('Operação, investimento e financiamento',tabela+tools(c.btn('Abrir a DFC por conta',ir(c,'dfc'))))+
      bloco('Movimentação sem permutas',linha(c,pcab,ponte.map(([l,a,b,v,t])=>[l,m(cent(a)),m(cent(b)),m(cent(v)),t]))+
        nota(c,'A retirada das permutas exige formas de quitação conferidas e totais iguais aos da DRE. Confira transferências internas sem par identificado antes de tratar este fluxo como dinheiro livre.')+tools(c.btn('Conferir permutas',ir(c,'permutas'))));
    return {cards,html,rows:[...q.rows,[],cab,...dfc,[],pcab,...ponte,...(ant?.rows||[])]};
  }

  // Um saldo do ERP é uma referência da posição. Extratos e contagens têm de
  // ser independentes e identificar o corte. Diferenças opostas não se anulam.
  function conferirContas(contas) {
    const itens=contas.map(x=>{
      const saldo=cent(x.abertura),mov=cent(x.movimento),ajuste=cent(x.ajuste??0);
      const observado=x.independente && x.em && x.responsavel?cent(x.observado):null;
      const esperado=saldo==null||mov==null||ajuste==null?null:saldo+mov+ajuste;
      const diferenca=esperado==null||observado==null?null:observado-esperado;
      return {...x,abertura:saldo,movimento:mov,esperado,observado,diferenca,
        pendente:diferenca!==0 || x.itensPendentes!==0};
    });
    return {itens,pendentes:itens.filter(x=>x.pendente).length,
      diferenca:itens.length&&itens.every(x=>x.diferenca!=null)?soma(itens,x=>Math.abs(x.diferenca)):null};
  }
  function bancosDaPosicao(c,p,conta='') {
    const b=p.giro?.bancos||c.bancos;
    const itens=Array.isArray(b?.itens)?b.itens:[];
    const saldo=itens.length && itens.every(x=>cent(x.saldo)!=null) ? soma(itens,x=>cent(x.saldo)) : null;
    const hora=instante(b?.em);
    const fonte=nota(c,'Posição informada pelo ERP · '+hora+'. Pode incluir valores bloqueados ou limites de crédito. Exige validação por extrato e conta.');
    const linhas=conta&&itens.some(x=>x.id===conta)?itens.filter(x=>x.id===conta):itens;
    const html=itens.length ? fonte + linha(c,['Banco','Conta','Saldo informado'],linhas.map(x=>[x.banco,x.conta,moeda(c,cent(x.saldo))])) :
      nota(c,p.loading?'Consultando saldos…':'Aguardando saldos por conta. Não há confirmação independente da disponibilidade.',true);
    return {saldo,hora,html,itens};
  }
  function paginaDiaria(c,u) {
    const p=window.GOperacao.posicao(c), b=bancosDaPosicao(c,p);
    const ref=p.giro?.bancos?.em;
    const filtroBancos=!b.itens.length?'':tools(c.select('Consultar saldo do ERP',[['','Todas as contas'],...b.itens.map(x=>[x.id,x.banco+' · '+x.conta])],u.referencia===ref?u.conta:'',v=>{
      u.conta=v;u.referencia=ref;c.refresh();
    }));
    const tabelaBancos=u.conta&&u.referencia===ref?bancosDaPosicao(c,p,u.conta).html:b.html;
    const ms=meses(c), inicio=ms[0].de, fim=ms.at(-1).ate;
    const dataPadrao=c.hoje<inicio?inicio:valido(fim)&&fim<c.hoje ? fim:c.hoje;
    const escolhida=c.params?.data||u.data;
    const d=valido(escolhida)&&escolhida>=inicio&&escolhida<=fim?escolhida:dataPadrao;
    const mes=ms.find(m=>d>=m.de&&d<=m.ate), todos=mes?.m.reg?.eventos||[];
    const eventos=todos.filter(e=>e.data===d), ultima=todos.map(e=>e.data).filter(v=>valido(v)&&v>=inicio&&v<=fim).sort().at(-1);
    const pos=mes?diasDoMes(mes)?.find(x=>x.de===d):null;
    const movimento=pos ? pos.entradas-pos.saidas : null;
    const origem=nota(c,'Dia '+data(d)+' · Impresilk + Universo · coleta '+instante(mes?.m.reg?.qualidade?.coletadoEm||mes?.m.reg?.previaERP?.geradoEm));
    const transacoes=eventos.map(x=>[x.empresa,x.tituloId,x.pagamentoId??'Sem ID',x.contaGerencial||x.contaOrigem||'Sem classificação',x.natureza==='entrada'?'Entrada':'Saída',x.valor]);
    const cab=['Empresa','Título','Baixa','Plano','Natureza','Valor'];
    const grade=transacoes.length?linha(c,cab,transacoes.map(x=>[...x.slice(0,5),moeda(c,cent(x[5]))])):
      nota(c,pos?'Nenhuma baixa individual disponível nesta data.':'Aguardando trilha de baixas para esta data.',!pos);
    const liq=pos?linha(c,['Dia','Entradas','Saídas','Movimento'],[[data(d),moeda(c,pos.entradas),moeda(c,pos.saidas),moeda(c,movimento)]]):
      nota(c,'Os lançamentos datados ainda não fecham com a DRE mensal ou o período contém apenas o resumo.',true);
    const pendencia=nota(c,'Conciliação pendente. Falta o extrato bancário ou uma contagem independente do caixa físico, com data, hora e conferente.',true);
    const abrir=ir(c,'lancamentos',{de:d,ate:d});
    const cards=[
      quadro(c,'Abertura',null,data(d),'Qual saldo foi conferido no dia anterior?','Somar os saldos finais conferidos das contas no dia anterior. O saldo da DFC mensal não substitui a abertura diária.',origem+pendencia,ir(c,'caixa'),'Falta o dia anterior'),
      quadro(c,'Movimento líquido',movimento,'Baixas da DRE · '+data(d,true),'O que entrou e saiu no dia?','Entradas menos saídas das baixas gerenciais até o corte. A atribuição bancária, as permutas e ambas as pontas das transferências exigem conferência.',origem+liq,abrir,'Faltam baixas'),
      quadro(c,'Saldo esperado',null,'Abertura + movimento','Quanto deveria haver em cada conta?','Abertura conferida + movimento bancário + ajustes documentados. Falta o vínculo bancário das baixas.',origem+liq,abrir,'Falta abertura'),
      quadro(c,'Saldo observado',null,'Fonte independente','O extrato confirma o saldo?','Exigir fonte independente no mesmo corte e identificar o responsável. A posição do ERP abaixo serve somente para consulta.',pendencia+b.html,undefined,'Aguardando extrato'),
      quadro(c,'Diferença',null,'Conciliação pendente','Onde está a diferença?','Observado menos esperado por conta. No consolidado, somar as diferenças absolutas e contar as contas pendentes. Mesmo com saldo igual, confira as linhas.',origem+pendencia,undefined,'Sem conciliação')
    ];
    const filtros=tools(c.input('Data da baixa',d,v=>{
      if(valido(v)&&v>=inicio&&v<=fim){u.data=v;u.avisoData='';}
      else u.avisoData='Selecione uma data entre '+data(inicio)+' e '+data(fim)+'.';
      c.go('diario',{data:u.data||d});
    },'date')+c.btn('Abrir lançamentos do dia',abrir)+
      (ultima&&ultima!==d?c.btn('Último dia com baixas · '+data(ultima,true),()=>{u.data=ultima;u.avisoData='';c.go('diario',{data:ultima});}):''));
    const roteiro=linha(c,['Situação','O que verificar'],[
      ['Aberto','Tesouraria reúne o fechamento anterior, as baixas por conta e o extrato.'],
      ['Em conferência','Separar correspondências, itens só no banco ou no ERP, diferenças de valor, datas, tarifas e valores em trânsito.'],
      ['Conciliado','Documentar a justificativa e a evidência de cada diferença e revisar os itens pendentes.'],
      ['Fechado','Aprovação por pessoa distinta da preparação. Reabrir somente com perfil autorizado, motivo, data e estado anterior registrados.']
    ]);
    const html=bloco('Movimento por data',filtros+(u.avisoData?nota(c,u.avisoData,true):'')+origem+liq+
      nota(c,'A trilha gerencial não identifica a conta bancária da baixa. Este movimento pode incluir permutas. O fechamento mensal permanece separado.')+grade)+
      bloco('Conferência por conta',pendencia+filtroBancos+tabelaBancos+nota(c,'A seleção vale só para os saldos informados pelo ERP. Sem vínculo bancário das baixas, o movimento do dia permanece consolidado.'))+
      '<details class="g-box"><summary>Etapas previstas para o fechamento diário</summary>'+roteiro+'</details>';
    const saldos=b.itens.filter(x=>!u.conta||u.referencia!==ref||x.id===u.conta);
    return {cards,html,rows:[['Dia','Entradas','Saídas','Movimento','Situação'],[data(d),real(pos?.entradas),real(pos?.saidas),real(movimento),'Conciliação pendente'],[],cab,...transacoes,
      [],['Saldos informados pelo ERP · sem conciliação',b.hora],['Banco','Conta','Saldo informado'],...saldos.map(x=>[x.banco,x.conta,x.saldo])]};
  }

  // Só há data diária quando os títulos reproduzem o agregado independente da
  // semana. Sem essa evidência, a data de início não é a data do mínimo.
  const grupos=['receber','pagar','previstas'];
  const nomes={receber:'Título a receber',pagar:'Título a pagar',previstas:'Provisão',manual:'Premissa manual'};
  function agenda(pos,inicio) {
    const sem=pos.giro?.semanas, fonte=sem?.disponivel?sem:null;
    const {pagar,receber}=pos;
    const linhas=[];
    function lado(xs,grupo){
      for(const x of xs||[]) {
        const d=x.vencimento, valor=cent(x.valor);
        if(!valido(d)||valor==null||valor<=0||d>mais(inicio,90)||(grupo==='receber'&&d<inicio))continue;
        linhas.push({data:d<inicio?inicio:d,venc:d,valor,grupo,status:x.status,tipo:grupo==='receber'?'entrada':'saida',
          descricao:[x.nome||x.categoria||nomes[grupo],x.id&&'Nº '+x.id].filter(Boolean).join(' · '),id:x.id,empresa:x.empresa,parcela:x.parcela});
      }
    }
    lado(receber?.titulos,'receber');
    lado(pagar?.titulos,'pagar');
    lado(pagar?.antigas,'pagar');
    lado(pagar?.provisoes,'previstas');
    const completa=receber?.completa&&pagar?.completa&&receber.detalhada&&pagar.detalhada;
    return Array.from({length:13},(_,i)=>{
      const de=mais(inicio,i*7), ate=mais(de,6), w=fonte?.semanas?.[i];
      const totais={};
      for(const k of grupos) {
        const ladoOK=k==='receber'?receber?.disponivel:pagar?.disponivel;
        const v=cent(w?.[k]), venc=i||k==='receber'?0:cent(fonte?.vencidos?.[k]);
        totais[k]=ladoOK&&v!=null&&venc!=null&&w?.de===de&&w?.ate===ate?v+venc:null;
      }
      const okReceber=!!w?.completa?.receber&&totais.receber!=null;
      const okPagar=!!w?.completa?.pagar&&totais.pagar!=null&&totais.previstas!=null;
      const evidencia=linhas.filter(x=>x.data>=de&&x.data<=ate);
      const confere=grupos.every(k=>totais[k]===soma(evidencia.filter(x=>x.grupo===k),x=>x.valor));
      const diaria=completa&&confere;
      const itens=diaria?evidencia:grupos.filter(k=>totais[k]>0).map(k=>({
        data:null,tipo:k==='receber'?'entrada':'saida',valor:totais[k],grupo:k,descricao:'Total da semana '+(i+1)}));
      const limites=[fonte?.horizonte?.pagarAte,fonte?.horizonte?.receberAte];
      const limite=limites.every(valido)?limites.sort()[0]:null;
      const parcialAte=diaria&&limite&&limite>=de&&limite<ate?limite:null;
      return {semana:i+1,rotulo:'S'+(i+1)+' · '+faixa({de,ate:parcialAte||ate}),de,ate,itens,diaria,okReceber,okPagar,parcialAte,
        divergencia:!!completa&&!confere&&okReceber&&okPagar,totais};
    });
  }
  // Cada lançamento entra uma única vez. As entradas são ponderadas em centavos.
  // A projeção do saldo para na primeira lacuna, mas os valores conhecidos de cada
  // carteira continuam visíveis em separado, sem completar faltas com zero.
  function projetar(faixas,saldo,reserva,fator,manuais=[]) {
    let atual=saldo;
    const pontos=[],semanas=[];
    for(const w of faixas) {
      // Se o horizonte comum termina no meio de uma semana com baixas previstas
      // identificadas por dia, incluir unicamente o trecho coberto de ambos os lados.
      const ocorrencias=w.itens.concat(manuais.filter(x=>x.data>=w.de&&x.data<=w.ate))
        .filter(x=>!w.parcialAte||x.data<=w.parcialAte)
        .map(x=>({...x,considerado:x.tipo==='entrada'?Math.round(x.valor*fator/100):x.valor}));
      const entradas=w.okReceber||w.parcialAte?soma(ocorrencias.filter(x=>x.tipo==='entrada'),x=>x.considerado):null;
      const saidas=w.okPagar||w.parcialAte?soma(ocorrencias.filter(x=>x.tipo==='saida'),x=>x.considerado):null;
      const abertura=atual;
      if(entradas==null||saidas==null||w.divergencia) atual=null;
      const datas=w.diaria?[...new Set(ocorrencias.map(x=>x.data))].sort():[];
      for(const dia of datas.length?datas:[null]) {
        const itens=dia?ocorrencias.filter(x=>x.data===dia):ocorrencias;
        const antes=atual;
        if(atual!=null) atual+=soma(itens,x=>x.tipo==='entrada'?x.considerado:-x.considerado);
        pontos.push({rotulo:dia?data(dia):w.rotulo,semana:w.semana,abertura:antes,final:atual});
      }
      const totais=w.parcialAte?Object.fromEntries(grupos.map(k=>[k,soma(ocorrencias.filter(x=>x.grupo===k),x=>x.valor)])):w.totais;
      semanas.push({...w,totais,abertura,entradas,saidas,ocorrencias,final:atual});
      if(w.parcialAte)atual=null;
    }
    const cobertas=semanas.findIndex(x=>!x.okReceber||!x.okPagar||x.divergencia);
    const numero=cobertas<0?semanas.length:cobertas;
    const parcialAte=semanas[numero]?.parcialAte;
    const janela=semanas.slice(0,numero+(parcialAte?1:0));
    const risco=evolucao(pontos,reserva);
    if(risco.quando?.startsWith('Abertura')) risco.quando='Abertura · '+data(semanas[0].de);
    if(risco.primeiro?.startsWith('Abertura')) risco.primeiro='Abertura · '+data(semanas[0].de);
    return {...risco,saldo,reserva,fator,semanas,cobertas:numero,parcial:numero<semanas.length,parcialAte,ate:parcialAte||janela.at(-1)?.ate,final:janela.at(-1)?.final??null,
      entradas:somaIntegras(janela,'entradas'),saidas:somaIntegras(janela,'saidas')};
  }
  function simularAtraso(semanas,alvo) {
    if(!alvo)return semanas;
    const e=semanas.flatMap(w=>w.itens).find(x=>x.chave===alvo);
    if(!e)return semanas;
    const dia=mais(e.data,7);
    return semanas.map(w=>{
      const itens=w.itens.filter(x=>x!==e);
      if(w.de<=dia && w.ate>=dia)itens.push({...e,data:dia,descricao:e.descricao+' · adiado 7 dias'});
      return {...w,itens};
    });
  }
  function previsao(c,u) {
    const pos=window.GOperacao.posicao(c), sem=pos.giro?.semanas;
    const inicio=valido(sem?.inicio)?sem.inicio:c.hoje, base=c.cfg?.gestao?.plano||{};
    const b=bancosDaPosicao(c,pos);
    const bancoDoDia=pos.giro?.bancos?.em && Number.isFinite(Date.parse(pos.giro.bancos.em)) &&
      new Date(Date.parse(pos.giro.bancos.em)-10800000).toISOString().slice(0,10)===inicio;
    const banco=bancoDoDia?b.saldo:null;
    const salvo=base.inicio===inicio?cent(base.saldo):null;
    const saldo=u.saldo!==''?lerValor(u.saldo):salvo??banco;
    const origem=u.saldo!==''?'Premissa local':salvo!=null?'Plano salvo':banco!=null?'ERP · sem conciliação':'Informe o saldo';
    const valorReserva=u.reserva!==''?lerValor(u.reserva):cent(base.reserva);
    const reserva=valorReserva<0?null:valorReserva;
    const fator=Number(u.fator||Math.round(Number(base.cenario)*100));
    const carteira=agenda(pos,inicio);
    const recebimentos=carteira.flatMap(w=>w.itens).filter(x=>x.grupo==='receber'&&x.data&&x.id)
      .sort((a,b)=>a.data.localeCompare(b.data)||a.descricao.localeCompare(b.descricao));
    for(const r of recebimentos)r.chave=JSON.stringify([r.empresa,r.id,r.parcela,r.venc,r.valor]);
    const destino=recebimentos.filter(x=>c.params?.atrasoId&&x.id===c.params.atrasoId&&
      (!c.params.atrasoEmpresa||x.empresa===c.params.atrasoEmpresa)&&(!c.params.atrasoParcela||x.parcela===c.params.atrasoParcela));
    const candidato=destino.length===1?destino[0]:null;
    if(candidato && u.paramAtraso!==c.params) {
      u.paramAtraso=c.params;
      u.selecionado=u.atraso=candidato.chave;
    }
    const adiado=recebimentos.find(x=>x.chave===u.atraso);
    const semanas=simularAtraso(carteira,u.atraso);
    const salvos=(base.movimentos||[]).filter(x=>x.origem!=='carteira').map((x,i)=>({...x,id:'salvo-'+i,grupo:'manual',valor:cent(x.valor)}));
    const manuais=[...salvos,...u.manuais].filter(x=>!u.removidos.has(x.id)&&x.valor>0&&valido(x.data)&&
      x.data>=inicio&&x.data<=mais(inicio,90)&&['entrada','saida'].includes(x.tipo));
    const cenarios=[100,80,60].map(v=>projetar(semanas,saldo,reserva,v,manuais));
    const plano=cenarios.find(x=>x.fator===fator)||cenarios[0];
    const fora=semanas.flatMap(w=>w.itens).filter(x=>plano.ate&&x.data>plano.ate);
    return {plano,cenarios,pos,sem,b,inicio,origem,base,manuais,recebimentos,candidato,adiado,fora,
      original:manuais.length||adiado?projetar(carteira,saldo,reserva,plano.fator):null};
  }
  const margem = p=>p.reserva==null?'Sem reserva definida':p.primeiro?'Primeiro aperto · '+p.primeiro:'Reserva preservada no trecho coberto';
  const janela = p=>p.cobertas===13?'13 semanas':p.parcialAte?'Até '+data(p.parcialAte,true)+' · parcial':p.cobertas?'S1 a S'+p.cobertas+' · parcial':'Sem semana completa';
  function cobertura(c,m) {
    const {plano:p,pos,sem}=m;
    if(pos.loading&&!sem)return nota(c,'Consultando a posição atual da carteira…');
    if(!sem?.disponivel)return nota(c,pos.error?'Falha ao consultar a carteira. Verifique a conexão e o acesso.':'Aguardando a posição semanal do Capital de Giro.',true);
    return nota(c,'Posição de '+data(m.inicio)+' · recebíveis até '+data(sem.horizonte?.receberAte)+' · pagamentos até '+data(sem.horizonte?.pagarAte)+'. Cargas em Brasília · receber '+instante(pos.receber.em)+' · pagar '+instante(pos.pagar.em)+'.')+
      (p.parcial?nota(c,'Cobertura de '+p.cobertas+' semanas completas'+(p.parcialAte?' e parte da S'+(p.cobertas+1)+' até '+data(p.parcialAte):'')+'. O saldo para na primeira lacuna. As obrigações posteriores podem aumentar a necessidade de caixa.',true):'')+
      (pos.error?nota(c,'Falha de atualização. Os dados da última consulta permanecem visíveis.',true):'')+
      (pos.giro?.qualidade==='Parcial'?nota(c,'O Capital de Giro sinalizou cobertura parcial. Confira os avisos da posição.',true):'')+
      (sem.avisos||[]).map(t=>nota(c,t,true)).join('');
  }
  function gradeSemanas(c,m,ativa,link=false) {
    const {plano:p}=m;
    const cab=['Semana','Abertura','Receber','Títulos a pagar','Provisões','Manuais líquidos','Pagamentos','Saldo final','Reserva','Cobertura'];
    const rows=p.semanas.map(w=>{
      const manuais=w.ocorrencias.filter(x=>x.grupo==='manual');
      const manual=soma(manuais,x=>x.tipo==='entrada'?x.considerado:-x.considerado);
      const status=w.parcialAte?'Parcial até '+data(w.parcialAte,true):w.divergencia?'Divergência nos títulos':!w.okReceber&&!w.okPagar?'Sem cobertura':!w.okPagar?'Falta pagar':!w.okReceber?'Falta receber':w.diaria?'Diária':'Semanal';
      return [w.rotulo,...[w.abertura,w.entradas,w.saidas!=null?w.totais.pagar:null,w.saidas!=null?w.totais.previstas:null,manual,w.saidas,w.final,p.reserva].map(real),status];
    });
    const html=c.table(cab,rows.map(([label,...vs],i)=>{
      const status=vs.pop(),w=p.semanas[i];
      const rotulo=(ativa===w.semana?'› ':'')+label;
      return [link?c.btn(rotulo,ir(c,'planejamento',{semana:w.semana})):c.esc(rotulo),
        ...vs.map(v=>v==null?'—':c.esc(c.money(v))),c.esc(status)+(w.final!=null&&p.reserva!=null&&w.final<p.reserva?' · Abaixo da reserva':'')];
    }));
    return {html,rows:[cab,...rows]};
  }
  function itensSemana(c,w,link,origem='',tipo='') {
    const cab=['Data prevista','Origem','Compromisso','Movimento','Saldo em aberto','No cenário'];
    const lista=(w?.ocorrencias||[]).filter(x=>(!origem||x.grupo===origem)&&(!tipo||x.tipo===tipo))
      .sort((a,b)=>b.considerado-a.considerado);
    const rows=lista.map(x=>[x.venc&&x.venc<x.data?data(x.venc)+' · vencido':x.data?data(x.data):w.rotulo,nomes[x.grupo],x.descricao,
      x.tipo==='entrada'?'Entrada':'Saída',real(x.valor),real(x.considerado)]);
    const html=lista.length?c.table(cab,rows.map((r,i)=>{
      const x=lista[i],destino=x.grupo==='receber'?'receber':'pagar';
      const linkavel=link&&x.id&&['receber','pagar'].includes(x.grupo)&&x.venc;
      const abrir=linkavel?c.btn(r[2],ir(c,destino,{de:x.venc,ate:x.venc,busca:String(x.id),lista:x.status==='antiga'?'antiga':''})):c.esc(r[2]);
      return [c.esc(r[0]),c.esc(r[1]),abrir,c.esc(r[3]),c.esc(c.money(r[4])),c.esc(c.money(r[5]))];
    })):nota(c,'Sem registros detalhados para esta seleção.');
    return {html,rows:[cab,...rows]};
  }
  function quadrosPlano(c,m,fluxo=false) {
    const {plano:p,b,pos}=m,semana=p.semanas[p.semana-1],periodo=janela(p);
    const info=cobertura(c,m);
    const falta=pos.loading?'Consultando…':!p.ate?'Falta cobertura':p.saldo==null?'Informe o saldo':'Falta reserva';
    const fator=p.fator+'% · '+periodo;
    const risco=nota(c,margem(p)+'. Menor saldo em '+(p.quando||'data a apurar')+'. Necessidade de caixa '+moeda(c,p.necessidade)+'.');
    const grade=gradeSemanas(c,m,p.semana);
    const criticos=semana?itensSemana(c,semana,false).html:'';
    const destino=ir(c,'planejamento',{semana:p.semana||1});
    const inicio=quadro(c,'Saldo inicial',p.saldo,m.origem+' · '+data(m.inicio,true),'Quanto inicia a projeção?','Abertura do cenário em '+data(m.inicio)+'. Ordem das fontes disponíveis · premissa local, plano da mesma data ou posição do ERP do dia. A posição do ERP é uma estimativa sem conciliação.',b.html,ir(c,'diario'),falta);
    const receber=quadro(c,fluxo?'Entradas':'Recebimentos previstos',p.entradas,fator,'Quanto deve entrar?','Saldos elegíveis de hoje em diante e entradas manuais, ponderados a '+p.fator+'%. Valores a receber vencidos e dias fora da cobertura comum ficam fora.',info+grade.html,ir(c,'receber',{de:m.inicio,ate:p.ate}),falta);
    const pagar=quadro(c,fluxo?'Saídas':'Pagamentos previstos',p.saidas,periodo,'Quais obrigações consomem caixa?','Títulos em aberto + provisões sem título + saídas manuais. Vencidos, inclusive antigos, entram uma vez na abertura. Dias fora da cobertura comum ficam de fora.',info+grade.html,ir(c,'pagar',{ate:p.ate}),falta);
    const minimo=quadro(c,'Menor saldo',p.minimo,(p.quando||'Data a apurar')+' · '+periodo,'Quando o saldo fica mais baixo?','Mínimo entre a abertura e os saldos diários onde os títulos reconciliam com o agregado semanal. Uma semana agrupada só prova o encerramento.',info+risco+criticos,destino,falta);
    const final=quadro(c,'Saldo final',p.final,periodo,'Quanto sobra no trecho coberto?','Saldo inicial + recebimentos ponderados − pagamentos e previsões.',info+grade.html,destino,falta);
    const necessidade=quadro(c,'Necessidade de caixa',p.necessidade,margem(p),'Quanto falta para preservar a reserva?','Maior valor entre zero e a diferença entre a reserva de '+moeda(c,p.reserva)+' e o menor saldo de '+moeda(c,p.minimo)+'.',info+risco+criticos,destino,falta);
    return fluxo?[inicio,receber,pagar,final,minimo]:[inicio,receber,pagar,minimo,necessidade];
  }
  function simulador(c,u,m) {
    const {plano:p,inicio,manuais}=m;
    const mudar=(k,v)=>{u[k]=v;u.erro='';c.refresh();};
    const entradas=tools(c.select('Recebimento',[[100,'100%'],[80,'80%'],[60,'60%']].map(([n,t])=>[String(n),t]),String(p.fator),v=>mudar('fator',v))+
      c.input('Saldo inicial (R$)',u.saldo||String(real(p.saldo)??'').replace('.',','),v=>mudar('saldo',v))+
      c.input('Reserva mínima (R$)',u.reserva||String(real(p.reserva)??'').replace('.',','),v=>mudar('reserva',v))+
      c.btn('Restaurar premissas',()=>{u.manuais=[];u.removidos.clear();u.saldo=u.reserva=u.fator='';u.selecionado=u.atraso=null;u.erro=u.erroManual=u.confirmar='';c.refresh();}));
    const adicionar=()=>{
      const valor=lerValor(u.valor), dia=u.dia||inicio;
      const erro=t=>mudar('erroManual',t);
      if(!u.descricao.trim()||!valido(dia)||dia<inicio||dia>mais(inicio,90)||!(valor>0))return erro('Informe descrição, valor positivo e data dentro das 13 semanas.');
      const repetida=p.semanas.flatMap(w=>w.ocorrencias).some(x=>x.tipo===u.tipo&&x.valor===valor&&(!x.data||x.data===dia));
      const chave=JSON.stringify([u.descricao,u.tipo,valor,dia]);
      if(repetida&&u.confirmar!==chave){u.confirmar=chave;return erro('Valor e data podem coincidir com um compromisso existente. Confira a carteira e clique novamente para somar uma nova obrigação.');}
      u.manuais.push({id:'novo-'+u.manuais.length,grupo:'manual',tipo:u.tipo,valor,data:dia,descricao:u.descricao.trim().slice(0,120)});
      u.descricao=u.valor=u.confirmar=u.erroManual='';c.refresh();
    };
    const form=tools(c.input('Descrição',u.descricao,v=>{u.descricao=v;})+
      c.select('Movimento',[['saida','Saída'],['entrada','Entrada']],u.tipo,v=>{u.tipo=v;})+
      c.input('Data prevista',u.dia||inicio,v=>{u.dia=v;},'date')+c.input('Valor (R$)',u.valor,v=>{u.valor=v;})+c.btn('Simular compromisso',adicionar));
    const tabela=manuais.length?c.table(['Data','Descrição','Movimento','Valor','Simulação'],manuais.map(x=>[
      c.esc(data(x.data)),c.esc(x.descricao||'Premissa'),x.tipo==='entrada'?'Entrada':'Saída',c.esc(moeda(c,x.valor)),
      c.btn('Retirar',()=>{u.removidos.add(x.id);c.refresh();})
    ])):'';
    const obs=nota(c,'Simule uma compra de ACM ou uma contratação. O cenário fica nesta sessão. A consulta substitui as linhas importadas e preserva compromissos manuais com data na janela.');
    const erros=(u.erroManual?nota(c,u.erroManual,true):'')+((u.saldo!==''&&p.saldo==null)||(u.reserva!==''&&p.reserva==null)?nota(c,'Confira os valores em reais, com até duas casas decimais e reserva não negativa.',true):'');
    const versao=m.base?.versao||m.base?.autor?nota(c,'Plano salvo · '+(m.base.versao||'versão não informada')+' · '+(m.base.autor||'autor não informado')):'';
    let simulacao='';
    if(m.recebimentos.length) {
      const opcoes=m.recebimentos.map((r,i)=>[String(i),data(r.data,true)+' · '+r.descricao+' · '+moeda(c,r.valor)]);
      const selecionado=u.selecionado||m.candidato?.chave||u.atraso;
      const atual=m.recebimentos.findIndex(x=>x.chave===selecionado);
      simulacao=tools(c.select('Simular atraso de cliente',[['','Selecione o recebível'],...opcoes],atual<0?'':String(atual),
        v=>{u.selecionado=m.recebimentos[v]?.chave||'';})+
        c.btn('Adiar 7 dias',()=>{
          const escolhido=u.selecionado??selecionado;
          if(!escolhido)return mudar('erroManual','Selecione um recebível que tenha data de vencimento.');
          u.erroManual='';mudar('atraso',escolhido);
        })+(m.adiado?c.btn('Desfazer atraso',()=>mudar('atraso',null)):''));
      if(m.adiado)simulacao+=nota(c,m.adiado.descricao+' passou de '+data(m.adiado.data)+' para '+data(mais(m.adiado.data,7))+' só nesta simulação.');
    }
    if(c.params?.atrasoId&&!m.candidato)simulacao+=nota(c,'O título precisa estar identificado na carteira com data e saldo conferidos dentro das 13 semanas.',true);
    return entradas+'<details'+(m.adiado||m.candidato||manuais.length||u.erroManual?' open':'')+'><summary>Simular compra, contratação ou atraso de cliente</summary>'+obs+form+tabela+simulacao+versao+'</details>'+erros;
  }
  function paginaPlano(c,u,fluxo=false) {
    const m=previsao(c,u), {plano:p,pos,sem}=m;
    const ativa=Number(c.params?.semana)||p.semana||1;
    const w=p.semanas[ativa-1]||p.semanas[0];
    const cards=quadrosPlano(c,m,fluxo), grade=gradeSemanas(c,m,ativa,true);
    const n=v=>moeda(c,v);
    const cab=['Recebimento','Entradas','Pagamentos','Saldo final','Menor saldo','Quando','Primeiro aperto','Necessidade'];
    const comparar=m.cenarios.map(x=>[x.fator+'%',real(x.entradas),real(x.saidas),real(x.final),real(x.minimo),x.quando||'—',x.primeiro||'—',real(x.necessidade)]);
    const cenarios=linha(c,cab,comparar.map(r=>r.map(x=>typeof x==='number'?c.money(x):x)));
    const antes=m.original, impacto=antes?nota(c,'Sem os ajustes da simulação · mínimo '+n(antes.minimo)+' em '+(antes.quando||'data a apurar')+' e necessidade '+n(antes.necessidade)+'. Com ajustes · mínimo '+n(p.minimo)+' em '+(p.quando||'data a apurar')+' e necessidade '+n(p.necessidade)+'.'):'';
    const intro=bloco('Cenário de recebimento · '+p.fator+'%',cobertura(c,m)+simulador(c,u,m)+impacto);
    const comp=bloco('Comparação de cenários · '+janela(p),cenarios+nota(c,'O mesmo saldo de abertura e os mesmos pagamentos valem nos três cenários. Recebimentos vencidos ficam de fora.')+
      grafico(c,p.semanas,true,p.reserva));
    const fora=m.fora.filter(x=>x.tipo==='entrada').sort((a,b)=>a.data.localeCompare(b.data));
    const proxima=fora[0]?.data;
    const corte=proxima?nota(c,'Fora do saldo projetado · '+n(soma(fora.filter(x=>x.data===proxima),x=>x.valor))+' a receber em '+data(proxima)+'. A cobertura dos pagamentos termina antes desse recebimento.',true):'';
    const gradeHtml=bloco('Agenda de 13 semanas',nota(c,'Escolha uma semana para consultar os compromissos. A cobertura diária exige que os títulos reproduzam os totais semanais. Um traço indica informação insuficiente.')+grade.html+corte);
    const menu=tools(c.select('Semana',p.semanas.map(x=>[String(x.semana),x.rotulo]),String(w.semana),v=>c.go('planejamento',{semana:Number(v)}))+
      c.select('Origem',[['','Todas'],...Object.entries(nomes)],u.origem,v=>{u.origem=v;c.refresh();})+
      c.select('Natureza',[['','Todas'],['entrada','Entradas'],['saida','Saídas']],u.natureza,v=>{u.natureza=v;c.refresh();})+
      c.btn('Limpar filtros',()=>{u.origem=u.natureza='';c.refresh();}));
    const lista=itensSemana(c,w,true,u.origem,u.natureza);
    const explicacao=nota(c,'Estes filtros alteram a lista da semana. Os quadros continuam mostrando todo o cenário.'+
      (w.diaria?' Os vencimentos são as datas previstas.':' A origem só permite conferir o grupo semanal.'),!w.okPagar||!w.okReceber);
    const detalhe=bloco('Compromissos · '+c.esc(w.rotulo),menu+explicacao+lista.html);
    const cabDados=['Critério','Valor'];
    const dados=[
      ['Início da posição',data(m.inicio)],['Origem da abertura',m.origem],['Saldo de abertura',n(p.saldo)],['Reserva',n(p.reserva)],
      ['Vencidos a receber excluídos',n(cent(sem?.vencidos?.receber))],
      ['Títulos vencidos a pagar na primeira semana',n(cent(sem?.vencidos?.pagar))],
      ['Provisões vencidas na primeira semana',n(cent(sem?.vencidos?.previstas))],
      ['Corte de dívidas antigas',data(sem?.corte)],['Títulos antigos a pagar já incluídos',n(cent(pos.pagar?.dados?.antigas?.valor))],
      ['Provisões convertidas removidas',pos.pagar?.dados?.convertidas??'Não informado'],
      ['Cobertura',janela(p)],['Cenário selecionado',p.fator+'%']
    ];
    const origens=bloco('Como a carteira entrou na previsão',linha(c,cabDados,dados)+
      nota(c,'Cada título leva o saldo em aberto depois das baixas, uma única vez. A receber começa nos títulos de hoje. Os pagamentos vencidos, mesmo os antigos fora do corte da carteira, entram na primeira semana. Títulos sem vencimento ficam pendentes.')+
      (pos.giro?.avisos||[]).filter(t=>!t.startsWith('Histórico')).map(t=>nota(c,t,true)).join('')+m.b.html);
    const html=intro+(c.params?.semana?detalhe:'')+comp+gradeHtml+(!c.params?.semana?detalhe:'')+origens;
    return {cards,html,rows:[cabDados,...dados,[],cab,...comparar,[],...grade.rows,[],[w.rotulo,u.origem||'Todas as origens',u.natureza||'Todas as naturezas'],...lista.rows]};
  }
  function dashboard(c) {
    const m=previsao(c,estado(c)),p=m.plano;
    const ultimo=[...dfcSaldos().values()].filter(x=>x.final!=null&&!x.diferenca).at(-1);
    const informado=m.b.saldo!=null;
    const base=informado?m.b.saldo:cent(ultimo?.final);
    const valor=quadro(c,informado?'Saldo informado':ultimo?'Saldo calculado':'Saldo disponível',base,
      informado?'ERP · '+m.b.hora:ultimo?'DFC · '+ultimo.label:'Aguardando conciliação','Quanto dinheiro está livre?',
      'Saldos efetivamente disponíveis exigem conciliação por conta e exclusão dos bloqueios e limites. '+
      (!informado&&ultimo?'O último encerramento da DFC é apenas uma referência.':''),m.b.html,ir(c,'diario'),m.pos.loading?'Consultando…':'Sem conciliação');
    const minimo=quadrosPlano(c,m)[3];
    return [valor,{...minimo,title:'Menor saldo previsto',sub:(p.quando||'Data a apurar')+' · '+p.fator+'% · '+janela(p)}];
  }
  function alerta(c) {
    const p=previsao(c,estado(c)).plano;
    return p.minimo==null?null:{semana:p.semana,data:p.quando,necessidade:real(p.necessidade),minimo:real(p.minimo),reserva:real(p.reserva),parcial:p.parcial};
  }
  function pagina(id,c) {
    const u=estado(c);
    if(id==='diario')return paginaDiaria(c,u);
    if(id==='caixa')return paginaCaixa(c,u);
    return paginaPlano(c,u);
  }
  window.GTesouraria={pagina,dashboard,alerta,projetar,agenda,conferirContas,historico};
})();
