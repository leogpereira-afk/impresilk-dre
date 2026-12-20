/* Consulta consolidada. A origem de cada número é o retrato mensal já autorizado.
   As tabelas e os quadros não gravam configurações, ações de revisão ou fechos. */
(() => {
  'use strict';
  const finite = Number.isFinite;
  const cent = x => finite(x) ? Math.round(x * 100) : null;
  const reais = x => finite(x) ? x / 100 : null;
  const total = xs => xs.length && xs.every(finite) ? xs.reduce((t,x)=>t+x,0) : null;
  const pct = (a,b) => finite(a) && finite(b) && b>0 ? a*100/b : null;
  const percent = v => finite(v) ? v.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:2})+'%' : 'Sem base percentual';
  const clean = x => String(x??'').trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
  const keyOf = label => label.replace(/[^\w]+/g,'_');
  const ver = r => r.qualidade?.regra || (r.origem==='erp'?'Sem versão':'Planilha');
  const dia = d => /^\d{4}-\d\d-\d\d/.test(d||'') ? String(d).slice(0,10).split('-').reverse().join('/') : '—';
  const data = d => d && finite(Date.parse(d)) ? new Date(d).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}) : 'Sem registro';
  const coleta = r => r?.qualidade?.coletadoEm || r?.previaERP?.geradoEm;
  const pai = code => code.substring(0,code.lastIndexOf('.'));
  const sortCode = new Intl.Collator('pt-BR',{numeric:true}).compare;
  const verba = (ctx,v) => finite(v) ? ctx.money(reais(v)) : '—';
  const tabela = (ctx,h,rows) => rows.length ? ctx.table(h,rows.map(row=>row.map(x=>ctx.esc(x??'—')))) : '<p class="g-note">Nenhum registro nesta seleção.</p>';
  const nota = (ctx,s) => '<p class="g-note">'+ctx.esc(s)+'</p>';
  const caixa = (title,body) => '<section class="g-box"><h2>'+title+'</h2>'+body+'</section>';
  const options = xs => [...new Set(xs.filter(Boolean))].map(x=>[x,x]);
  const alterar = (ctx,id,patch) => ctx.go(id,{...ctx.params,...patch});
  const filtro = (ctx,id,key,label,opts) => ctx.select(label,opts,ctx.params?.[key]??opts[0][0],v=>alterar(ctx,id,{[key]:v}));
  const labels = ctx => ctx.f?.labels?.length ? ctx.f.labels : [ctx.periodo];
  const visao = ctx => ctx.f?.base==='caixa' ? ctx.f : DREAnalise.fotografia(ctx.records,ctx.cfg,ctx.periodo,'caixa',labels(ctx));
  const statusFecho = (cfg,label) => cfg.gestao?.['fechamento:'+keyOf(label)]||null;
  const num = n => n.toLocaleString('pt-BR');
  const conta = (reg,c) => reg?.cells?.find(x=>x.code===c);
  const de = regs => [...new Set(regs.map(r=>r.origem==='erp'?'Mubisys':'Planilha'))].join(' + ') || 'Sem carga';
  const periodo = ls => ls.length>1 ? ls[0]+' a '+ls.at(-1) : ls[0]||'Sem período';
  function card(ctx,title,value,sub,formula,conteudo,action) {
    return {title,value,sub,action,detail:()=>nota(ctx,formula)+(typeof conteudo==='function'?conteudo():conteudo||'')};
  }

  // O plano gerencial é a origem da classificação. O código do ERP é apenas um
  // segundo identificador. Um nome alterado não é unido por semelhança.
  function catalogo(regs) {
    const map=new Map();
    for(const r of regs){
      const versao=ver(r), porCodigo=new Map(), proprios=new Map(), pais=new Set(), repetidos=new Set(), origens=new Map();
      for(const c of r.cells||[]){
        if(!/^\d+(?:\.\d+)*$/.test(c?.code))continue;
        const k=String(c.code);
        if(porCodigo.has(k))repetidos.add(k);
        porCodigo.set(k,c);
        proprios.set(k,cent(c.value));
      }
      for(const [k,c] of porCodigo){
        let a=pai(k);
        while(a&&!porCodigo.has(a))a=pai(a);
        if(a){
          pais.add(a);
          const v=proprios.get(a),w=cent(c.value);
          proprios.set(a,v==null||w==null?null:v-w);
        }
      }
      for(const e of r.eventos||[]){
        const k=e.contaGerencial;
        if(!k || !e.contaOrigem||!e.regraClassificacao||e.regraClassificacao!==r.trilhaClassificacao?.versao)continue;
        if(!origens.has(k))origens.set(k,new Set());
        origens.get(k).add([e.contaOrigem,e.nomeConta].filter(Boolean).join(' '));
      }
      const pend=new Set((r.pendencias||[]).filter(p=>['conta-nova-no-erp','conta-renomeada-no-erp'].includes(p.tipo)).map(p=>p.conta));
      for(const [k,c] of porCodigo){
        const id=JSON.stringify([r.company||'',versao,k]);
        let row=map.get(id);
        if(!row){
          row={code:k,versao,nomes:new Map(),origens:new Set(),flags:new Set(),meses:[],empresa:r.company||'Sem identificação'};
          map.set(id,row);
        }
        const nome=c.name||k, valor=proprios.get(k), elegivel=!pais.has(k)||!!valor;
        const regra=DRESimples.classificar(k,x=>porCodigo.get(x)?.name);
        const vinculo=CodigosMubisys.noMubisys(k,r);
        row.nomes.set(clean(nome),nome);
        if(row.nomes.size>1)row.flags.add('Nome alterado');
        if(repetidos.has(k))row.flags.add('Código repetido');
        if(pend.has(k)||vinculo.tipo==='renomeada')row.flags.add('Conta nova ou renomeada');
        if(vinculo.tipo==='varios'&&elegivel&&!origens.has(k))row.flags.add('Várias origens possíveis');
        if(valor==null)row.flags.add('Valor inválido');
        if(valor<0&&pais.has(k))row.flags.add('Filhas acima do total');
        if(elegivel&&regra.conferir)row.flags.add(regra.conferir);
        for(const origem of origens.get(k)||[])row.origens.add(origem);
        row.meses.push({label:r.label,valor,total:cent(c.value),nome,regra,elegivel});
        row.traducao=vinculo.texto;
        if(!origens.has(k)&&vinculo.codigos.length===1&&['traduzido','igual'].includes(vinculo.tipo)){
          const codigo=vinculo.codigos[0],observada=r.previaERP?.porCodigo?.[codigo];
          if(observada?.nome)row.origens.add(codigo+' '+observada.nome+' (regra)');
        }
      }
    }
    const linhas=[...map.values()];
    for(const row of linhas){
      const proprios=row.meses.filter(m=>m.elegivel);
      const destinos=[...new Set(proprios.map(m=>m.regra.linha))];
      if(destinos.length>1)row.flags.add('Mudou de destino');
      row.destinos=destinos;
      row.elegivel=!!proprios.length;
      row.movimento=proprios.some(m=>finite(m.valor)&&m.valor!==0);
      row.vinculada=row.elegivel&&!row.flags.size&&proprios.every(m=>m.regra.regra&&!['semDetalhamento','aIdentificar','foraOutras','fixasOutras'].includes(m.regra.linha))&&!/^1\.1\.(98|99)(\.|$)/.test(row.code);
      row.exposicao=row.flags.has('Código repetido')?null:total(proprios.map(m=>finite(m.valor)?Math.abs(m.valor):null));
    }
    return linhas.sort((a,b)=>sortCode(a.code,b.code));
  }
  function destino(id) {
    const regra=DRESimples.LINHAS.find(x=>x.id===id);
    return (regra?.tipo==='ponte'?'Ponte · ':'')+(regra?.nome||id);
  }
  function plano(ctx){
    const f=visao(ctx), regs=f.itens.map(m=>m.reg).filter(Boolean), all=catalogo(regs), p=ctx.params||{};
    const versoes=options(all.map(c=>c.versao));
    const corpo=all.filter(r=>!p.versao||r.versao===p.versao);
    const elegiveis=corpo.filter(r=>r.elegivel), mov=corpo.filter(r=>r.movimento), pend=elegiveis.filter(r=>!r.vinculada), conflitos=corpo.filter(r=>r.flags.size);
    const mapeadas=elegiveis.length-pend.length, valor=total(pend.map(r=>r.exposicao));
    const subtitulo=periodo(f.labels)+' · '+de(regs)+' · '+f.cobertura+'/'+f.esperados+' meses com registro. A árvore abaixo mantém o catálogo do ano. Estes quadros consideram as contas observadas no recorte.';
    const h=['Gerencial','Descrição','Origem ERP observada ou regra','Versão','Destino próprio','DFC','Situação','Valor próprio absoluto'];
    function linha(r){
      const blocos=[...new Set(r.destinos.map(id=>typeof DFC_BLOCO_DA_LINHA==='undefined'?null:DFC_BLOCO_DA_LINHA[id]).filter(Boolean))];
      return [r.code,[...r.nomes.values()].join(' / '),[...r.origens].join(' · ')||r.traducao||'Sem vínculo',r.versao,
        r.destinos.map(destino).join(' / ')||'Grupo',blocos.join(' / ').toUpperCase()||'—',
        [...r.flags].join(' · ')||(!r.elegivel?'Agrupadora':r.vinculada?'Mapeada':'A conferir'),verba(ctx,r.exposicao)];
    }
    function abrir(r){
      const t=r.meses.map(m=>[m.label,m.nome,verba(ctx,m.total),verba(ctx,m.valor),m.elegivel?destino(m.regra.linha):'Grupo',m.regra.regra||'—']);
      ctx.drawer(r.code+' · '+[...r.nomes.values()].at(-1),
        nota(ctx,[r.empresa,r.versao,'Nível '+r.code.split('.').length,'Pai '+(pai(r.code)||'—'),r.code[0]==='1'?'Entrada':'Saída'].join(' · '))+
        nota(ctx,'Origem no ERP · '+linha(r)[2])+tabela(ctx,['Mês','Nome','Total','Próprio','Destino próprio','Regra'],t)+
        nota(ctx,'A coluna Próprio desconta apenas as filhas diretas. A árvore do plano apresenta as parcelas por seção, a participação e o histórico.')+
        ctx.btn('Ver baixas da conta',()=>ctx.go('lancamentos',{conta:r.code})));
    }
    const lista=rs=>rs.length?ctx.table(h,rs.map(r=>[ctx.btn(r.code,()=>abrir(r)),...linha(r).slice(1).map(ctx.esc)])):nota(ctx,'Nenhuma conta nesta seleção.');
    const detail=rs=>()=>nota(ctx,subtitulo)+lista(rs);
    const cards=[
      card(ctx,'Contas no catálogo',regs.length?num(corpo.length):'Sem carga','Observadas no recorte','Cada combinação de empresa consolidada, versão da regra e código gerencial conta uma vez. O cadastro completo do ERP requer outra fonte.',detail(corpo)),
      card(ctx,'Contas com saldo diferente de zero',regs.length?num(mov.length):'Sem carga','Parcela própria em algum mês','Saldos diferentes de zero em pelo menos um mês, descontadas as filhas. Um estorno dentro do mês pode deixar saldo zero.',detail(mov)),
      card(ctx,'Mapeadas',elegiveis.length?percent(pct(mapeadas,elegiveis.length)):'Sem base',mapeadas+' de '+elegiveis.length+' elegíveis','Contas com destino gerencial definido pela regra do painel e sem conflitos, inclusive as da ponte. Excluem-se agrupadoras sem saldo próprio. Vigência limitada aos meses observados.',detail(elegiveis)),
      card(ctx,'Sem vínculo',regs.length?num(pend.length):'Sem carga',valor!=null?verba(ctx,valor)+' em valor absoluto':pend.length?'Valor a conferir':'Destino gerencial','Contas elegíveis sem destino gerencial confirmado. Exposição pela soma dos valores próprios absolutos de cada mês. Sem dupla contagem de agrupadoras.',detail(pend)),
      card(ctx,'Conflitos',regs.length?num(conflitos.length):'Sem carga','Códigos para revisão','Um caso por código e versão do painel, mesmo quando existe mais de um alerta. Nenhuma correspondência é gravada.',detail(conflitos))
    ];
    const selecao=new Map([['pendentes',pend],['conflitos',conflitos],['movimento',mov]]).get(p.vista)||corpo;
    const exibidas=selecao.filter(r=>!p.texto||clean(linha(r).join(' ')).includes(clean(p.texto)));
    const controles=filtro(ctx,'detalhe','versao','Versão',[['','Todas'],...versoes])+filtro(ctx,'detalhe','vista','Exibir',[['','Todas as contas'],['pendentes','Sem vínculo'],['conflitos','Conflitos'],['movimento','Com saldo próprio']])+ctx.input('Código ou nome no ERP',p.texto||'',v=>alterar(ctx,'detalhe',{texto:v}))+ctx.btn('Limpar filtros',()=>ctx.go('detalhe'));
    const html='<details class="g-box"'+(p.texto||p.versao||p.vista?' open':'')+'><summary>Correspondência entre o Mubisys, a DRE e o fluxo de caixa</summary>'+
      nota(ctx,subtitulo)+'<div class="g-tools">'+controles+'</div>'+nota(ctx,'As buscas nesta tabela alteram só a lista. Clique no código para ver os valores de cada mês.')+lista(exibidas)+'</details>';
    return {cards,html,rows:[h,...exibidas.map(linha)]};
  }

  // Os orçamentos caixa existentes têm fonte e data de gravação. Essa data
  // identifica a revisão. Ela sozinha não comprova aprovação pela direção.
  const medidas={entradas:'Entradas',saidas:'Saídas',variacao:'Variação do caixa'};
  function compararMeta(realizado,orcado,medida,parcial=false){
    const desvio=finite(realizado)&&finite(orcado)&&!parcial?realizado-orcado:null;
    const efeito=desvio==null?(orcado==null?'Sem orçamento':parcial?'Parcial':'Sem realizado'):desvio===0?'Na meta':
      (medida==='saidas'?desvio>0:desvio<0)?'Desfavorável':'Favorável';
    return {desvio,relativo:pct(desvio,orcado),consumo:pct(realizado,orcado),efeito};
  }
  function referencia(b,k){
    if(k!=='variacao')return cent(b?.[k]);
    const a=cent(b?.entradas),s=cent(b?.saidas);
    return finite(a)&&finite(s)?a-s:cent(b?.variacao);
  }
  function orcamento(ctx){
    const f=visao(ctx), g=ctx.cfg.gestao||{}, p=ctx.params||{}, k=Object.hasOwn(medidas,p.medida)?p.medida:'entradas';
    const versao=p.revisao==='original'?'original':'atual';
    const meses=f.itens.map(({label,reg})=>{
      const chave='orcamento:'+keyOf(label), historico=(g.historico||[]).filter(h=>h.chave===chave);
      const atual=g[chave], original=historico[0]?.anterior||historico[0]?.novo||atual;
      const revisao=versao==='original'?original:atual;
      const parcial=!!reg&&(DREFinancas.qualidade(reg).parcial||DREFinancas.periodo(label)?.ate>=ctx.hoje);
      const orcado=referencia(revisao,k),realizado=cent(reg&&DREFinancas.resumo(reg)[k]);
      return {label,historico,atual,original,revisao,parcial,orcado,realizado,...compararMeta(realizado,orcado,k,parcial)};
    });
    const valor=key=>f.mesmoEscopo?total(meses.map(m=>m[key])):null;
    const realizado=valor('realizado'),orcado=valor('orcado'),parcial=meses.some(m=>m.parcial);
    const {desvio,relativo,efeito,consumo}=compararMeta(realizado,orcado,k,parcial);
    const semRef=meses.filter(m=>m.orcado==null), fora=total(semRef.map(m=>m.realizado));
    const descr=medidas[k]+' · '+periodo(f.labels)+' · Caixa gerencial, Impresilk + Universo. Versão '+(versao==='original'?'inicial':'mais recente')+'.';
    const sinal=n=>n>0?'+':'';
    const h=['Mês','Original','Atual','Realizado','Consumo','Desvio R$','Desvio %','Efeito','Versão consultada','Premissa'];
    function linha(m){
      return [m.label,verba(ctx,referencia(m.original,k)),verba(ctx,referencia(m.atual,k)),verba(ctx,m.realizado),
        finite(m.consumo)?percent(m.consumo):'—',sinal(m.desvio)+verba(ctx,m.desvio),finite(m.relativo)?sinal(m.relativo)+percent(m.relativo):'—',m.efeito,
        data(m.revisao?.atualizadoEm),m.revisao?.fonte||'—'];
    }
    const linhas=meses.slice().sort((a,b)=>(b.efeito==='Desfavorável'?Math.abs(b.desvio):0)-(a.efeito==='Desfavorável'?Math.abs(a.desvio):0)).map(linha);
    const historico=meses.flatMap(m=>m.historico.map(h=>[m.label,data(h.em),verba(ctx,referencia(h.anterior,k)),verba(ctx,referencia(h.novo,k)),h.novo?.fonte||'—']));
    const versoes=tabela(ctx,['Mês','Registro','Antes','Depois','Premissa'],historico);
    const detalhar=()=>nota(ctx,descr)+tabela(ctx,h,linhas);
    const motivo=!f.mesmoEscopo?'Escopos diferentes':semRef.length?(semRef.length===meses.length?'Sem orçamento':'Orçamento parcial'):parcial?'Mês em aberto':'Sem realizado';
    const cards=[
      card(ctx,'Orçado',finite(orcado)?verba(ctx,orcado):motivo,finite(orcado)?'Sem aprovação registrada':medidas[k],'Referência de caixa registrada pela gestão, sem etapa formal de aprovação. Uma versão incompleta não forma uma meta acumulada.',()=>detalhar()+versoes),
      card(ctx,'Realizado',finite(realizado)?verba(ctx,realizado):'Carga incompleta',semRef.length?verba(ctx,fora)+' sem referência':medidas[k], 'Movimento das contas totais de entrada e saída para o período. A variação é a diferença dessas duas contas.',detalhar,()=>ctx.go('lancamentos',{natureza:({entradas:'entrada',saidas:'saida'})[k]||''})),
      card(ctx,'Desvio em reais',finite(desvio)?sinal(desvio)+verba(ctx,desvio):motivo,efeito,'Realizado menos a referência selecionada. Aumento nas saídas é desfavorável. O mês parcial não recebe avaliação definitiva.',detalhar),
      card(ctx,'Desvio relativo',finite(relativo)?sinal(relativo)+percent(relativo):finite(desvio)?'Sem base percentual':motivo,parcial&&finite(consumo)?percent(consumo)+' consumidos':medidas[k],'Desvio dividido por uma referência positiva. Em período aberto, o consumo compara o realizado até o corte com a meta do mês inteiro.',detalhar),
      card(ctx,'Projeção de fechamento','Sem previsão','Falta cenário mensal','O cálculo exige realizado até o corte e uma previsão documentada do restante do mês. A carteira atual não reconstrói o que estava em aberto em um corte histórico.',detalhar,()=>ctx.go('planejamento'))
    ];
    const controles=filtro(ctx,'orcamento','medida','Medida de caixa',Object.entries(medidas))+filtro(ctx,'orcamento','revisao','Referência',[['atual','Última versão'],['original','Versão original']]);
    const html=caixa('Acompanhamento do orçamento de caixa','<div class="g-tools">'+controles+'</div>'+nota(ctx,descr)+
      nota(ctx,semRef.length?'Falta orçamento em '+semRef.map(x=>x.label).join(', ')+'. Os valores realizados permanecem disponíveis.':'A referência cadastrada é gerencial. A aprovação da versão ainda não está registrada.')+
      tabela(ctx,h,linhas)+(parcial?nota(ctx,'Há mês em aberto. Consumo indica a parcela da meta atingida até o corte. O desvio fica suspenso até o fim do período.'):'')+
      '<details><summary>Histórico e limites da comparação</summary>'+versoes+nota(ctx,'A gestão registra entradas e saídas mensais. Faltam orçamento aprovado por conta e centro, compromissos por corte, premissas de fechamento e responsáveis pelos desvios.')+'</details>');
    return {cards,html,rows:[[descr],h,...linhas]};
  }

  // Trilha reconciliada por título pelo coletor (scripts/erp_previa.py).
  // Sem controle externo do total, limitar a leitura aos eventos observados.
  function trilha(reg){
    const events=reg.eventos||[], valores=new Map(), destino=new Set((reg.cells||[]).map(c=>c.code));
    const assinatura=e=>JSON.stringify([e.empresa,e.natureza,e.tituloId,e.parcela,e.pagamentoId==null?['posição',e.indiceNaColeta]:['pagamento',e.pagamentoId]]);
    for(const e of events){const k=assinatura(e);valores.set(k,(valores.get(k)||0)+1);}
    let n=0,base=0,vinculado=0,entradas=0,saidas=0,invalido=false;
    const duplicados=new Set();
    for(const e of events){
      const v=cent(e.valor),k=assinatura(e);
      if(v==null||!['entrada','saida'].includes(e.natureza)){invalido=true;continue;}
      if(e.natureza==='entrada')entradas+=v;else saidas+=v;
      base+=Math.abs(v);
      if(!e.tituloId||!e.empresa||e.empresa==='Não informada'||(e.pagamentoId==null&&e.indiceNaColeta==null))continue;
      if(valores.get(k)>1){duplicados.add(k);continue;}
      if(!e.regraClassificacao||e.regraClassificacao!==reg.trilhaClassificacao?.versao||!destino.has(e.contaGerencial))continue;
      n++;vinculado+=Math.abs(v);
    }
    const t=reg.previaERP?.totais;
    const conferida=!!events.length&&!invalido&&!duplicados.size&&entradas===cent(t?.receita)&&saidas===cent(t?.despesa)&&
      entradas===cent(conta(reg,'1')?.value)&&saidas===cent(conta(reg,'2')?.value);
    return {base,vinculado,n,contagem:events.length,duplicados:duplicados.size,conferida};
  }
  function conciliar(r){
    const t=r.previaERP?.totais,entradas=cent(conta(r,'1')?.value),saidas=cent(conta(r,'2')?.value);
    const ap=finite(entradas)&&finite(saidas)?DRESimples.apurar(r):null;
    const previo=finite(t?.receita)&&finite(t?.despesa);
    const base=previo?cent(t.receita)-cent(t.despesa):ap&&entradas-saidas;
    const ponte=cent(ap?.linhas.variacao);
    const proprio=(chave,codigo)=>ap?total([0,...(ap.composicao[chave]||[]).filter(c=>c.code===codigo).map(c=>cent(c.valor))]):null;
    const semSaida=total([cent(ap?.semConta),proprio('fixasOutras','2')]),semEntrada=total([proprio('aIdentificar','1.7'),proprio('foraOutras','1')]);
    const diferencaLados=previo&&ap&&(entradas!==cent(t.receita)||saidas!==cent(t.despesa));
    return {label:r.label,base,ponte,diferenca:ap?ponte-base:null,previo,saidas,semSaida,semEntrada,diferencaLados,trilha:trilha(r)};
  }

  function auditoria(ctx) {
    const p=ctx.params||{}, historico=p.periodos==='todos';
    const fonte=historico&&typeof dedupePeriods==='function'?dedupePeriods(ctx.records).kept:ctx.records;
    const recorte=visao(ctx);
    const regs=historico?fonte.filter(r=>DREFinancas.periodo(r.label)).sort((a,b)=>DREFinancas.periodo(a.label).de.localeCompare(DREFinancas.periodo(b.label).de)):recorte.itens.map(i=>i.reg).filter(Boolean);
    const m=regs.map(conciliar), completo=!!m.length&&(historico||m.length===labels(ctx).length);
    const conciliadas=m.filter(x=>x.trilha.conferida), todos=completo&&conciliadas.length===m.length;
    const sum=k=>completo&&(historico||recorte.mesmoEscopo)?total(m.map(x=>x[k])):null, tri=k=>total(m.map(x=>x.trilha[k]));
    const dif=completo?total(m.map(r=>r.diferenca==null?null:Math.abs(r.diferenca))):null;
    const cobertura=pct(tri('vinculado'),tri('base')), pctSaidas=pct(sum('semSaida'),sum('saidas'));
    const conflitos=catalogo(regs).filter(c=>c.flags.size);
    const itens=[],grupos={estrutura:'Plano de contas',caixa:'Caixa',classificacao:'Classificação',coleta:'Coleta',sequencia:'Períodos',dfc:'Saldo bancário',cadastros:'Parâmetros',balanco:'Balanço',duplicidade:'Duplicidade',datas:'Datas de baixa'};
    const niveis={falha:'Crítica',atencao:'Revisar',info:'Informação'};
    const add=(mes,nivel,grupo,texto,codigo='',acao={},valor=null,origem='')=>itens.push({mes,nivel,grupo,texto,codigo,acao,valor,origem});
    // Conferências não financeiras do painel (sequência dos saldos, balanço e parâmetros).
    const pos=typeof giroUI==='undefined'?null:giroUI.dados?.historico?.meses;
    const context={hoje:ctx.hoje,saldos:typeof dfcSaldos==='function'?dfcSaldos():new Map(),hist:pos,semSaldo:new Set()};
    if(!historico)for(const lab of labels(ctx))if(!m.some(x=>x.label===lab))add(lab,'falha','sequencia','Mês ausente no recorte. Confira a coleta.');
    if(historico&&typeof auditarTudo==='function'){
      for(const a of auditarTudo().achados)if(['sequencia','cadastros','dfc','balanco'].includes(a.grupo))add(a.mes,a.nivel,a.grupo,a.texto);
    }
    for(const [i,r] of regs.entries()){
      const c=m[i],lab=r.label;
      if(c.diferenca==null)add(lab,'falha','caixa','Entradas ou saídas sem total válido. Confira o registro mensal.');
      else if(c.diferenca!==0)add(lab,'falha','caixa','Após a ponte '+verba(ctx,c.ponte)+' frente a '+verba(ctx,c.base)+' na origem. Rever a composição.','',{},c.diferenca);
      if(!c.trilha.conferida)add(lab,c.trilha.contagem?'atencao':'info','coleta',c.trilha.contagem?'A trilha está sem total de controle ou não fecha com os totais do ERP.':'Sem pagamentos detalhados na carga.');
      if(c.trilha.duplicados)add(lab,'falha','duplicidade',c.trilha.duplicados+' identificadores de baixa repetidos. Revisar no Mubisys.');
      const periodoMes=DREFinancas.periodo(lab), limite=r.qualidade?.ate||periodoMes?.ate;
      const foraDaJanela=(r.eventos||[]).filter(e=>e.data&&periodoMes&&(e.data<periodoMes.de||e.data>limite)).length;
      if(foraDaJanela)add(lab,'falha','datas',foraDaJanela+' baixas fora das datas da carga. Confira o corte e a data de pagamento.');
      if(r.previaERP?.diagOS?.osFaltando?.length)add(lab,'atencao','classificacao',r.previaERP.diagOS.osFaltando.length+' O.S. sem leitura. Revisar o rateio de vendas.','1.1.98');
      if(r.qualidade?.apiContratoValidado===false)add(lab,'info','coleta','Limites da API ainda não validados. Os totais da carga não comprovam a cobertura integral do ERP.');
      if(c.diferencaLados&&c.diferenca===0)add(lab,'falha','caixa','A variação confere, porém os totais de entradas e saídas diferem do retrato do ERP. Verificar os dois lados.');
      if(c.semSaida)add(lab,'atencao','classificacao','Saídas diretas sem conta ou sem detalhamento. Verificar as parcelas próprias.','2 / 2.99',{},c.semSaida);
      if(c.semEntrada)add(lab,'atencao','classificacao','Entradas pendentes de identificação.','1 / 1.7',{},c.semEntrada);
      if(typeof audMes==='function')for(const a of audMes(r,context)){
        if(['coleta',...(!historico?['dfc','balanco']:[])].includes(a.grupo))add(lab,a.nivel,a.grupo,a.texto);
      }
      if(!historico&&typeof paramOperacao==='function'&&paramOperacao(lab)?.estoque==null)add(lab,'atencao','cadastros','Estoque de encerramento sem registro. Conferir o CMV.');
      if(!historico&&typeof dfcSaldos==='function'&&typeof monthSortKey==='function'&&context.saldos.get(monthSortKey(lab))?.inicial==null)add(lab,'atencao','dfc','Saldo inicial desconhecido. Solicitar comprovação bancária.');
      for(const a of r.pendencias||[]){
        if(['conta-renomeada-no-erp','conta-nova-no-erp'].includes(a.tipo)&&conflitos.some(c=>c.code===a.conta))continue;
        const chave=typeof chavePendencia==='function'?chavePendencia(r,a):'';
        const acao=ctx.cfg.gestao?.[chave]||{};
        add(lab,acao.situacao==='Resolvida'?'info':'atencao','classificacao',a.texto||a.tipo,a.conta,acao,cent(a.valor));
      }
    }
    for(const r of conflitos){
      const critico=r.flags.has('Código repetido')||r.flags.has('Valor inválido')||r.flags.has('Filhas acima do total');
      const mes=periodo(r.meses.map(x=>x.label));
      add(mes,critico?'falha':'atencao','estrutura',[...r.flags].join(' · ')+' · '+[...r.nomes.values()].join(' / '),r.code,{},null,[...r.origens].join(' · ')||r.traducao);
    }
    const ordem={falha:0,atencao:1,info:2};
    itens.sort((a,b)=>ordem[a.nivel]-ordem[b.nivel]||Math.abs(b.valor||0)-Math.abs(a.valor||0));
    const criticos=itens.filter(i=>i.nivel==='falha');
    const scope=de(regs)+' · '+periodo(m.map(r=>r.label))+' · '+num(m.length)+' meses · Impresilk + Universo. A posição é conjunta e o resultado por empresa não se reconstrói a partir dos totais.';
    const h=['Mês','Gravidade','Origem','Conta gerencial','Ocorrência','Valor de referência','Situação','Responsável','Prazo','Evidência','Conta original'];
    const linha=x=>[x.mes,niveis[x.nivel],grupos[x.grupo],x.codigo||'—',x.texto,verba(ctx,x.valor),x.acao.situacao||(x.nivel==='info'?'Informativa':'A conferir'),x.acao.responsavel||'—',dia(x.acao.prazo),x.acao.notas||x.acao.titulo||'—',x.origem||'—'];
    const lista=itens.filter(x=>(!p.gravidade||x.nivel===p.gravidade)&&(!p.origem||p.origem===x.grupo)&&(!p.busca||clean(linha(x).join(' ')).includes(clean(p.busca))));
    const hc=['Mês','Após a ponte','Caixa da fonte','Diferença','Base','Saídas sem plano','Saídas totais','Entradas a identificar'];
    const checks=m.map(c=>[c.label,verba(ctx,c.ponte),verba(ctx,c.base),verba(ctx,c.diferenca),c.previo?'Totais do Mubisys':'Plano 1 e 2',verba(ctx,c.semSaida),verba(ctx,c.saidas),verba(ctx,c.semEntrada)]);
    const ht=['Mês','Valor vinculado','Valor observado','Sem evidência','Qtd. vinculada','Qtd. observada','Controle'];
    const trilhas=m.map(({label,trilha:t})=>[label,t.contagem?verba(ctx,t.vinculado):'—',t.contagem?verba(ctx,t.base):'—',t.contagem?verba(ctx,t.base-t.vinculado):'—',t.n,t.contagem,t.conferida?'Totais conferem':'A confirmar']);
    const resumo=()=>nota(ctx,scope)+tabela(ctx,hc,checks);
    const detalheTrilha=()=>nota(ctx,scope)+tabela(ctx,ht,trilhas)+nota(ctx,'Receitas rateadas por O.S. podem ficar sem vínculo por baixa. Cobertura da trilha não comprova conciliação bancária nem cobertura completa da API.');
    const origem=()=>ctx.go('lancamentos');
    const cards=[
      card(ctx,'Diferença de caixa',dif==null?'Carga incompleta':verba(ctx,dif),'Após a ponte · absoluto','Por mês, resultado ajustado pela ponte menos entradas líquidas de saídas. Somam-se os módulos das diferenças. Sem total separado do ERP, a conferência é apenas interna.',resumo,()=>ctx.go('dre')),
      card(ctx,'Sem classificação',sum('semSaida')==null?'Carga incompleta':verba(ctx,sum('semSaida')),finite(pctSaidas)?percent(pctSaidas)+' das saídas':'Sem base percentual','Parcelas próprias de 2 e 2.99 divididas pelas saídas totais. Entradas a identificar ficam à parte.',resumo,()=>ctx.go('lancamentos',{natureza:'saida',revisao:'sem'})),
      card(ctx,'Cobertura da trilha',todos&&finite(cobertura)?percent(cobertura):tri('contagem')?'A conferir':'Sem trilha',tri('contagem')?num(tri('n'))+' de '+num(tri('contagem'))+' baixas':'Falta detalhe das baixas','Valor absoluto das baixas com vínculo único pela regra da coleta sobre o valor absoluto observado. A publicação do índice exige conciliação com os totais da origem em todos os meses.',detalheTrilha,origem),
      card(ctx,'Conflitos de contas',regs.length?num(conflitos.length):'Sem carga','Código e versão','Códigos distintos com conflito de estrutura, denominação ou classificação, contados uma vez por versão.',()=>tabela(ctx,['Conta','Versão','Motivo'],conflitos.map(x=>[x.code,x.versao,[...x.flags].join(' · ')])),()=>ctx.go('detalhe',{vista:'conflitos'})),
      card(ctx,'Pendências críticas',num(criticos.length),'Falhas a revisar','Falhas documentadas. A mesma baixa pode afetar vários controles. Sem identificador individual comum, não se somam valores de exposição.',()=>tabela(ctx,h,criticos.map(linha)),()=>alterar(ctx,'auditoria',{gravidade:'falha',origem:'',busca:''}))
    ];
    const controles=filtro(ctx,'auditoria','periodos','Período',[['atual','Recorte atual'],['todos','Todo o histórico']])+
      filtro(ctx,'auditoria','gravidade','Gravidade',[['','Todas'],...Object.entries(niveis)])+
      filtro(ctx,'auditoria','origem','Origem',[['','Todas'],...Object.entries(grupos)])+
      ctx.input('Conta ou situação',p.busca||'',v=>alterar(ctx,'auditoria',{busca:v}))+ctx.btn('Limpar filtros',()=>ctx.go('auditoria'));
    function ficha(x){
      const idx=m.findIndex(c=>c.label===x.mes);
      const contaExata=/^\d+(\.\d+)*$/.test(x.codigo);
      const rota=({cadastros:'parametros',balanco:'balanco',dfc:'dfc',coleta:'config',caixa:'dre',sequencia:'config',duplicidade:'lancamentos',datas:'lancamentos'})[x.grupo]||'conferencia';
      const verConta=contaExata?ctx.btn('Ver no plano de contas',()=>ctx.go('detalhe',{texto:x.codigo,conta:x.codigo})):'';
      const verBaixas=ctx.btn('Ver baixas do período',()=>ctx.go('lancamentos',contaExata?{conta:x.codigo}:x.grupo==='duplicidade'?{revisao:'repetidas'}:{}));
      const acao=historico?nota(ctx,'Para conferir esta ocorrência, selecione o mês no topo e retorne ao recorte atual.'):'<div class="g-tools">'+verConta+verBaixas+ctx.btn('Abrir '+(guiaNome(rota)),()=>ctx.go(rota))+'</div>';
      ctx.drawer(grupos[x.grupo]+' · '+x.mes,tabela(ctx,['Verificação','Registro'],linha(x).map((v,i)=>[h[i],v]))+
        (idx>=0?tabela(ctx,hc,[checks[idx]])+tabela(ctx,ht,[trilhas[idx]]):'')+acao);
    }
    const guiaNome=rota=>window.GGuia?.[rota]?.[0]||({parametros:'Parâmetros',balanco:'Balanço',dfc:'DFC'})[rota]||'Conferência';
    const pag=Math.min(Math.max(0,Math.floor((lista.length-1)/40)),Math.max(0,parseInt(p.pag,10)||0));
    const visiveis=lista.slice(pag*40,pag*40+40);
    const paginaN=n=>ctx.go('auditoria',{...p,pag:n});
    const paginar=lista.length>40?'<div class="g-tools">'+(pag?ctx.btn('Anterior',()=>paginaN(pag-1)):'')+nota(ctx,'Página '+(pag+1)+' de '+Math.ceil(lista.length/40))+
      ((pag+1)*40<lista.length?ctx.btn('Próxima',()=>paginaN(pag+1)):'')+'</div>':'';
    const grade=visiveis.length?ctx.table(['Ficha',...h.slice(0,7)],visiveis.map(x=>[ctx.btn('Abrir',()=>ficha(x)),...linha(x).slice(0,7).map(ctx.esc)])):nota(ctx,'Nenhuma ocorrência encontrada nesta seleção.');
    const html=caixa('Conferência da DRE e do caixa',nota(ctx,scope)+'<div class="g-tools">'+controles+'</div>'+
      '<details><summary>Conferir valores mensais e cobertura das baixas</summary>'+resumo()+detalheTrilha()+'</details>'+
      nota(ctx,num(lista.length)+' de '+num(itens.length)+' ocorrências. Os filtros de lista preservam os indicadores do período. A conferência matemática não substitui o extrato bancário.')+
      paginar+grade);
    return {cards,html,rows:[[scope],h,...lista.map(linha),[],hc,...checks,[],ht,...trilhas]};
  }

  const brMes = iso => /^\d{4}-\d\d-/.test(iso||'')?iso.slice(0,7):'';
  function calendario(ctx) {
    return labels(ctx).map(label=>{
      const r=ctx.records.find(m=>m.label===label),comp=ctx.cfg.demonstrativosCompetencia?.meses?.[keyOf(label)];
      const q=DREFinancas.qualidade(r), fim=DREFinancas.periodo(label)?.ate;
      const fechado=statusFecho(ctx.cfg,label), estado=fechado?.estado||r?.qualidade?.estado;
      const formal=({fechado:'Fechado',reaberto:'Reaberto'})[estado]||'Pendente';
      const valida=r&&['1','2'].every(k=>finite(conta(r,k)?.value));
      const corte=r?.qualidade?.ate||r?.previaERP?.periodo?.ate;
      const parcial=!!r&&(q.parcial||!!corte&&corte<fim||fim>=ctx.hoje);
      const caixa=!r?'Sem registro':!valida?'Totais inválidos':parcial?'Parcial':q.comparavel?'Cobertura registrada':'A conferir';
      const competencia=!comp?'Sem registro':comp.estado==='fechado'?'Fechada':comp.estado==='preenchido'?'Preenchida':'Parcial';
      return {label,fonte:r?de([r]):'Sem carga',caixa,competencia,formal,fechado,coleta:coleta(r),corte,valida,parcial};
    });
  }

  function configuracoes(ctx){
    const p=ctx.params||{}, s=typeof state==='undefined'?{}:state, g=ctx.cfg.gestao||{}, acessos=s.permissoes||{};
    const calendarioMeses=calendario(ctx), st=s.gColeta?.status, t=st?.ultimaTentativa;
    const agora=Date.parse(st?.agora)||Date.now();
    const fontes=ctx.records.filter(r=>r.origem==='erp'&&finite(Date.parse(coleta(r)))&&['1','2'].every(k=>finite(conta(r,k)?.value)));
    const ultima=fontes.sort((a,b)=>Date.parse(coleta(b))-Date.parse(coleta(a)))[0];
    const ts=coleta(ultima),prazo=g.alertas?.horas;
    const idade=ts&&agora>=Date.parse(ts)?(agora-Date.parse(ts))/3600000:null;
    const atrasou=idade!=null&&finite(prazo)&&prazo>0?idade>prazo:null;
    const tentMes=t?.em&&finite(Date.parse(t.em))?new Date(Date.parse(t.em)-3*3600000).toISOString().slice(0,7):'';
    const falha=t?.ok===false&&calendarioMeses.some(m=>brMes(DREFinancas.periodo(m.label)?.de)===tentMes);
    const eventos=[
      ['Corte do ERP',dia(ultima?.qualidade?.ate),ultima?.label||'Sem registro'],
      ['Coleta mais recente',data(ts),'Mubisys · totais presentes'],
      ['Leitura da nuvem',data(s.updated),'Base recebida pelo painel'],
      ['Última conclusão',data(st?.ultimaConclusao?.em),'Rotina do Mubisys'],
      ['Última tentativa',data(t?.em),t?.ok?'Concluída':t?.ok===false?'Falhou':s.gColeta?.erro?'Consulta indisponível':'Sem registro']
    ];
    const agendamento=st?.horarios?.length?'Horários da rotina em Brasília · '+st.horarios.join(' · '):'Horários da rotina não recebidos.';
    const hist=()=>tabela(ctx,['Evento','Referência','Origem'],eventos)+nota(ctx,agendamento)+
      nota(ctx,'A última tentativa é a única execução disponível para consulta. Uma falha não substitui a última base íntegra. O histórico de falhas precisa de um registro por execução.');
    const completos=calendarioMeses.filter(x=>x.valida&&!x.parcial).length;
    const fechados=calendarioMeses.filter(x=>x.formal==='Fechado').length,reabertos=calendarioMeses.filter(x=>x.formal==='Reaberto').length;
    const hh=['Mês','Fonte','Corte','Coleta','Caixa','Competência','Fechamento mensal','Responsável','Em'];
    const linha=x=>[x.label,x.fonte,dia(x.corte),data(x.coleta),x.caixa,x.competencia,x.formal,x.fechado?.por||'—',data(x.fechado?.em)];
    const detalhe=()=>tabela(ctx,hh,calendarioMeses.map(linha))+nota(ctx,'Meses com totais e sem corte parcial podem ainda depender de validação. Fechamento formal, conciliação e cobertura da coleta são verificações distintas.');
    const cards=[
      card(ctx,'Última coleta válida',ts?data(ts):'Sem coleta',ultima?.label||'Mubisys','Última carga do ERP com ambos os totais financeiros válidos, entre todos os meses recebidos. A leitura da nuvem é um evento separado.',hist),
      card(ctx,'Fontes atrasadas',atrasou===null?'Sem referência':atrasou?'1 de 1':'0 de 1',idade==null?'Hora a conferir':idade.toLocaleString('pt-BR',{maximumFractionDigits:1})+' h desde a coleta',finite(prazo)?'Mubisys · limite de '+prazo+' horas definido nos alertas.':'Sem limite de atraso cadastrado. A idade indica o tempo desde a coleta.',hist),
      card(ctx,'Cargas com falha',falha?'Ao menos 1':'Sem histórico',falha?'Última tentativa falhou':'Histórico indisponível','Última tentativa disponível na rotina, pela data de execução. O total de falhas do período não pode ser inferido pela ausência de erros recentes.',hist),
      card(ctx,'Cobertura dos meses',completos+' de '+calendarioMeses.length,calendarioMeses.filter(x=>x.parcial).length+' parciais · caixa','Meses de caixa com ambos os totais disponíveis e sem sinal de coleta parcial sobre os meses esperados. A competência é exibida separadamente.',detalhe),
      card(ctx,'Fechamentos',fechados+' de '+calendarioMeses.length, reabertos+' reabertos · '+(calendarioMeses.length-fechados-reabertos)+' pendentes','Registro de fechamento mensal atualizado pela última ação de fechar ou reabrir. O fechamento bancário diário fica em uma consulta própria.',detalhe,()=>ctx.go('conferencia'))
    ];
    const filtroMeses=calendarioMeses.filter(m=>(!p.fonte||p.fonte===m.fonte)&&(!p.estado||m.formal===p.estado));
    const controles=filtro(ctx,'config','fonte','Fonte',[['','Todas'],...options(calendarioMeses.map(m=>m.fonte))])+filtro(ctx,'config','estado','Fechamento mensal',[['','Todos'],...options(['Fechado','Reaberto','Pendente'])]);
    const op=ctx.cfg.parametros?.operacao?.[brMes(DREFinancas.periodo(ctx.periodo)?.de)];
    const giro=typeof GOperacao!=='undefined'&&GOperacao.posicao&&ctx.load?GOperacao.posicao(ctx).giro:null;
    const corte=giro?.pagar?.corte||giro?.receber?.corte;
    const regras=[['Saldo inicial',verba(ctx,cent(op?.saldoInicial)),ctx.periodo,data(op?.revisadoEm)],
      ['Reserva de caixa',verba(ctx,cent(g.plano?.reserva)),'Planejamento',data(g.plano?.atualizadoEm)],
      ['Provisão acima de 90 dias',finite(op?.pdd90)?percent(op.pdd90):'—',ctx.periodo,data(op?.revisadoEm)],
      ['Corte de dívida antiga',dia(corte?.data),corte?.origem||'Carteiras','—']];
    const perfil=acessos.admin?'Administração':acessos.edicao?'Edição':acessos.leitura?'Consulta':'Sem acesso confirmado';
    const html=caixa('Cobertura e fechamento por mês','<div class="g-tools">'+controles+'</div>'+tabela(ctx,hh,filtroMeses.map(linha))+
      nota(ctx,'Os filtros de fonte e fechamento alteram só o calendário. A rotina do ERP mostra a posição mais recente, inclusive quando o mês selecionado é histórico.')+
      '<details><summary>Rotina do Mubisys e leitura da nuvem</summary>'+hist()+'</details>'+
      '<details><summary>Perfil, parâmetros e vigência</summary>'+nota(ctx,'Perfil atual · '+perfil+'. As consultas desta prévia não solicitam coleta nem gravam alterações.')+
      tabela(ctx,['Regra','Valor','Referência','Revisão'],regras)+nota(ctx,'Faltam identificação do revisor e aprovação individual das regras quando a fonte registra apenas a data.')+'</details>');
    return {cards,html,rows:[hh,...filtroMeses.map(linha),[],['Evento','Referência','Origem'],...eventos,[],['Regra','Valor','Referência','Revisão'],...regras]};
  }

  function pagina(id,ctx){
    return ({auditoria,orcamento,detalhe:plano,config:configuracoes})[id](ctx);
  }
  window.GControle={pagina,catalogo,compararMeta,trilha,conciliar,calendario};
})();
