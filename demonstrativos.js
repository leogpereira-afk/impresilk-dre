/* Visões mensais, separadas por regime. Nenhuma gravação acontece ao navegar. */
const dreUI={base:'caixa',detalhar:false,movimento:false};
/* Movimento de caixa: só o que o ERP registra (entradas, saídas e a diferença). As
   rubricas antigas (F.resumo: "pagamentos da operação", "parcelas de ativos"…)
   classificavam diferente da DRE Simples — parcelamento do DAS e compra de máquina
   caíam na operação — e a mesma tela mostrava dois números para a mesma coisa. Desde
   a v119 as linhas vêm só da DRE Simples (tela, PDF e planilha). */
const linhasCaixa=[
 ['entradas','(+) Recebimentos considerados','total','Recebimento'],
 ['saidas','(−) Pagamentos considerados','total','Pagamento'],
 ['variacao','(=) Variação do caixa no mês','result','Variação de caixa']
].map(([id,nome,tipo,termo])=>({id,nome,tipo,termo}));
function mesesDRE(periodo=state.periodo){const ano=Number(periodo.split('/')[1])||new Date().getFullYear();return PT_MON.map((m,i)=>{const label=m+'/'+ano,reg=state.records.find(r=>monthSortKey(r.label)===ano*12+i)||null,comp=DRECompetencia.obter(state.cfg,safeId(label));return {label,reg,comp};});}
function valorDRE(v,ratio=false){return v==null?'<span class="muted" title="Não apurado: faltam informações">—</span>':ratio?(Math.round(Number(v)*10)/10+0).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1}).replace('-','−')+'%':money(v);}
function dadosDRE({base=dreUI.base,periodo=state.periodo}={}){
 const competencia=base==='competencia',cols=mesesDRE(periodo),ate=cols.findIndex(x=>x.label===periodo)+1||12,periodos=cols.slice(0,ate);
 const valores=cols.map(x=>competencia?DREModelo.calcular(x.comp?.valores||{}):x.reg&&F.valorConta(x.reg,'1')!=null&&F.valorConta(x.reg,'2')!=null?F.resumo(x.reg):{});
 const escopos=new Set(periodos.filter(x=>competencia?x.comp:x.reg).map(x=>competencia?x.comp.company.trim().toLocaleLowerCase('pt-BR'):JSON.stringify([x.reg.company,x.reg.basis,x.reg.qualidade?.escopo,x.reg.qualidade?.regra])));
 let soma={};if(escopos.size<=1){if(competencia)soma=DREModelo.acumulado(periodos.map(x=>x.comp));else for(const row of linhasCaixa){const vs=valores.slice(0,ate).map(v=>v[row.id]);soma[row.id]=vs.some(v=>v==null)?null:vs.reduce((s,v)=>s+Math.round(v*100),0)/100;}}
 return {competencia,cols,ate,valores,soma,mesmoEscopo:escopos.size<=1,linhas:(competencia?DREModelo.linhas:linhasCaixa).filter(r=>dreUI.detalhar||r.tipo!=='detail')};
}
// DRE Simples de vários meses (PDF e planilha): o valor de cada linha em cada mês
// (null sem dados) e o acumulado de janeiro até o mês `ate` (null se faltar mês).
function dreSimplesValores(labels,ate){
 const ms=labels.map(l=>dreMesCaixa(l));
 return {ms,linhas:DRESimples.LINHAS,valor:(i,id)=>ms[i]?.a?.linhas?.[id]??null,acumulado:ate>=0?dreAnoCaixa(ms,ate).linhas:null};
}
function statusCompetencia(c){return !c?'Não preenchido':c.estado==='preenchido'?'Preenchido · a validar':'Preenchimento parcial';}

// Uma seleção para tela, PDF e CSV. A comparação não depende das 12 colunas
// do ano atual: janeiro pode comparar dezembro anterior. Vazio é SEM comparação.
function dreResolverComparacao({base=dreUI.base,periodo=state.periodo,comparar=state.comparar}={}){
 const competencia=base==='competencia',ativo=!!String(comparar||'').trim();
 const obter=label=>{
  const m=dreMesCaixa(label),comp=competencia?DRECompetencia.obter(state.cfg,safeId(label)):null;
  const valores=competencia?DREModelo.calcular(comp?.valores||{}):m.reg&&F.valorConta(m.reg,'1')!=null&&F.valorConta(m.reg,'2')!=null?F.resumo(m.reg):{};
  return {...m,comp,valores,simples:m.a};
 };
 const atual=obter(periodo),anterior=ativo?obter(comparar):null;
 let c={pode:false,ressalva:false,motivo:'Sem comparação selecionada.'};
 if(ativo&&!competencia)c=F.comparavelComRessalva(atual.reg,anterior.reg);
 if(ativo&&competencia){
  const empresa=x=>String(x?.company||'').trim().toLocaleLowerCase('pt-BR');
  const presentes=!!atual.comp&&!!anterior.comp,mesmaEmpresa=presentes&&!!empresa(atual.comp)&&empresa(atual.comp)===empresa(anterior.comp);
  c={pode:mesmaEmpresa,ressalva:mesmaEmpresa,motivo:!presentes?'Falta a apuração de um dos períodos.':!mesmaEmpresa?'empresas diferentes ou não informadas nas duas apurações':'Competência informada: confira as fontes das duas apurações.'};
 }
 return {competencia,ativo,atual,anterior,...c};
}

// Contexto reproduzível junto dos arquivos; ausência de origem/versão não vira
// uma validação inventada. O fuso é explícito, independente do aparelho.
function dreMetadadosExportacao(labels,{base=dreUI.base,comparar=state.comparar,agora=new Date()}={}){
 const fuso='America/Sao_Paulo',competencia=base==='competencia';
 const data=v=>v&&!Number.isNaN(new Date(v).getTime())?new Date(v).toLocaleString('pt-BR',{timeZone:fuso})+' ('+fuso+')':'Não informada';
 const gerais=[['Emitido em',data(agora)],['Base',competencia?'Competência informada':'Caixa gerencial'],['Comparação selecionada',comparar||'Sem comparação'],['Leitura da nuvem',data(state.updated)],['Conciliação bancária','Não verificada nesta exportação']];
 const periodos=[...new Set(labels.filter(Boolean))].map(label=>{
  const m=dreResolverComparacao({base,periodo:label,comparar:''}).atual,r=competencia?m.comp:m.reg,q=competencia?null:F.qualidade(m.reg);
  return {periodo:label,escopo:r?.company||'Não informado',fonte:competencia?r?.fonte||'Não informada':r?.origem||'Não informada',corte:competencia?'Competência de '+label:q?.coletadoAte||'Não informado',situacao:competencia?statusCompetencia(r):q.rotulo,cobertura:competencia?'Apuração informada; não valida a cobertura do ERP':r?.qualidade?.apiContratoValidado===true?'Contrato da API registrado como validado':r?.qualidade?.apiContratoValidado===false?'Contrato da API não validado':'Validação do contrato da API não informada',coleta:data(competencia?r?.revisadoEm:q?.coletadoEm),versao:competencia?r?.revisao||'Não informada':r?.qualidade?.regra||'Não informada'};
 });
 return {emitidoEm:data(agora),fuso,gerais,periodos};
}
function dreMetadadosLinhas(m){
 return [[],['Contexto da exportação'],...m.gerais,[],['Período','Empresa / escopo','Fonte','Corte / abrangência','Situação','Cobertura','Coleta / revisão','Versão / regra'],...m.periodos.map(p=>[p.periodo,p.escopo,p.fonte,p.corte,p.situacao,p.cobertura,p.coleta,p.versao])];
}

/* ── COMPARATIVO NA PRÓPRIA LINHA ────────────────────────────────────────
   A matriz mostrava 12 números e nada mais: sem peso, sem direção e sem
   desenho. Aqui cada rubrica ganha, na mesma linha, o traço dos 12 meses, o
   peso sobre a base do mês e a variação contra o mês anterior.

   O peso usa como base a RECEITA (competência) ou o total de entradas/saídas
   do próprio lado (caixa) — comparar uma saída com a receita daria um
   percentual sem significado na base gerencial.

   A variação só aparece quando os dois meses são comparáveis: escopo,
   cobertura e critério iguais. Fora disso fica "—" em vez de um número que
   parece medida e não é. */
function baseDoPeso(d,i,r){
 if(d.competencia)return d.valores[i].liquida;
 const saida=['saidas','pagamentosOperacionais','socios','parcelasAtivos','dividas','transferencias','investimentos','pendentes'];
 return saida.includes(r.id)?d.valores[i].saidas:d.valores[i].entradas;
}
/* Para onde a linha "melhora". Dívida e empréstimo ficam em 0 de propósito:
   aumento de dívida nunca é movimento favorável, e pagar mais dívida também não
   é "piora" — a seta aparece, a cor não. Linha nova sem entrada aqui fica
   neutra, nunca com cor chutada. Variação do caixa: subir é bom em todo o app
   (decisão do dono na v133), igual em DIRECAO_SIMPLES. */
const DIRECAO_DA_LINHA={
 // caixa
 entradas:1,operacionais:1,emprestimos:0,rendimentos:1,naoIdentificadas:-1,outrasEntradas:0,
 saidas:-1,pagamentosOperacionais:-1,socios:-1,parcelasAtivos:0,investimentos:0,dividas:0,
 transferencias:0,pendentes:-1,variacao:1,
 // competência
 bruta:1,produtos:1,servicos:1,outrasVendas:1,deducoes:-1,devolucoes:-1,descontos:-1,tributosVendas:-1,
 liquida:1,custos:-1,cmv:-1,bruto:1,margemBruta:1,despesasVendas:-1,administrativas:-1,outrasDespesas:-1,
 outrasReceitas:1,equivalencia:1,operacional:1,margemOperacional:1,receitasFinanceiras:1,
 despesasFinanceiras:-1,antesTributos:1,tributosLucro:-1,tributosDiferidos:0,continuadas:1,
 descontinuadas:1,liquido:1,margemLiquida:1,da:0,ebitda:1,margemEbitda:1,
};
function celulaComparativo(d,r){
 const i=d.ate-1,serie=d.valores.slice(0,d.ate).map(v=>v[r.id]??null);
 const atual=d.valores[i]?.[r.id]??null,anterior=i>0?(d.valores[i-1]?.[r.id]??null):null;
 // rubricas que já SÃO percentual não recebem peso nem valor em reais
 const ratio=r.tipo==='ratio';
 // "100% do mês" na própria linha-base é ruído; variação do caixa dividida
 // pela receita também não mede nada. Nesses casos o peso é omitido.
 const semPeso=ratio||['entradas','saidas','variacao','bruta','liquida'].includes(r.id)||r.tipo==='total';
 const base=semPeso?null:baseDoPeso(d,i,r);
 const peso=!semPeso&&atual!=null&&base?atual/base*100:null;
 // Não usar qualidade().comparavel como liga/desliga: o coletor grava
 // apiContratoValidado:false em todo mês e a coluna inteira ficava em "sem
 // comparação". Aqui o bloqueio duro (empresa/base/critério) continua, e a
 // cobertura não validada vira o asterisco que o resto do painel já usa.
 let comparavel=atual!=null&&anterior!=null,ressalva=false;
 if(comparavel&&!d.competencia){
  const a=d.cols[i]?.reg,b=d.cols[i-1]?.reg,c=F.comparavelComRessalva(a,b);
  comparavel=c.pode;ressalva=c.ressalva;
 }
 if(comparavel&&d.competencia)comparavel=!!d.cols[i]?.comp?.company&&!!d.cols[i-1]?.comp?.company&&String(d.cols[i]?.comp?.company||'').trim().toLowerCase()===String(d.cols[i-1]?.comp?.company||'').trim().toLowerCase();
 const delta=comparavel?Math.round((atual-anterior)*100)/100:null;
 const pct=comparavel&&anterior>0?delta/Math.abs(anterior)*100:null;
 // Subir é bom (+1), ruim (−1) ou nenhum dos dois (0) — declarado linha a
 // linha. Adivinhar pela palavra no nome invertia a cor: "resultado antes dos
 // TRIBUTOS" e "receitas FINANCEIRAS" subindo saíam vermelhos; devoluções e
 // descontos subindo, verdes; "Saídas" (com acento) escapava de "saida".
 const dir=DIRECAO_DA_LINHA[r.id]??0;
 const tom=delta==null||delta===0||!dir?'':((delta>0)===(dir>0)?'delta-bom':'delta-ruim');
 const seta=delta==null?'':delta>0?'▲':delta<0?'▼':'■';
 const tomLinha=delta==null||delta===0||!dir?'':((delta>0)===(dir>0)?'cai':'sobe');
 return `<td class="num col-relatorio"><div class="dre-compare">
  ${miniSerie(serie,{tom:tomLinha})}
  <b>${delta==null?'<span class="muted">sem comparação</span>':`<span class="${tom}" ${ressalva?'title="Cobertura ainda não validada nos dois meses: confira antes de decidir."':''}>${seta} ${esc(ratio?(Math.round(Math.abs(delta)*10)/10+0).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+' p.p.':money(Math.abs(delta)))}${pct!=null&&!ratio?' · '+(Math.round(Math.abs(pct)*10)/10+0).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%':''}</span>`}</b>
  ${peso!=null?`<span>${(Math.round(peso*10)/10+0).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1}).replace('-','−')}% do mês</span>`:''}
 </div></td>`;
}
function tabelaDRE(d){
 const COLAPSAVEL=['cobertura-nao-validada','aguardando-conferencia'];
 const q=d.cols.map(x=>d.competencia?null:F.qualidade(x.reg));
 const rot=d.cols.map((x,i)=>d.competencia?statusCompetencia(x.comp):q[i].rotulo);
 const conta={};rot.forEach((r,i)=>{if(r&&!d.competencia&&COLAPSAVEL.includes(q[i].estado))conta[r]=(conta[r]||0)+1;});
 const par=Object.entries(conta).sort((a,b)=>b[1]-a[1])[0];
 const comum=par&&par[1]>=3?par[0]:null;
 const glifo=comum==='Cobertura a conferir',legenda=comum?(glifo?` · <b class="marca-conferir">°</b> = ${esc(comum)}`:` · mês sem rótulo = ${esc(comum)}`):'';
 return `<div class="dre-table-wrap" tabindex="0" role="region" aria-label="Demonstrativo mensal. Role para acompanhar os meses."><table class="dre-table"><caption>${d.competencia?'DRE por competência':'Demonstrativo gerencial de caixa'} · ${esc(state.periodo.split('/')[1])} · valores em R$ · — = não apurado${legenda}</caption><thead><tr><th scope="col">Conta / resultado</th><th scope="col" class="num col-relatorio">12 meses<small>e vs mês anterior${comum?' · '+esc(comum.toLowerCase()):''}</small></th>${d.cols.map((x,i)=>`<th scope="col" class="num ${x.label===state.periodo?'selected-month':''}"><button data-period="${esc(x.label)}">${esc(x.label)}</button>${comum&&rot[i]===comum&&COLAPSAVEL.includes(q[i]?.estado)?(glifo?`<b class="marca-conferir" title="${esc(comum)}">°</b>`:`<small class="sr-only">${esc(comum)}</small>`):`<small>${esc(rot[i]||'')}</small>`}</th>`).join('')}<th scope="col" class="num">Acumulado<small>Jan até ${esc(state.periodo.split('/')[0])}</small></th></tr></thead><tbody>${d.linhas.map(r=>`<tr class="dre-row-${r.tipo}"><th scope="row"><span>${esc(r.nome)}</span><button class="term-help" data-term="${esc(r.termo)}" aria-label="Entender ${esc(r.termo)}">?</button></th>${celulaComparativo(d,r)}${d.valores.map((v,i)=>`<td class="num ${d.cols[i].label===state.periodo?'selected-month':''} ${tomDoValor(r.id,v[r.id])||(v[r.id]<0?'neg':'')}"><button class="cfo-value" data-cfo-rubrica="${esc(r.id)}" data-cfo-period="${esc(d.cols[i].label)}" data-cfo-base="${d.competencia?'competencia':'caixa'}" aria-label="Analisar ${esc(r.nome)} em ${esc(d.cols[i].label)}">${valorDRE(v[r.id],r.tipo==='ratio')}</button></td>`).join('')}<td class="num dre-accumulated ${tomDoValor(r.id,d.soma[r.id])}"><button class="cfo-value" data-cfo-acumulado="${esc(r.id)}" aria-label="Analisar acumulado de ${esc(r.nome)}">${valorDRE(d.soma[r.id],r.tipo==='ratio')}</button></td></tr>`).join('')}</tbody></table></div>`;}
function disponibilidadeCompetencia(d){
 const preenchidos=d.cols.filter(x=>x.comp);
 return `<details class="dre-period-control"><summary>Informar outro mês ou ano</summary><label>Mês da apuração<input id="drePeriodo" type="month" min="2000-01" max="2100-12" value="${esc(F.periodo(state.periodo)?.de.slice(0,7)||'')}"></label></details><div class="dre-coverage"><b>${preenchidos.length} de 12 meses com apuração registrada em ${esc(state.periodo.split('/')[1])}</b>. Escolha o mês para consultar ou preencher.</div>`;
}
function contasRegistradasDRE(reg){
 if(!reg)return '';
 const other=state.records.find(x=>x.label===state.comparar);
 return `<details class="dre-criteria"><summary>Contas registradas em ${esc(state.periodo)} · árvore do ERP</summary><p class="hint">Classificação original do ERP. Clique na conta para consultar a origem. Uma rubrica gerencial sem todos os componentes permanece não apurada.</p><div class="source-grid">${['1','2'].map(code=>{const c=F.composicao(reg,code);return `<div class="table-scroll"><table><caption>${code==='1'?'Entradas':'Saídas'} · ${money(c.total)}</caption><thead><tr><th scope="col">Conta</th><th scope="col" class="num">Valor</th><th scope="col" class="num">% do total</th>${other?'<th scope="col" class="num">Δ mês</th>':''}</tr></thead><tbody>${c.itens.map(x=>{const cmp=x.residuo?null:F.compararConta(reg,other,x.code);return `<tr><th scope="row">${x.residuo?esc(x.name):`<button data-account="${esc(x.code)}">${esc(x.name)}</button>`}</th><td class="num ${tomDoValor(code==='1'?'entradas':'saidas',x.value)}">${valorDRE(x.value)}</td><td class="num">${x.value!=null&&c.total?valorDRE(x.value/c.total*100,true):'—'}</td>${other?`<td class="num ${cmp?.permitida?tomDelta(dirConta(x.code),cmp.delta):''}">${cmp?.permitida?(cmp.delta>0?'▲ ':cmp.delta<0?'▼ ':'')+valorDRE(Math.abs(cmp.delta)):'<span title="Base, conta ou cobertura não comparável">—</span>'}</td>`:''}</tr>`;}).join('')}</tbody></table></div>`;}).join('')}</div><div class="actions"><button id="dreContasCSV">Planilha das contas do mês</button><button data-go="detalhe">Comparar contas no ano</button></div></details>`;
}
function renderDRE(){
 const d=dadosDRE(),atual=d.cols.find(x=>x.label===state.periodo),calc=atual?d.valores[d.cols.indexOf(atual)]:{};
 const controls=`<div class="dre-controls"><div class="dre-switch" role="group" aria-label="Regime do demonstrativo"><button data-dre-base="caixa" aria-pressed="${!d.competencia}">🏦 Gerencial de caixa</button><button data-dre-base="competencia" aria-pressed="${d.competencia}">📑 Por competência</button></div><div class="actions"><button id="dreCSV">↓ Planilha CSV</button><button id="drePrint">Imprimir / PDF</button></div></div>`;
 const intro=d.competencia?`<div class="dre-intro"><div><h2>O resultado econômico, mês a mês</h2><p>Receita, custos, despesas e lucro no período em que aconteceram.</p><small>${esc(atual?.comp?atual.comp.company+' · Fonte: '+atual.comp.fonte+' · Revisão: '+dataBR(atual.comp.revisadoEm):'A base atual contém caixa. A competência precisa de valores reconhecidos e revisados para cada mês.')}</small></div><button id="editarCompetencia" class="primary" ${state.permissoes.admin?'':'disabled'}>${atual?.comp?'Revisar':'Preencher'} ${esc(state.periodo)}</button></div>${!state.permissoes.admin?'<p class="hint">O preenchimento compartilhado está disponível para administradores do DRE.</p>':''}`:`<div class="dre-intro"><div><h2>O movimento do dinheiro, mês a mês</h2><p>Recebimentos, pagamentos e a diferença entre os dois.</p><small>Base gerencial filtrada por “compõe DRE”. Não representa lucro por competência nem saldo bancário disponível.</small></div></div>`;
 const simples=d.competencia?null:dreSimplesCaixa();
 const cards=d.competencia?`<div class="cards cards-controle">${metricRubricaCFO('liquida','Receita líquida',calc.liquida,state.periodo,'metric-param')}${metricRubricaCFO('liquido','Lucro / prejuízo líquido',calc.liquido,'Após financeiro e tributos','metric-param')}${metricRubricaCFO('margemLiquida','Margem líquida',calc.margemLiquida,'Lucro líquido ÷ receita líquida','metric-param')}</div>`:simples.cards;
 const dadosNota=d.competencia?'Campos não preenchidos impedem os subtotais que dependem deles. Zero deve ser confirmado como zero ou não aplicável. EBITDA usa as operações continuadas e soma de volta a depreciação e amortização já incluídas nos custos e despesas.':'Os totais conservam a classificação de cada mês. Abra as rubricas para ver a decomposição. Meses parciais e mudanças de classificação exigem conferência antes de comparar.';
 const chart=d.competencia&&!d.valores.some(v=>v.liquida!=null||v.liquido!=null)?painelGrafico('Receita líquida e resultado ao longo do ano','Gráfico por competência','<p class="empty">O gráfico será preenchido conforme as receitas e os resultados mensais forem apurados.</p>'):d.competencia?painelGrafico('Receita líquida e resultado ao longo do ano','Valores por competência informados; mês vazio permanece sem barra.',graficoBarras(d.cols.map((x,i)=>({label:x.label,reg:x.comp,qualidade:{comparavel:false,rotulo:statusCompetencia(x.comp)},receita:d.valores[i].liquida,resultado:d.valores[i].liquido})),[{chave:'receita',nome:'Receita líquida',cor:'var(--chart-in)'},{chave:'resultado',nome:'Lucro / prejuízo',cor:'var(--chart-net)'}],'Receita e resultado por competência')):graficoEvolucao();
 if(d.competencia&&!atual?.comp){
  return controls+disponibilidadeCompetencia(d)+`<section class="source-empty"><h2>Falta a apuração de ${esc(state.periodo)}</h2><p>Resultado não apurado. Preencha as rubricas com o balancete ou a apuração revisada. Caixa e custos informados nas O.S. não substituem a competência.</p><div class="actions"><button id="editarCompetencia" class="primary" ${state.permissoes.admin?'':'disabled'}>Preencher ${esc(state.periodo)}</button></div>${!state.permissoes.admin?'<p class="hint">Preenchimento disponível para administradores.</p>':''}</section><details class="dre-criteria"><summary>Consultar estrutura da DRE e meses preenchidos</summary>${typeof tabelaDRECompacta==='function'?tabelaDRECompacta(d):tabelaDRE(d)}</details>`+(d.cols.some(x=>x.comp)?chart:'');
 }
 return controls+(d.competencia?disponibilidadeCompetencia(d)+intro:`<details class="dre-criteria"><summary>Base e critérios de caixa</summary>${intro}</details>`)+cards+(d.competencia?dreSimplesCompetencia(d):simples.resto+contasRegistradasDRE(atual?.reg))+(d.competencia?(h=>h):(h=>`<details class="card dre-movimento"${dreUI.movimento?' open':''}><summary><h2 class="card-titulo">Movimento de caixa · entradas e saídas</h2></summary><div class="card-body">${h}</div></details>`))(painelGrafico(d.competencia?'Demonstração do resultado':'Movimento de caixa',`${typeof gestaoUI!=='undefined'&&gestaoUI.dre==='mes'?'Mês selecionado e comparação':'Janeiro a dezembro'} · acumulado até ${state.periodo}`,`<div class="actions">${d.competencia?`<label class="check-label"><input id="dreDetalhar" type="checkbox" ${dreUI.detalhar?'checked':''}>Abrir rubricas detalhadas</label>`:''}${typeof gestaoUI==='undefined'||gestaoUI.dre==='ano'?`<button id="dreMesAtual">Ir à coluna de ${esc(state.periodo)}</button>`:''}</div>${typeof tabelaDRECompacta==='function'?tabelaDRECompacta(d):tabelaDRE(d)}<p class="hint">${dadosNota}</p><p class="hint">O acumulado fica sem valor quando falta algum mês ou os escopos diferem. Meses parciais continuam parciais no acumulado. ${d.mesmoEscopo?'':'Há empresas ou critérios diferentes neste ano.'}</p>`))+card('Evolução e relatórios',chart+(d.competencia?'':relatoriosDRE()),false)+(atual?.comp?.notas?card('Notas de '+state.periodo,`<p class="preserve-lines">${esc(atual.comp.notas)}</p>`,false):'');
}
function wireDRE(){
 if($$('dreContasCSV'))$$('dreContasCSV').onclick=()=>{const reg=regAtual(),rows=[['Contas registradas',state.periodo,reg?.company||''],['Natureza','Código','Conta','Valor R$','Percentual do total'],...['1','2'].flatMap(code=>{const c=F.composicao(reg,code);return c.itens.map(x=>[code==='1'?'Entrada':'Saída',x.code,x.name,x.value==null?'Não apurado':x.value.toFixed(2).replace('.',','),x.value!=null&&c.total?(x.value/c.total*100).toFixed(2).replace('.',','):'Não apurado']);})];download('contas-dre-'+safeId(state.periodo)+'.csv','\ufeff'+rows.map(r=>r.map(celulaCSV).join(';')).join('\n'),'text/csv');};
 // A apuração também abre dentro do diálogo. render() sozinho só troca o painel de fundo.
 const atualizarApuracao=(origem,periodo)=>{
  const noDialogo=$$('detailDialog')?.open&&$$('detailContent')?.contains?.(origem);
  if(periodo)selecionarPeriodo(periodo);
  else render();
  if(noDialogo){
   dialog('Apuração e revisões',renderDRE());
   wireDRE();
  }
 };
 if($$('drePeriodo'))$$('drePeriodo').onchange=e=>{
  if(!e.target.validity.valid||!e.target.value)return;
  const [y,m]=e.target.value.split('-');
  atualizarApuracao(e.target,PT_MON[Number(m)-1]+'/'+y);
 };
 document.querySelectorAll('[data-dre-base]').forEach(b=>b.onclick=()=>{dreUI.base=b.dataset.dreBase;atualizarApuracao(b);});
 if($$('dreDetalhar'))$$('dreDetalhar').onchange=e=>{dreUI.detalhar=e.target.checked;atualizarApuracao(e.target);};
 if($$('editarCompetencia')){
  const mes=state.periodo;
  $$('editarCompetencia').onclick=()=>abrirCompetencia(mes);
 }
 if($$('dreMesAtual'))$$('dreMesAtual').onclick=()=>{const wrap=document.querySelector('.dre-table-wrap'),cell=wrap?.querySelector('thead .selected-month');if(wrap&&cell)wrap.scrollTo({left:Math.max(0,cell.offsetLeft-wrap.querySelector('th').offsetWidth),behavior:'smooth'});};
 if($$('drePrint'))$$('drePrint').onclick=()=>exportarCFO({tipo:typeof gestaoUI!=='undefined'&&gestaoUI.dre==='mes'?'mensal':'anual',periodo:state.periodo,base:dreUI.base},$$('drePrint'));
 if($$('dreCSV'))$$('dreCSV').onclick=()=>exportarDRECSV();
 // o Movimento de caixa fica aberto entre redesenhos (trocar a visão ou detalhar redesenha a tela)
 {const mov=document.querySelector('.dre-movimento');if(mov)mov.ontoggle=()=>{dreUI.movimento=mov.open;};}
 // N11: o valor da DRE Simples mês a mês leva ao mês e à linha em "De onde vem cada linha" (com o Ano ligado, selecionarPeriodo desliga)
 document.querySelectorAll('[data-dre-ir]').forEach(b=>b.onclick=()=>{const id=b.dataset.dreIr;if(typeof selecionarPeriodo==='function')selecionarPeriodo(b.dataset.periodo);requestAnimationFrame(()=>{const d=document.querySelector('.dre-composicao');if(!d)return;d.open=true;const tb=d.querySelector(`tbody[data-dre-linha="${CSS.escape(id)}"]`);tb?.scrollIntoView({block:'start'});tb?.querySelector?.('button')?.focus?.({preventScroll:true});});});
 document.querySelectorAll('[data-dre-origem]').forEach(b=>b.onclick=()=>{const det=document.querySelector('.dre-composicao');if(!det)return;det.open=true;det.scrollIntoView({behavior:'smooth',block:'start'});det.querySelector('summary')?.focus();});
}
function abrirCompetencia(label,foco='',sugestao=null){
 if(!state.permissoes?.admin)return;
 const session=STORE_KEY;const id=safeId(label),original=structuredClone(DRECompetencia.obter(state.cfg,id));
 // O preenchimento externo só é solicitado pela ação explícita do usuário. Uma revisão salva tem precedência.
 let draft=original||{label,company:'Impresilk + Universo',fonte:'',notas:'',valores:{}};
 let aviso='';
 if(sugestao&&original)aviso='Este mês já tem uma apuração. Mantivemos os valores salvos.';
 else if(sugestao){
  try{
   draft={...draft,fonte:String(sugestao.fonte??''),notas:String(sugestao.notas??''),valores:DREModelo.validar(sugestao.valores)};
   aviso='Rascunho pré-preenchido. Confira a origem e os valores antes de salvar. Complete os campos que ficaram em branco.';
  }catch(err){aviso='Não foi possível pré-preencher. '+err.message;}
 }
 const grupos=[...new Set(DREModelo.campos.map(c=>c.grupo))];
 const lerValor=raw=>{
  const s=String(raw??'').trim().replace(/−/g,'-');
  if(!s)return null;
  const valor=s.replace(/^(-?)\s*R\$\s*/,'$1');
  if(!/^-?(?:\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[,.]\d{1,2})?)$/.test(valor))
   throw new Error('Use um valor em reais com até duas casas decimais, como 1.234,56.');
  return parseNum(valor);
 };
 // Sem "name": os saldos auxiliares não entram no FormData nem na revisão.
 const auxiliares=[['cmvInicial','Estoque inicial'],['cmvCompras','Compras líquidas'],['cmvFinal','Estoque final']];
 const calculadora=`<details class="note"><summary>Calcular CMV pelos estoques de revenda</summary>
  <p>Estoque inicial + compras líquidas − estoque final. Use valores a custo das mercadorias para revenda, das mesmas empresas e do mesmo mês. Somente o CMV aplicado vai para a revisão.</p>
  <div class="form-grid">${auxiliares.map(([id,nome])=>`<label>${nome} (R$)<input id="${id}" type="text" inputmode="decimal" placeholder="Não informado" maxlength="24" autocomplete="off"></label>`).join('')}</div>
  <div class="actions"><output id="cmvResultado" aria-live="polite">Preencha os três valores.</output><button type="button" id="competenciaUsarCMV" disabled>Usar este CMV</button></div>
 </details>`;
 // DAS da competência: a guia é paga no mês seguinte. Só sugere, e só com o mês
 // de pagamento fechado e valor positivo; quem decide é quem preenche.
 const dasRef=dreDASCompetencia(label),fmtValor=v=>Number(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const podeUsarDAS=!!dasRef.reg&&dasRef.guia.temGuia&&!dasRef.parcial&&dasRef.guia.total>0;
 const refDAS=`<p class="${podeUsarDAS?'note':'hint'}">${esc(dreDASTexto(label,dasRef))} ${podeUsarDAS?'<button type="button" id="competenciaUsarDAS">Usar em “Tributos sobre vendas”</button> Some o ISS pago fora do DAS, se houver; ICMS e DIFAL das compras entram nos custos.':''} No Simples, IRPJ e CSLL ficam vazios: já estão no DAS.</p>`;
 const mostrar=()=>{
 dialog('Competência · '+label,`<form id="competenciaForm">
  ${aviso?`<p class="note">${esc(aviso)}</p>`:''}
  <p>Informe as receitas e despesas reconhecidas em ${esc(label)}, mesmo quando o pagamento ocorre em outro mês. Deixe em branco o que falta apurar. Use zero apenas para valores conferidos ou que não se aplicam.</p>${refDAS}<div class="form-grid"><label>Empresas incluídas<input name="company" value="${esc(draft.company)}" placeholder="Ex.: Impresilk + Universo" required maxlength="200"></label><label>Fonte da apuração<input name="fonte" value="${esc(draft.fonte)}" placeholder="Ex.: balancete revisado de setembro" required maxlength="300"></label></div>${grupos.map(g=>`<fieldset class="competencia-group"><legend>${esc(g)}</legend><div class="form-grid">${DREModelo.campos.filter(c=>c.grupo===g).map(c=>`<label>${esc(c.nome)} (R$)<input name="${c.id}" type="text" inputmode="decimal" value="${draft.valores[c.id]==null?'':fmtValor(draft.valores[c.id])}" placeholder="Não informado" maxlength="24"><small>${esc(c.ajuda)}</small></label>`).join('')}</div>${g==='Custos das vendas'?calculadora:''}</fieldset>`).join('')}<button type="button" id="competenciaZeros">Zerar rubricas pendentes sem valor</button><label>Notas e critérios<textarea name="notas" rows="3" maxlength="3000">${esc(draft.notas)}</textarea></label><p id="competenciaErro" class="neg" role="alert"></p><div class="actions"><button class="primary" type="submit">Revisar valores antes de salvar</button><button id="competenciaCancelar" type="button">Cancelar</button></div></form>`);
 $$('competenciaCancelar').onclick=()=>$$('detailDialog').close();
 if($$('competenciaUsarDAS'))$$('competenciaUsarDAS').onclick=()=>{const el=$$('competenciaForm').elements.namedItem('tributosVendas'),novo=fmtValor(dasRef.guia.total);if(String(el.value||'').trim()&&el.value!==novo&&!confirm(`Trocar ${el.value} por ${novo}? O valor digitado pode incluir o ISS fora do DAS.`))return;el.value=novo;el.focus();toast('Simples pago (DAS e DARF) colocado em Tributos sobre vendas. Confira antes de salvar.');};
 const campo=id=>$$('competenciaForm').elements.namedItem(id);
 const cmv=campo('cmv'),usar=$$('competenciaUsarCMV'),saida=$$('cmvResultado');
 const simular=()=>{
  usar.disabled=true;
  try{
   const valores=auxiliares.map(([id])=>lerValor($$(id).value));
   if(valores.some(v=>v==null)){saida.textContent='Preencha os três valores.';return null;}
   const v=DREModelo.cmvRevenda(...valores);
   saida.textContent='CMV calculado · '+money(v);
   usar.disabled=false;
   return fmtValor(v);
  }catch(err){saida.textContent=err.message;return null;}
 };
 for(const [id] of auxiliares)$$(id).oninput=simular;
 usar.onclick=()=>{
  const novo=simular();
  if(novo==null)return;
  if(cmv.value.trim()&&cmv.value!==novo&&!confirm(`Substituir o CMV digitado por R$ ${novo}?`))return;
  cmv.value=novo;cmv.focus();toast('CMV preenchido. Confira se o custo total das vendas já inclui essa parcela.');
 };
 if(foco==='cmv')cmv.focus();
 $$('competenciaZeros').onclick=()=>{
  const manterCustos=cmv.value.trim()!=='';
  for(const c of DREModelo.pendentes({})){
   if(manterCustos&&c.id==='custos')continue;
   const el=campo(c.id);if(!el.value.trim())el.value='0,00';
  }
  toast(manterCustos?'Informe o custo total, incluindo o CMV. As outras pendências foram zeradas.':'Pendências zeradas. O CMV e os tributos já incluídos no DAS foram preservados.');
 };
 $$('competenciaForm').onsubmit=e=>{
  e.preventDefault();
  let campoAtual=null;
  try{
   const fd=new FormData(e.target),valores={};
   for(const c of DREModelo.campos){
    campoAtual=c;
    valores[c.id]=lerValor(fd.get(c.id));
   }
   campoAtual=null;
   draft={...draft,label,company:String(fd.get('company')??'').trim(),fonte:String(fd.get('fonte')??'').trim(),notas:String(fd.get('notas')??''),valores:DREModelo.validar(valores)};
   if(!draft.company||!draft.fonte)throw new Error('Informe empresas e fonte da apuração.');
   if(Object.values(draft.valores).every(v=>v==null))throw new Error('Preencha ao menos uma rubrica.');
   revisar();
  }catch(err){
   $$('competenciaErro').textContent=(campoAtual?campoAtual.nome+' · ':'')+err.message;
   if(campoAtual){
    const el=campo(campoAtual.id);
    el.focus();
    el.setCustomValidity?.(err.message);
    el.reportValidity?.();
    el.setCustomValidity?.('');
   }
  }
 };
 };
 const revisar=()=>{
  const calc=DREModelo.calcular(draft.valores),pendentes=DREModelo.pendentes(draft.valores);
  const notaCMV=calc.cmv==null?'':calc.custos==null?' O CMV foi informado. Falta o custo total das vendas para apurar o lucro.':' O custo total das vendas já deve incluir o CMV.';
  const status=pendentes.length?'O mês será salvo como parcial. Os totais que dependem de valores em branco ficam sem apuração.':'Rubricas necessárias preenchidas. Confira a apuração com a contabilidade.';
  const faltam=pendentes.length?`<details><summary>Rubricas pendentes (${pendentes.length})</summary><ul>${pendentes.map(c=>`<li>${esc(c.nome)}</li>`).join('')}</ul></details>`:'';
  dialog('Conferir competência · '+label,`<p><b>${esc(draft.company)}</b><br>Fonte: ${esc(draft.fonte)}</p>
   ${draft.notas?`<p>${esc(draft.notas)}</p>`:''}<p class="note">${status}${notaCMV}</p>${faltam}
   <div class="table-scroll"><table><thead><tr><th scope="col">Rubrica</th><th scope="col" class="num">Na nuvem</th><th scope="col" class="num">Nova versão</th></tr></thead><tbody>${DREModelo.campos.map(c=>`<tr><th scope="row">${esc(c.nome)}</th><td class="num">${valorDRE(original?.valores?.[c.id])}</td><td class="num">${valorDRE(draft.valores[c.id])}</td></tr>`).join('')}</tbody></table></div>${linha('Receita líquida',calc.liquida??'Não apurado',false,'',tomDoValor('liquida',calc.liquida))}${linha('Lucro / prejuízo líquido',calc.liquido??'Não apurado',true,'',tomDoValor('liquido',calc.liquido))}<label class="check-label"><input id="competenciaConfirmar" type="checkbox">Conferi o mês, as empresas, a fonte e os valores desta apuração.</label><p id="competenciaSaveErro" class="neg" role="alert"></p><div class="actions"><button id="competenciaSalvar" class="primary" disabled>Salvar competência na nuvem</button><button id="competenciaVoltar">Voltar e ajustar</button><button id="competenciaCopia">Baixar cópia desta edição</button></div>`);
  const registro={...draft,revisao:crypto.randomUUID(),revisadoEm:new Date().toISOString()};
  const btn=$$('competenciaSalvar'),confirmar=$$('competenciaConfirmar'),voltar=$$('competenciaVoltar'),erro=$$('competenciaSaveErro');
  confirmar.onchange=()=>btn.disabled=!confirmar.checked;
  voltar.onclick=mostrar;
  $$('competenciaCopia').onclick=()=>download('competencia-'+id+'.json',JSON.stringify(registro,null,2));
  const mesmaSessao=()=>session===STORE_KEY&&state.permissoes?.admin&&state.D;
  const conferirSessao=()=>{
   if(!mesmaSessao())throw new Error('A sessão ou o acesso mudou. Abra a apuração novamente.');
  };
  const apiDaSessao=async(...args)=>{
   conferirSessao();
   const res=await api(...args);
   conferirSessao();
   return res;
  };
  btn.onclick=async()=>{
   if(btn.disabled||!confirmar.checked)return;
   btn.disabled=voltar.disabled=confirmar.disabled=true;
   erro.textContent='';
   try{
    await DRECompetencia.salvar({api:apiDaSessao,admin:state.permissoes.admin,id,original,registro});
    // Releitura por revisão. Se a comunicação cair, tentar de novo mantém o mesmo ID.
    const res=await apiDaSessao('getCfg');
    if(!res?.ok||DRECompetencia.obter(res.cfg,id)?.revisao!==registro.revisao)
     throw new Error('Não foi possível confirmar esta revisão na nuvem. Confira a versão do mês antes de tentar novamente.');
    state.cfg=res.cfg;state.cfgVersion=res.atualizadoEm;
    if(typeof cfgConfirmada==='function')cfgConfirmada();
   }catch(err){
    if($$('competenciaSalvar')===btn){
     erro.textContent=err.message;
     btn.disabled=voltar.disabled=confirmar.disabled=false;
    }else if(mesmaSessao())toast(err.message,'err');
    return;
   }
   window.CompetenciaERP?.aposSalvar();
   if($$('competenciaSalvar')===btn)$$('detailDialog').close();
   render();
   toast('Competência de '+label+' salva e confirmada na nuvem.');
  };
 };
 mostrar();
}

function exportarDRECSV(){
 const d=dadosDRE(),mensal=typeof gestaoUI!=='undefined'&&gestaoUI.dre==='mes',cmp=dreResolverComparacao();
 const cols=mensal?[cmp.atual,...(cmp.ativo?[cmp.anterior]:[])]:d.cols.map((x,i)=>({...x,valores:d.valores[i]}));
 const rows=[[(d.competencia?'DRE por competência':'Caixa gerencial'),...cols.map(x=>x.label),'Acumulado até '+state.periodo],['Situação',...cols.map(x=>d.competencia?statusCompetencia(x.comp):F.qualidade(x.reg).rotulo),'Depende de todos os meses e do mesmo escopo'],['Empresa / escopo',...cols.map(x=>(d.competencia?x.comp:x.reg)?.company||'Não informado'),''],...d.linhas.map(r=>[r.nome,...[...cols.map(x=>x.valores),d.soma].map(v=>v[r.id]==null?'Não apurado':v[r.id].toFixed(r.tipo==='ratio'?4:2).replace('.',',')+(r.tipo==='ratio'?'%':''))])];
 if(!d.competencia)rows.push(...dreSimplesCSV(cols.map((_,i)=>i),cols));
 if(mensal&&cmp.ativo)rows.push([],['Comparabilidade',cmp.pode?'Permitida'+(cmp.ressalva?' com ressalva':''):'Suspensa',cmp.motivo]);
 rows.push(...dreMetadadosLinhas(dreMetadadosExportacao(cols.map(x=>x.label))));
 download('dre-'+dreUI.base+'-'+(mensal?safeId(state.periodo):state.periodo.split('/')[1])+'.csv','\ufeff'+rows.map(r=>r.map(celulaCSV).join(';')).join('\n'),'text/csv');
}

/* ── DRE SIMPLES (Fase 3) ───────────────────────────────────────────────
   Da venda ao resultado, nas duas bases, sempre com o percentual sobre as
   VENDAS. Caixa: linhas montadas pelas contas do plano (DRESimples), com a
   composição conta a conta e a ponte até a variação do caixa. Competência:
   as rubricas informadas, com o DAS da guia (paga no mês seguinte) ao lado
   para conferir. Mês sem dados é "Não apurado"; mês em andamento é marcado. */
// Para onde a linha "melhora" na comparação. Dívida, empréstimo e investimento nunca
// são bons nem ruins. A variação do caixa sobe bem, como no Dashboard e nos Indicadores
// (decisão do dono na v133); o empréstimo recebido aparece na própria linha, sem cor.
const DIRECAO_SIMPLES={vendas:1,das:-1,impostosVendas:-1,devolucoes:-1,receitaLiquida:1,variaveis:-1,margemContribuicao:1,fixas:-1,pessoal:-1,ocupacao:-1,administrativas:-1,veiculos:-1,maquinas:-1,marketing:-1,taxas:-1,fixasOutras:-1,ebitda:1,receitasFinanceiras:1,despesasFinanceiras:-1,resultado:1,socios:0,investimentos:0,dividas:0,transferencias:0,semDetalhamento:0,emprestimos:0,aIdentificar:0,foraOutras:0,variacao:1};
function dreMesDesloca(label,n){const [m,a]=String(label||'').split('/'),i=PT_MON.findIndex(x=>x.toLowerCase()===String(m||'').toLowerCase());if(i<0||!/^\d{4}$/.test(a||''))return null;const t=Number(a)*12+i+n;return PT_MON[((t%12)+12)%12]+'/'+Math.floor(t/12);}
const drePct=(v,d=1)=>v==null||!Number.isFinite(v)?'—':(Math.round(v*10**d)/10**d+0).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}).replace('-','−')+'%';
const dreDia=iso=>/^\d{4}-\d{2}-\d{2}/.test(iso||'')?`${iso.slice(8,10)}/${iso.slice(5,7)}`:'';
const dreMesmoMes=(a,b)=>a&&b&&monthSortKey(a)===monthSortKey(b);
// Cor do dinheiro: subtotal pelo sinal; linha de entrada ou saída pelo sentido.
function dreTomSimples(l,v){if(v==null||!v)return '';if(['subtotal','resultado'].includes(l.tipo))return v>0?'tom-entra':'tom-sai';return v*l.sentido>0?'tom-entra':'tom-sai';}
function drePainel(titulo,descricao,html,largo=false){return `<section class="chart-card dre-grafico${largo?' dre-grafico-largo':''}"><div class="chart-heading"><div><h3>${esc(titulo)}</h3><p>${esc(descricao)}</p></div></div>${html}</section>`;}
// Card que leva à composição conta a conta ("clique nos valores para ver a origem").
function dreCartao(rotulo,valor,nota,tom=''){return `<button type="button" class="metric metric-param" data-dre-origem><span class="label">${esc(rotulo)}</span><strong class="${tom}">${esc(valor)}</strong><small>${esc(nota)}</small></button>`;}
// Mês do caixa: apuração (guardada por registro, para não refazer a cada render),
// qualidade e marcação de mês em andamento. Casa o mês sem depender de maiúsculas.
const dreCacheApuracao=new WeakMap();
function dreMesCaixa(label){
 const reg=label?state.records.find(r=>dreMesmoMes(r.label,label))||null:null;
 let a=null;if(reg){if(!dreCacheApuracao.has(reg))dreCacheApuracao.set(reg,DRESimples.apurar(reg));a=dreCacheApuracao.get(reg);}
 const q=reg?F.qualidade(reg):null;return {label,reg,a,parcial:!!q?.parcial,ate:q?.coletadoAte||null};
}
// " · Mubisys 2.3.2" ao lado do código do painel (o painel guarda a numeração antiga do plano)
const dreMubisys=(code,reg)=>{const r=typeof CodigosMubisys!=='undefined'?CodigosMubisys.rotulo(code,reg):'';return r?' · '+esc(r):'';};
const dreAteTexto=m=>m?.parcial?` · coletado até ${dreDia(m.ate)||'agora'} (mês em andamento)`:'';
const dreMesesDoAno=label=>PT_MON.map(x=>x+'/'+String(label||'').split('/')[1]);
function dreCascataCaixa(m,r={}){
 const l=m.a.linhas,neg=v=>v?-v:0;
 return gCascata([
  {rotulo:'Receita bruta de vendas',curto:'Vendas',valor:l.vendas,total:true},{rotulo:r.simples||'(−) Simples do mês (DAS e DARF)',curto:'Simples',valor:neg(l.das)},{rotulo:'(−) ISS fora do DAS',curto:'ISS',valor:neg(l.impostosVendas)},{rotulo:'(−) Devoluções',curto:'Devol.',valor:neg(l.devolucoes)},
  {rotulo:'(=) Receita líquida',curto:'Líquida',valor:l.receitaLiquida,total:true},{rotulo:'(−) Custos variáveis',curto:'Variáveis',valor:neg(l.variaveis)},{rotulo:'(=) Margem de contribuição',curto:'Margem',valor:l.margemContribuicao,total:true},
  {rotulo:'(−) Despesas fixas',curto:'Fixas',valor:neg(l.fixas)},{rotulo:'(=) EBITDA de caixa',curto:'EBITDA',valor:l.ebitda,total:true},{rotulo:'(+/−) Financeiro',curto:'Financ.',valor:l.receitasFinanceiras-l.despesasFinanceiras},{rotulo:r.resultado||'(=) Resultado do mês',curto:'Resultado',valor:l.resultado,total:true}
 ],{base:l.vendas>0?l.vendas:0,inicio:'entrada'});
}
// Tabela de comparação. Linha de detalhe ou da ponte zerada nos dois meses só ocupa espaço.
function dreComparacao(linhas,valA,valB,pctA,pctB,{rotuloA,rotuloB,pode=true,motivo='',ressalva=false,parcialB=false,base='as vendas'}){
 const corpo=linhas.filter(l=>!(['detalhe','detail','ponte'].includes(l.tipo)&&!valA(l.id)&&!valB(l.id))).map(l=>{
  const a=valA(l.id),b=valB(l.id),delta=pode&&a!=null&&b!=null?Math.round((a-b)*100)/100:null,dir=DIRECAO_SIMPLES[l.id]??(l.sentido||0);
  const tom=delta==null||!delta||!dir?'':((delta>0)===(dir>0)?'delta-bom':'delta-ruim'),pa=pctA(l.id),pb=pctB(l.id),pp=pode&&pa!=null&&pb!=null?Math.round((pa-pb)*10)/10:null;
  return `<tr class="dre-l-${esc(l.tipo)}"><th scope="row">${esc(l.nome)}</th><td class="num ${dreTomSimples(l,a)}">${valorDRE(a)}</td><td class="num">${pa==null?'—':esc(drePct(pa))}</td><td class="num ${dreTomSimples(l,b)}">${valorDRE(b)}</td><td class="num">${pb==null?'—':esc(drePct(pb))}</td><td class="num"><span class="${tom}">${delta==null?'—':`${delta>0?'▲':delta<0?'▼':'■'} ${esc(money(Math.abs(delta)))}${delta>0?' a mais':delta<0?' a menos':''}`}</span></td><td class="num">${pp==null?'—':pp===0?'0,0 p.p.':esc((pp>0?'+':'')+(Math.round(pp*10)/10+0).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1}).replace('-','−')+' p.p.')}</td></tr>`;
 }).join('');
 return `<div class="table-scroll"><table class="tabela-controle dre-comparacao"><caption>${esc(rotuloA)} contra ${esc(rotuloB)}${parcialB?' *':''} · % sobre ${esc(base)}${pode?'':` · sem comparação: ${esc(motivo||'bases diferentes')}`}${ressalva?' · cobertura a conferir nos dois meses':''}</caption><thead><tr><th scope="col">Linha</th><th scope="col" class="num">${esc(rotuloA)}</th><th scope="col" class="num">%</th><th scope="col" class="num">${esc(rotuloB)}${parcialB?' *':''}</th><th scope="col" class="num">%</th><th scope="col" class="num">Δ R$</th><th scope="col" class="num">Δ p.p.</th></tr></thead><tbody>${corpo}</tbody></table></div>`;
}
function dreComposicao(m){
 const a=m.a,vendas=a.linhas.vendas,secoes=DRESimples.LINHAS.filter(l=>a.composicao[l.id]?.length);
 const linha=(l,x)=>`<tr><th scope="row"><button data-account="${esc(x.code)}">${esc(x.name)}</button> <small class="param-conta">${esc(x.code)}${dreMubisys(x.code,m.reg)}${x.residuo?' · além das subcontas':''}</small>${x.conferir?` <span class="origem-dado origem-padrao">${esc(x.conferir)}</span>`:''}${x.nota?` <small class="dre-nota">${esc(x.nota)}</small>`:''}</th><td class="num ${dreTomSimples(l,x.valor)}">${valorDRE(x.valor)}</td><td class="num">${vendas>0?esc(drePct(x.valor/vendas*100)):'—'}</td></tr>`;
 const fecha=Math.abs(a.diferenca)<.01?`<p class="hint">A DRE inteira fecha com o caixa do ERP: entradas menos saídas de ${esc(m.label)} = ${esc(money(a.caixa))}.</p>`:`<p class="param-avisos">Diferença de ${esc(money(a.diferenca))} entre a soma das linhas e o caixa do ERP (${esc(money(a.caixa))}): confira no Plano de contas.</p>`;
 return `<details class="card dre-composicao" id="secao-dre-composicao" ${typeof cardAttrs==='function'?cardAttrs('De onde vem cada linha',false):''}><summary><h2 class="card-titulo">De onde vem cada linha · contas do plano em ${esc(m.label)}${a.conferir.length?` · ${a.conferir.length} a conferir`:''}</h2></summary><div class="card-body"><p class="hint">Cada conta entra na linha da regra mais específica do plano. Clique na conta para ver a origem. Percentual sobre as vendas.</p>${fecha}<div class="table-scroll"><table class="tabela-controle dre-composicao-tabela"><caption>Contas do plano por linha da DRE · ${esc(m.label)} · % sobre as vendas</caption><thead><tr><th scope="col">Conta</th><th scope="col" class="num">Valor</th><th scope="col" class="num">% das vendas</th></tr></thead>${secoes.map(l=>`<tbody data-dre-linha="${esc(l.id)}"><tr class="dre-composicao-grupo"><th scope="rowgroup" colspan="3">${esc(l.nome)} · <span class="${dreTomSimples(l,a.linhas[l.id])}">${esc(money(a.linhas[l.id]))}</span></th></tr>${a.composicao[l.id].map(x=>linha(l,x)).join('')}</tbody>`).join('')}</table></div></div></details>`;
}
function dreMesesSimples(label,ms){
 const ate=ms.findIndex(m=>dreMesmoMes(m.label,label)),linhas=DRESimples.LINHAS;
 // sem o "R$" em cada célula (a legenda já diz R$): a coluna do Acumulado cabe a 1440 sem cobrir o mês (D14)
 const semRS=v=>v==null?valorDRE(v):valorDRE(v).replace(/R\$\s*/,''),acum=id=>{if(ate<0)return null;const vs=ms.slice(0,ate+1).map(m=>m.a?.linhas[id]);return !vs.length||vs.some(v=>v==null)?null:vs.reduce((t,v)=>t+Math.round(v*100),0)/100;};
 return `<details class="card" id="secao-dre-mensal" ${typeof cardAttrs==='function'?cardAttrs('DRE Simples mês a mês',false):''}><summary><h2 class="card-titulo">DRE Simples mês a mês · ${esc(String(label).split('/')[1])}</h2></summary><div class="card-body"><div class="table-scroll" role="region" tabindex="0" aria-label="DRE Simples mês a mês"><table class="tabela-controle dre-simples-meses"><caption>Base de caixa · R$ · — = mês sem dados · * = mês em andamento</caption><thead><tr><th scope="col">Linha</th>${ms.map(m=>`<th scope="col" class="num ${dreMesmoMes(m.label,label)?'selected-month':''}">${esc(m.label)}${m.parcial?' *':''}</th>`).join('')}<th scope="col" class="num">Acumulado até ${esc(String(label).split('/')[0])}</th></tr></thead><tbody>${linhas.map(l=>`<tr class="dre-l-${esc(l.tipo)}"><th scope="row">${esc(l.nome)}</th>${ms.map(m=>`<td class="num ${dreMesmoMes(m.label,label)?'selected-month':''} ${dreTomSimples(l,m.a?.linhas[l.id])}">${m.a&&m.a.composicao?.[l.id]?.length?`<button type="button" class="cfo-value" data-dre-ir="${esc(l.id)}" data-periodo="${esc(m.label)}" aria-label="${esc(l.nome+' em '+m.label+': '+money(m.a.linhas[l.id]).replace(/R\$\s*/,'')+'. Ver as contas')}">${semRS(m.a.linhas[l.id])}</button>`:semRS(m.a?m.a.linhas[l.id]:null)}</td>`).join('')}<td class="num ${dreTomSimples(l,acum(l.id))}">${semRS(acum(l.id))}</td></tr>`).join('')}</tbody></table></div><p class="hint">O acumulado fica sem valor quando falta algum mês. Mês em andamento entra como está, marcado com *.</p></div></details>`;
}
// Ano inteiro (chip "Ano", Fase 9.1): as linhas somadas de janeiro ao mês escolhido (o
// último com dados), em centavos; mês sem dados no caminho deixa o ano sem soma, dito.
function dreAnoCaixa(meses,ate){
 const ms=meses.slice(0,ate+1),faltam=ms.filter(x=>!x.a).map(x=>x.label),parciais=ms.filter(x=>x.a&&x.parcial).map(x=>x.label);
 if(faltam.length||!ms.length)return {faltam,parciais,linhas:null};
 const linhas={};for(const k of Object.keys(ms[0].a.linhas)){const vs=ms.map(x=>x.a.linhas[k]);if(vs.every(v=>typeof v==='number'&&Number.isFinite(v)))linhas[k]=vs.reduce((t,v)=>t+Math.round(v*100),0)/100+0;}
 // Percentual sem arredondar (como o DRESimples): arredonda uma vez só, ao mostrar.
 const pct=v=>linhas.vendas>0&&v!=null?v/linhas.vendas*100:null;
 return {faltam,parciais,linhas,margens:{margemContribuicao:pct(linhas.margemContribuicao),ebitda:pct(linhas.ebitda),resultado:pct(linhas.resultado)}};
}
/* Ano contra o ano escolhido em "Comparar com" (comparacaoDoAno, do app.js): as linhas
   somadas em centavos só nos meses completos nos dois anos, % sobre as vendas de cada lado. */
function dreComparacaoAno(ano){
 if(typeof comparacaoDoAno!=='function'||typeof anoComparado!=='function')return '';
 const anoComp=anoComparado(),c=anoComp==null?{motivo:typeof TEXTO_SEM_ANO_COMPARADO==='string'?TEXTO_SEM_ANO_COMPARADO:'Sem comparação: escolha um ano em “Comparar com”, no topo.'}:comparacaoDoAno(Number(ano),anoComp);
 const soma=y=>dreAnoCaixa((c.indices||[]).map(i=>dreMesCaixa(PT_MON[i]+'/'+y)),(c.indices||[]).length-1).linhas;
 const A=!c.motivo&&c.indices?.length?soma(ano):null,B=A?soma(anoComp):null;
 if(!A||!B)return card(`Comparação · ${ano}`,`<p class="hint">${esc(c.motivo||(typeof textoSemMesesComparaveis==='function'?textoSemMesesComparaveis(ano,anoComp):''))}</p>`,false);
 const pct=l=>id=>l.vendas>0&&l[id]!=null?l[id]/l.vendas*100:null;
 return card(`Comparação · ${ano} contra ${anoComp} nos mesmos meses (${c.meses})`,dreComparacao(DRESimples.LINHAS,id=>A[id]??null,id=>B[id]??null,pct(A),pct(B),{rotuloA:`${ano} · ${c.meses}`,rotuloB:`${anoComp} · ${c.meses}`,pode:true,ressalva:!!c.ressalva,base:'as vendas'})+'<p class="hint">Só os meses completos nos dois anos, da mesma base e com plano de contas. Mude o ano em “Comparar com”, no topo.</p>',true);
}
function dreSimplesAno(label,meses,sel,painelTendencia){
 const ano=String(label).split('/')[1],ate=String(label).split('/')[0],y=dreAnoCaixa(meses,sel),lista=xs=>xs.length>1?xs.slice(0,-1).join(', ')+' e '+xs[xs.length-1]:xs[0]||'';
 const tabela=dreMesesSimples(label,meses),porMes=`<p class="hint dre-ano-nota">${esc(`${ano} somado de janeiro a ${ate}${y.parciais.length?`, com ${lista(y.parciais)} em andamento`:''}. As contas de cada linha são por mês: escolha um mês na barra para vê-las.`)}</p>`,comparacao=dreComparacaoAno(ano);
 if(!y.linhas){
  const faixas=xs=>{const g=[];for(const l of xs){const k=monthSortKey(l),u=g[g.length-1];if(u&&k===u.k+1){u.fim=l;u.k=k;}else g.push({ini:l,fim:l,k});}return lista(g.map(x=>x.ini===x.fim?x.ini:`${x.ini} a ${x.fim}`));};
  const motivo=`${faixas(y.faltam)} sem dados coletados: sem todos os meses, o ano de ${ano} não é somado. Use “Atualizar Mubisys” ou importe a planilha dos meses.`;
  return {cards:`<div class="cards cards-controle">${dreCartao(`Vendas · ${ano}`,'Não apurado',motivo)}${['Margem de contribuição','Resultado operacional (EBITDA de caixa)',`Resultado de ${ano}`].map(t=>dreCartao(t,'Não apurado','Depende de todos os meses do ano até '+ate+'.')).join('')}</div>`,resto:`<div class="graficos-controle">${painelTendencia}</div>`+comparacao+porMes+tabela};
 }
 const l=y.linhas,g=y.margens,marca=y.parciais.length?` · inclui ${lista(y.parciais)} (parcial)`:'',per=`de janeiro a ${ate} de ${ano}${marca}`,tom=v=>v>0?'tom-entra':v<0?'tom-sai':'';
 const cards=`<div class="cards cards-controle">${dreCartao(`Vendas · ${ano}`,money(l.vendas),`Receita bruta de vendas, ${per}`,l.vendas>0?'tom-entra':'')}${dreCartao('Margem de contribuição',money(l.margemContribuicao),`${drePct(g.margemContribuicao)} das vendas, depois do Simples, ISS, devoluções e custos variáveis, ${per}`,tom(l.margemContribuicao))}${dreCartao('Resultado operacional (EBITDA de caixa)',money(l.ebitda),`${drePct(g.ebitda)} das vendas, depois das despesas fixas, ${per}`,tom(l.ebitda))}${dreCartao(`Resultado de ${ano}`,money(l.resultado),`${drePct(g.resultado)} das vendas, antes de retiradas, investimentos e dívidas, ${per}`,tom(l.resultado))}</div>`;
 const graficos=`<div class="graficos-controle">${drePainel(`Da venda ao resultado · ${ano}`,`O ano somado, ${per}; cada degrau com o percentual sobre as vendas.`,dreCascataCaixa({a:{linhas:l}},{simples:'(−) Simples (DAS e DARF)',resultado:`(=) Resultado de ${ano}`}),true)}${painelTendencia}</div>`;
 return {cards,resto:graficos+comparacao+porMes+tabela};
}
function dreSimplesCaixa(){
 const label=state.periodo,m=dreMesCaixa(label),meses=dreMesesDoAno(label).map(x=>dreMesmoMes(x,label)?m:dreMesCaixa(x)),sel=meses.findIndex(x=>x===m);
 const tendencia=gLinhaArea(meses.map(x=>({rotulo:x.label.slice(0,3)+(x.a&&x.parcial?'*':''),valor:x.a&&!x.parcial?x.a.margens.margemContribuicao:null})),{selecionado:sel,titulo:'Margem de contribuição sobre as vendas',formato:v=>drePct(v),rotulo:'Margem de contribuição',cor:'resultado'});
 const painelTendencia=drePainel('A margem de contribuição está melhorando?','Percentual sobre as vendas, mês a mês. Mês sem dados ou em andamento fica hachurado.',tendencia,true);
 // Ano: de janeiro ao último mês com dados até hoje, calculado aqui (não o mês guardado).
 if(state.view==='dre'&&(typeof telaNoAno==='function'?telaNoAno():typeof anoAtivo==='function'&&anoAtivo())){const fim=typeof fimDoAno==='function'?fimDoAno(String(label).split('/')[1]):label,i=meses.findIndex(x=>dreMesmoMes(x.label,fim));if(i>=0)return dreSimplesAno(fim,meses,i,painelTendencia);}
 if(!m.a){
  // Sem o mês: os cards dizem o que falta e como resolver; o ano continua visível.
  const como='Use “Atualizar Mubisys” (mês atual e anterior) ou importe a planilha do mês.';
  return {cards:`<div class="cards cards-controle">${dreCartao(`Vendas · ${label}`,'Não apurado',`${label} sem dados coletados. ${como}`)}${['Margem de contribuição','Resultado operacional (EBITDA de caixa)','Resultado do mês'].map(t=>dreCartao(t,'Não apurado','Depende das vendas do mês.')).join('')}</div>`,
   resto:`<div class="graficos-controle">${drePainel(`Da venda ao resultado · ${label}`,'Sem dados do mês.',GX.aviso('cascata',`Não apurado: ${label} sem dados coletados.`),true)}${painelTendencia}</div>${dreMesesSimples(label,meses)}`};
 }
 // O sentido é fato, também no mês em andamento (v133); só setas e comparação ficam sem veredito.
 const l=m.a.linhas,g=m.a.margens,ate=dreAteTexto(m),tom=v=>v>0?'tom-entra':v<0?'tom-sai':'';
 const cards=`<div class="cards cards-controle">${dreCartao(`Vendas · ${label}`,money(l.vendas),`Receita bruta de vendas${ate}`,l.vendas>0?'tom-entra':'')}${dreCartao('Margem de contribuição',money(l.margemContribuicao),`${drePct(g.margemContribuicao)} das vendas, depois do Simples, ISS, devoluções e custos variáveis${ate}`,tom(l.margemContribuicao))}${dreCartao('Resultado operacional (EBITDA de caixa)',money(l.ebitda),`${drePct(g.ebitda)} das vendas, depois das despesas fixas${ate}`,tom(l.ebitda))}${dreCartao('Resultado do mês',money(l.resultado),`${drePct(g.resultado)} das vendas, antes de retiradas, investimentos e dívidas${ate}`,tom(l.resultado))}</div>`;
 const graficos=`<div class="graficos-controle">${drePainel(`Da venda ao resultado · ${label}`,`Cada degrau com o percentual sobre as vendas${ate}. Toque num degrau para ver o valor.`,dreCascataCaixa(m),true)}${painelTendencia}</div>`;
 const c=dreResolverComparacao({base:'caixa',periodo:label}),outro=c.anterior?.label,mb=c.anterior;
 let comparacao='';
 if(c.ativo&&!mb.a)comparacao=card(`Comparação · ${label} contra ${outro}`,`<p class="hint">${esc(outro)} sem dados coletados: escolha outro mês em “Comparação”, no topo.</p>`,false);
 else if(c.ativo){
  comparacao=card(`Comparação · ${label} contra ${outro}${c.pode?'':' · sem comparação'}`,dreComparacao(DRESimples.LINHAS,id=>m.a.linhas[id],id=>mb.a.linhas[id],id=>m.a.pct(id),id=>mb.a.pct(id),{rotuloA:label,rotuloB:outro,pode:!!c.pode,motivo:c.motivo,ressalva:!!c.ressalva,parcialB:mb.parcial})+`<p class="hint">Mude o mês em “Comparação”, no topo. Na coluna Δ, sócios, investimentos, dívidas e empréstimos aparecem sem cor: pegar ou pagar empréstimo muda o caixa, mas não é bom nem ruim por si.</p>`,!!c.pode);}
 return {cards,resto:graficos+comparacao+dreComposicao(m)+dreMesesSimples(label,meses)};
}
// DAS de uma competência pelas guias do mês seguinte (total pago no DAS, sem o
// parcelamento). Usado na tela e no formulário da competência.
function dreDASCompetencia(label){
 const seg=dreMesDesloca(label,1),reg=seg?state.records.find(r=>dreMesmoMes(r.label,seg))||null:null,guia=DRESimples.dasDaGuia(reg),q=reg?F.qualidade(reg):null;
 return {seg,reg,guia,parcial:!!q?.parcial,ate:q?.coletadoAte||null};
}
function dreDASTexto(label,d){
 const {seg,reg,guia,parcial,ate}=d;
 if(!reg)return `${seg} ainda sem dados: a guia da competência ${label} vence no mês seguinte.`;
 if(!guia.temGuia)return parcial?`${seg} em andamento: Simples da competência ${label} ainda não pago até ${dreDia(ate)}.`:`Nenhuma guia do Simples (DAS ou DARF) lançada em ${seg}.`;
 const emp=n=>n==null?'sem guia':money(n);
 return `Simples da competência ${label} (DAS e DARF) pago em ${seg}: ${money(guia.total)} (Impresilk ${emp(guia.impresilk)} · Universo ${emp(guia.universo)}${guia.resto?` · ${money(guia.resto)} no DAS e no DARF fora das subcontas, a conferir`:''})${parcial?`, até ${dreDia(ate)} (mês em andamento)`:''}.`;
}
function dreSimplesCompetencia(d){
 const i=d.ate-1,col=d.cols[i],v=d.valores[i]||{};if(!col?.comp)return '';
 const label=col.label,das=dreDASCompetencia(label);
 const desp=['despesasVendas','administrativas','outrasDespesas'].reduce((t,k)=>t==null||v[k]==null?null:t+v[k],0),outras=['outrasReceitas','equivalencia'].reduce((t,k)=>t==null||v[k]==null?null:t+v[k],0);
 const ir=(v.tributosLucro||0)+(v.tributosDiferidos||0),neg=x=>x==null?null:x?-x:0;
 const passos=[{rotulo:'Receita bruta',curto:'Bruta',valor:v.bruta,total:true},{rotulo:'(−) Tributos sobre vendas (Simples e ISS fora dele)',curto:'Tributos',valor:neg(v.tributosVendas)},{rotulo:'(−) Devoluções e descontos',curto:'Devol.',valor:v.devolucoes==null||v.descontos==null?null:neg(v.devolucoes+v.descontos)},{rotulo:'(=) Receita líquida',curto:'Líquida',valor:v.liquida,total:true},{rotulo:'(−) Custos',curto:'Custos',valor:neg(v.custos)},{rotulo:'(=) Lucro bruto',curto:'Bruto',valor:v.bruto,total:true},{rotulo:'(−) Despesas operacionais',curto:'Despesas',valor:desp==null||outras==null?null:(outras-desp)+0},{rotulo:'(=) Resultado operacional',curto:'Operac.',valor:v.operacional,total:true},{rotulo:'(+/−) Financeiro',curto:'Financ.',valor:v.financeiro},...(ir?[{rotulo:'(−) IRPJ e CSLL fora do Simples',curto:'IR/CSLL',valor:-ir}]:[]),...(v.descontinuadas?[{rotulo:'(+/−) Descontinuadas',curto:'Descont.',valor:v.descontinuadas}]:[]),{rotulo:'(=) Lucro líquido',curto:'Líquido',valor:v.liquido,total:true}];
 const pctBruta=(x,base)=>base>0&&x!=null?x/base*100:null;
 let nota=dreDASTexto(label,das);
 if(das.reg)nota+=` Informado em “Tributos sobre vendas”: ${v.tributosVendas==null?'não informado':money(v.tributosVendas)}${v.tributosVendas!=null&&das.guia.temGuia&&!das.parcial&&v.tributosVendas+.005<das.guia.total?', menor que o Simples pago (DAS e DARF): confira':''}.`;
 // Mês de comparação: só o escolhido no topo, inclusive de outro ano.
 const cmp=dreResolverComparacao({base:'competencia',periodo:label}),outroLabel=cmp.anterior?.label,outroComp=cmp.anterior?.comp,vb=cmp.anterior?.valores;
 const pode=cmp.pode;
 const linhasCmp=DREModelo.linhas.filter(r=>r.tipo!=='detail'&&r.tipo!=='ratio'&&r.tipo!=='info').map(r=>({id:r.id,nome:r.nome,tipo:r.tipo==='result'?'resultado':r.tipo,sentido:DIRECAO_DA_LINHA[r.id]||0}));
 const comparacao=!outroLabel?'':!outroComp?card(`Comparação · ${label} contra ${outroLabel}`,`<p class="hint">${esc(outroLabel)} sem apuração por competência: escolha outro mês em “Comparação”, no topo.</p>`,false):card(`Comparação · ${label} contra ${outroLabel}${pode?'':' · sem comparação'}`,dreComparacao(linhasCmp,id=>v[id]??null,id=>vb[id]??null,id=>pctBruta(v[id],v.bruta),id=>pctBruta(vb[id],vb.bruta),{rotuloA:label,rotuloB:outroLabel,pode,motivo:cmp.motivo,base:'a receita bruta'}),pode);
 // Mesma base do KPI "Margem líquida" (lucro líquido ÷ receita líquida), I7
 const tendencia=gLinhaArea(d.cols.map((x,k)=>({rotulo:x.label.slice(0,3),valor:x.comp?d.valores[k].margemLiquida??null:null})),{selecionado:i,titulo:'Margem líquida',formato:x=>drePct(x),rotulo:'Margem líquida',cor:'resultado'});
 return `<p class="note dre-das-ref">${esc(nota)}</p><div class="graficos-controle">${drePainel(`Da receita ao lucro · ${label}`,'Competência informada; cada degrau com o percentual sobre a receita bruta. No Simples, IRPJ e CSLL estão dentro do DAS.',gCascata(passos,{base:v.bruta>0?v.bruta:0,inicio:'entrada'}),true)}${drePainel('O lucro sobre a receita está melhorando?','Lucro líquido ÷ receita líquida, nos meses com apuração.',tendencia,true)}</div>${comparacao}<p class="hint">A composição conta a conta fica na base de caixa; na competência, as rubricas vêm da apuração informada.</p>`;
}
// Planilha: na base de caixa, a DRE Simples vai junto do movimento do caixa.
function dreSimplesCSV(indices,cols){
 const ms=indices.map(i=>dreMesCaixa(cols[i].label));
 return [[],['DRE Simples (base de caixa)',...ms.map(m=>m.label+(m.parcial?' (em andamento)':'')),'% das vendas em '+state.periodo],...DRESimples.LINHAS.map(l=>{const sel=dreMesCaixa(state.periodo);return [l.nome,...ms.map(m=>m.a?m.a.linhas[l.id].toFixed(2).replace('.',','):'Não apurado'),sel.a&&sel.a.pct(l.id)!=null?sel.a.pct(l.id).toFixed(2).replace('.',',')+'%':'Não apurado'];})];
}
