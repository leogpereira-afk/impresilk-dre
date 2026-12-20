/* Leitura gerencial compartilhada. Sem rede, gravações ou novas regras contábeis. */
var DREAnalise = (() => {
  const MESES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const numero = v => v !== null && v !== '' && typeof v === 'number' && Number.isFinite(v) ? v : null;
  const soma = a => a.length && a.every(v => numero(v) !== null) ? a.reduce((t,v) => t + Math.round(v*100),0)/100 : null;
  // Pontos percentuais sobre o total do mesmo recorte. Nunca somar percentuais mensais.
  function participacao(valor,total){
    if(numero(valor)===null||numero(total)===null||total<=0)return null;
    return numero(valor/total*100);
  }
  const normal = v => String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const deslocar = (label,n) => { const [m,a]=String(label).split('/'),i=MESES.indexOf(m); if(i<0||!/^\d{4}$/.test(a))return ''; const d=new Date(Date.UTC(+a,i+n,1));return MESES[d.getUTCMonth()]+'/'+d.getUTCFullYear(); };
  const escopo = r => JSON.stringify([normal(r?.company).trim(),normal(r?.basis).trim(),r?.qualidade?.escopo||'',r?.qualidade?.regra||'']);
  const FIXAS = ['pessoal','ocupacao','administrativas','veiculos','marketing','taxas','fixasOutras'];
  const REGRAS = {
    deducoes:[['das',1],['impostosVendas',1],['devolucoes',1]],
    receitaLiquida:[['vendas',1],['das',-1],['impostosVendas',-1],['devolucoes',-1]],
    margemContribuicao:[['vendas',1],['das',-1],['impostosVendas',-1],['devolucoes',-1],['variaveis',-1]],
    fixas:FIXAS.map(k=>[k,1]),
    ebitda:[['margemContribuicao',1],['fixas',-1]],
    resultado:[['ebitda',1],['receitasFinanceiras',1],['despesasFinanceiras',-1]],
    variacao:[['resultado',1],['socios',-1],['investimentos',-1],['dividas',-1],['transferencias',-1],['semDetalhamento',-1],['emprestimos',1],['aIdentificar',1],['foraOutras',1]]
  };
  function partes(key,sign=1){return REGRAS[key]?REGRAS[key].flatMap(([k,s])=>partes(k,sign*s)):[[key,sign]];}
  // Apenas valores monetários da apuração. Percentuais não são aditivos.
  const rubricasCompetencia=[
    'deducoes','custos','cmv','bruto','despesasVendas','administrativas','outrasDespesas',
    'outrasReceitas','equivalencia','operacional','receitasFinanceiras','despesasFinanceiras',
    'financeiro','antesTributos','tributosLucro','tributosDiferidos','continuadas',
    'descontinuadas','liquido','da','ebitda'
  ];
  function fotografia(records,cfg,label,base='caixa',labels=[label],resolverPrevia=null) {
    const itens=labels.map(l=>{
      const reg=records.find(r=>r.label===l)||null,comp=cfg?.demonstrativosCompetencia?.meses?.[l.replace('/','_')]||null;
      if(base==='competencia'){
        if(resolverPrevia){
          const a=resolverPrevia(l);
          return {label:l,reg,comp:a,regime:null,apuracao:null,valores:a.gerencial,fonte:a.presente?a:null};
        }
        // A competência não herda o caixa. Sem registro, nem o tratamento do
        // DAS deve criar zeros. O regime do mês prevalece sobre o da área.
        const informada=!!comp&&DREModelo.campos.some(({id})=>numero(comp.valores?.[id])!==null);
        const nome=normal(comp?.regime||cfg?.demonstrativosCompetencia?.regime||'simples').trim();
        const regime=informada?(nome==='simples nacional'?'simples':nome):null;
        const c=informada?DREModelo.calcular(comp.valores,{regime}):{};
        const valores=Object.fromEntries(rubricasCompetencia.map(k=>[k,numero(c[k])]));
        return {label:l,reg,comp,regime,apuracao:null,valores:{...valores,vendas:numero(c.bruta),
          receitaLiquida:numero(c.liquida),resultado:valores.liquido,variaveis:null,
          margemContribuicao:null,fixas:null,variacao:null},fonte:informada?comp:null};
      }
      const valido=!!reg && ['1','2'].every(code=>numero(reg.cells?.find(c=>c.code===code)?.value)!==null);
      const a=valido?DRESimples.apurar(reg):null;
      return {label:l,reg,comp,apuracao:a,valores:{...a?.linhas,deducoes:a?soma([a.linhas.das,a.linhas.impostosVendas,a.linhas.devolucoes]):null},fonte:reg};
    });
    const presentes=itens.filter(i=>i.fonte),escopos=new Set(presentes.map(i=>base==='caixa'?escopo(i.reg):normal(i.comp.company).trim()));
    const mesmoEscopo=escopos.size<=1,keys=new Set(itens.flatMap(i=>Object.keys(i.valores)));
    // Ausência de mês/rubrica não é zero. No mês parcial os valores existentes permanecem visíveis.
    const valores=Object.fromEntries([...keys].map(k=>[k,mesmoEscopo?soma(itens.map(i=>i.valores[k]??null)):null]));
    const registros=itens.map(i=>i.reg).filter(Boolean),ultimo=itens.at(-1);
    // Fechar ou reabrir grava uma decisão na gestão, sem reescrever a carga.
    // A decisão formal não substitui os controles de cobertura do ERP.
    const estadoEfetivo=i=>base==='caixa'
      ? cfg?.gestao?.['fechamento:'+i.label.replace('/','_')]?.estado??i.reg?.qualidade?.estado
      : i.comp?.estado;
    const qualidadeFonte=ultimo?.reg?DREFinancas.qualidade(ultimo.reg):null;
    const cortes=(base==='caixa'?registros.map(r=>r.qualidade?.ate||r.previaERP?.periodo?.ate):presentes.map(i=>i.comp?.corte)).filter(Boolean).sort();
    const datas=presentes.map(i=>base==='caixa'?(i.reg.qualidade?.coletadoEm||i.reg.previaERP?.geradoEm||i.reg.atualizadoEm):i.comp.revisadoEm).filter(Boolean).sort();
    const cells=base==='caixa'&&mesmoEscopo?[...new Set(registros.flatMap(r=>(r.cells||[]).map(c=>c.code)))].map(code=>{
      const rows=itens.map(i=>i.reg?.cells?.find(c=>c.code===code));
      const last=rows.filter(Boolean).at(-1);
      return {...last,code,value:soma(rows.map(c=>numero(c?.value))),parent:code.includes('.')?code.slice(0,code.lastIndexOf('.')):null};
    }):[];
    const parcial=base==='caixa'?registros.some(r=>{
      const ate=r.qualidade?.ate||r.previaERP?.periodo?.ate,periodo=DREFinancas.periodo(r.label);
      return DREFinancas.qualidade(r).parcial || (!!periodo && !!ate && ate<periodo.ate);
    }):presentes.some(i=>i.comp.previa?i.comp.parcial:!['preenchido','fechado'].includes(i.comp.estado));
    const integral=mesmoEscopo&&!parcial&&presentes.length===labels.length&&presentes.length>0&&
      (base!=='caixa'||presentes.every(i=>!!i.apuracao));
    const fechado=integral&&presentes.every(i=>estadoEfetivo(i)==='fechado');
    const reaberto=presentes.some(i=>estadoEfetivo(i)==='reaberto');
    const coberturaValidada=integral&&base==='caixa'&&!reaberto&&presentes.every(i=>DREFinancas.qualidade(i.reg).comparavel);
    const decisao=base==='caixa'&&ultimo&&estadoEfetivo(ultimo);
    const qualidade=qualidadeFonte&&['fechado','reaberto'].includes(decisao)&&!qualidadeFonte.parcial?
      {...qualidadeFonte,estado:decisao,rotulo:decisao==='fechado'?'Fechado':'Reaberto',comparavel:decisao!=='reaberto'&&qualidadeFonte.comparavel}:qualidadeFonte;
    const regime=base==='competencia'&&itens.length&&itens.every(i=>i.regime===ultimo.regime)?ultimo.regime:null;
    return {label,labels,base,itens,regime,previa:base==='competencia'&&ultimo?.comp?.previa?ultimo.comp.tipo:null,reg:ultimo?.reg||null,comp:ultimo?.comp||null,valores,cells,mesmoEscopo,parcial,fechado,reaberto,coberturaValidada,qualidade,corte:cortes.at(-1)||null,atualizadoEm:datas.at(-1)||null,cobertura:presentes.length,esperados:labels.length};
  }
  function composicao(foto,key){
    if(foto.base!=='caixa'||!foto.mesmoEscopo)return [];
    const rows=new Map();
    for(const item of foto.itens)for(const [k,s] of partes(key))for(const c of item.apuracao?.composicao[k]||[]){
      const id=c.code+'|'+c.name,prev=rows.get(id)||{code:c.code,name:c.name,valor:0,residuo:!!c.residuo};
      prev.valor+=Math.round(c.valor*100)*s;rows.set(id,prev);
    }
    return [...rows.values()].map(r=>({...r,valor:r.valor/100})).sort((a,b)=>Math.abs(b.valor)-Math.abs(a.valor));
  }
  // Somente rubricas de origem. Subtotais usam as mesmas contas e não criam novas parcelas.
  const gruposCaixa=['vendas','deducoes','variaveis','fixas','receitasFinanceiras','despesasFinanceiras'];
  const grupoDaLinha=new Map(gruposCaixa.flatMap(g=>partes(g).map(([k])=>[k,g])));
  const ordemConta=new Intl.Collator('pt-BR',{numeric:true});
  const linhasPonte=()=>DRESimples.LINHAS.filter(l=>l.tipo==='ponte');
  const identidade=nome=>normal(nome).trim().replace(/\s+/g,' ');
  // A composição de um resultado abre cada seção de origem uma única vez.
  const origens=key=>new Map(partes(key).map(([k,sinal])=>[grupoDaLinha.get(k)||k,sinal]));
  function internas(f){
    const {grupos}=estruturaPlano(f);
    return f.base==='competencia'?grupos:Object.fromEntries(gruposCaixa.map(k=>[k,grupos[k]]));
  }
  // Apenas "grupos" contém parcelas aditivas. O índice inverso inclui a parcela
  // própria e as filhas de cada conta, separadas pelo destino efetivo na DRE.
  function estruturaPlano(f,catalogo=[]){
    const porConta=new Map(),variadas=new Set();
    if(f.base==='competencia')return {grupos:internasCompetencia(f),porConta,variadas};
    const chaves=[...gruposCaixa,...linhasPonte().map(l=>l.id)];
    const grupos=Object.fromEntries(chaves.map(k=>[k,new Map()]));
    const titulos=new Map(catalogo.map(c=>[c.code,c.name]));
    const identidades=new Map();
    for(const mes of f.itens)for(const c of mes.reg?.cells||[]){
      if(!c.name)continue;
      const nome=identidade(c.name);
      if(identidades.has(c.code)&&identidades.get(c.code)!==nome)variadas.add(c.code);
      identidades.set(c.code,nome);
      titulos.set(c.code,c.name);
    }
    for(const mes of f.itens){
      if(!f.mesmoEscopo||!mes.apuracao)continue;
      function registrar(linha,{code,name,valor,residuo,conferir,nota}){
        const grupo=grupoDaLinha.get(linha)||linha;
        if(!Object.hasOwn(grupos,grupo))return;
        // O ERP reutiliza códigos para outras contas. Não comparar só pelo número.
        const id=code+':'+encodeURIComponent(identidade(name));
        const mapa=grupos[grupo],r=mapa.get(id)||{id,code,name,centavos:0,meses:0,residuo:false};
        r.centavos+=Math.round(valor*100);
        r.meses++;
        r.residuo ||= !!residuo;
        if(conferir)r.conferir=conferir;
        if(nota)r.nota=nota;
        mapa.set(id,r);
        // O código 2.1 contém 2.1.12, mas nunca 2.12. Um nível ausente
        // não cria uma conta fictícia e não interrompe os níveis superiores.
        for(let codigo=code;codigo;codigo=codigo.substring(0,codigo.lastIndexOf('.'))){
          if(codigo!==code&&!titulos.has(codigo))continue;
          if(!porConta.has(codigo))porConta.set(codigo,new Map());
          const destinos=porConta.get(codigo);
          const parte=destinos.get(grupo)||{k:grupo,code:codigo,name:titulos.get(codigo)||codigo,
            id:'plano:'+codigo,centavos:0,periodos:new Set(),temFilhas:false};
          parte.centavos+=Math.round(valor*100);
          parte.periodos.add(mes.label);
          parte.temFilhas ||= codigo!==code;
          destinos.set(grupo,parte);
        }
      }
      for(const [linha,contas] of Object.entries(mes.apuracao.composicao)){
        for(const conta of contas)registrar(linha,conta);
      }
      // A composição já desconta as filhas e omite zeros. Recuperar apenas zeros
      // explícitos de contas finais, nunca preencher uma ausência como movimento zero.
      const cells=mes.reg.cells.filter(c=>numero(c.value)!==null&&/^\d+(\.\d+)+$/.test(c.code));
      if(!cells.some(c=>c.value===0))continue;
      const nomes=new Map(mes.reg.cells.map(c=>[c.code,c.name])),pais=new Set();
      for(const {code} of cells){
        for(let i=code.lastIndexOf('.');i>0;i=code.lastIndexOf('.',i-1))pais.add(code.slice(0,i));
      }
      for(const c of cells){
        if(c.value!==0||pais.has(c.code))continue;
        const regra=DRESimples.classificar(c.code,k=>nomes.get(k));
        registrar(regra.linha,{...regra,code:c.code,name:c.name||c.code,valor:0});
      }
    }
    for(const [code,destinos] of porConta){
      porConta.set(code,[...destinos.values()].map(({centavos,periodos,...p})=>({
        ...p,valor:f.valores[p.k]==null?null:centavos/100,incompleto:periodos.size!==f.itens.length,misturada:variadas.has(code)
      })));
    }
    const parcelas=Object.fromEntries(chaves.map(k=>{
      const linhas=[...grupos[k].values()].map(({centavos,meses,...conta})=>({
        ...conta,valor:f.valores[k]==null?null:centavos/100,incompleto:meses!==f.itens.length
      }));
      return [k,linhas.sort((a,b)=>ordemConta.compare(a.code,b.code)||ordemConta.compare(a.name,b.name))];
    }));
    return {grupos:parcelas,porConta,variadas};
  }
  function internasPrevia(f){
    const grupos={};
    for(const {comp} of f.itens)for(const [k,lista] of Object.entries(comp.grupos)){
      const indice=grupos[k]??=new Map();
      for(const linha of lista){
        const item=indice.get(linha.id)||{...linha,valor:0,n:0};
        item.valor=soma([item.valor,linha.valor]);
        item.n+=linha.n||0;
        indice.set(linha.id,item);
      }
    }
    return Object.fromEntries(Object.entries(grupos).map(([k,lista])=>[k,[...lista.values()].map(i=>
      f.valores[k]==null?{...i,valor:null,incompleto:true}:i)]));
  }
  function internasCompetencia(f){
    if(f.previa)return internasPrevia(f);
    const grupos={vendas:[],deducoes:[],custos:[]};
    if(!f.mesmoEscopo||!f.cobertura)return grupos;
    const parcela=(id,valor,name=DREModelo.campos.find(c=>c.id===id).nome)=>({
      id,code:'',name,valor,residuo:false,incompleto:valor==null
    });
    const rubrica=id=>parcela(id,soma(f.itens.map(i=>i.comp?.valores?.[id])));
    grupos.vendas=['produtos','servicos','outrasVendas'].map(rubrica);
    grupos.deducoes=['devolucoes','descontos','tributosVendas'].map(rubrica);
    const {cmv,custos}=f.valores;
    if(cmv!=null){
      grupos.custos=[parcela('cmv',cmv),parcela('demaisCustos',soma([custos,-cmv]),'Demais custos das vendas')];
    }
    return grupos;
  }
  // Reconciliação somente de leitura. Reutiliza as classificações e os sinais da apuração.
  function ponteCaixa(f){
    if(f.base!=='caixa'||!f.mesmoEscopo||f.cobertura!==f.esperados)return null;
    const v=f.valores;
    const parcelas=REGRAS.variacao.slice(1).map(([id,sinal])=>({
      id, valor:numero(v[id])===null?null:v[id]*sinal
    }));
    const ajuste=soma(parcelas.map(p=>p.valor));
    const movimento=soma(f.itens.map(i=>i.apuracao?.caixa));
    if(ajuste===null||movimento===null||numero(v.resultado)===null||numero(v.variacao)===null)return null;
    const confere=soma([v.resultado,ajuste])===v.variacao && movimento===v.variacao &&
      f.itens.every(i=>i.apuracao?.diferenca===0);
    return {resultado:v.resultado,ajuste,movimento,confere,parcelas:parcelas.filter(p=>p.valor!==0)};
  }
  function comparar(atual,anterior,key){
    const a=atual?.valores[key],b=anterior?.valores[key],s1=atual?.itens.map(i=>i.fonte).filter(Boolean),s2=anterior?.itens.map(i=>i.fonte).filter(Boolean);
    const scope=x=>atual.base==='caixa'?escopo(x):normal(x?.company).trim();
    const valido=numero(a)!==null&&numero(b)!==null&&atual.base===anterior.base&&atual.previa===anterior.previa&&atual.mesmoEscopo&&anterior.mesmoEscopo&&s1?.length&&s2?.length&&normal(s1[0]?.company).trim()&&normal(s2[0]?.company).trim()&&scope(s1[0])===scope(s2[0]);
    const parcial=!!(atual?.parcial||anterior?.parcial);
    const comparavel=!!valido&&!parcial;
    const delta=comparavel?soma([a,-b]):null;
    return {disponivel:!!valido,delta,pct:participacao(delta,b),parcial,baseZero:!!valido&&b===0};
  }
  function analisar(atual,anterior,key){
    const valor=numero(atual.valores[key]),referencia=numero(anterior?.valores[key]);
    const vertical=participacao(valor,atual.valores.vendas);
    const verticalAnterior=participacao(referencia,anterior?.valores.vendas);
    const d=anterior?comparar(atual,anterior,key):null;
    const pontos=d?.delta!=null&&vertical!==null&&verticalAnterior!==null?vertical-verticalAnterior:null;
    return {valor,referencia,vertical,verticalAnterior,pontos,delta:d?.delta??null,horizontal:d?.pct??null};
  }
  function historico(records,code,label,quantidade=12){
    return Array.from({length:quantidade},(_,i)=>{const l=deslocar(label,i-quantidade+1),reg=records.find(r=>r.label===l);return {label:l,valor:numero(reg?.cells?.find(c=>c.code===code)?.value),parcial:reg?DREFinancas.qualidade(reg).parcial:false,nome:reg?.cells?.find(c=>c.code===code)?.name||null};});
  }
  const mesmoNome=(a,b)=>!a?.misturada&&!b?.misturada&&identidade(a?.name)===identidade(b?.name);
  function compararConta(atual,anterior,code){
    const a=atual.cells.find(c=>c.code===code),b=anterior.cells.find(c=>c.code===code);
    const valor=numero(a?.value),previo=mesmoNome(a,b)?numero(b?.value):null;
    return {...comparar({...atual,valores:{conta:valor}},{...anterior,valores:{conta:previo}},'conta'),valor,anterior:previo};
  }
  function movimentos(foto,code){
    if(foto.base!=='caixa')return [];
    return foto.itens.flatMap(i=>(i.reg?.eventos||[]).filter(e=>e.contaGerencial===code||String(e.contaGerencial||'').startsWith(code+'.')).map(e=>({...e,periodo:i.label})));
  }
  function categoria(code,reg){
    const r=DRESimples.classificar(code,c=>reg?.cells?.find(x=>x.code===c)?.name);
    if(['1','2'].includes(code))return 'Outros movimentos';
    return r.linha==='vendas'?'Receita':r.linha==='variaveis'?'Custo variável':FIXAS.includes(r.linha)?'Despesa fixa':['das','impostosVendas','devolucoes'].includes(r.linha)?'Dedução':['receitasFinanceiras','despesasFinanceiras'].includes(r.linha)?'Financeiro':'Outros movimentos';
  }
  function retrabalhos(records,labels){
    const regs=records.filter(r=>labels.includes(r.label)),rows=new Map(),avisos=[];
    const coberta=regs.length===labels.length&&regs.length>0&&regs.every(r=>r.retrabalhoCobertura?.completa===true);
    for(const reg of regs){
      const list=Array.isArray(reg.retrabalhos)?reg.retrabalhos:Array.isArray(reg.previaERP?.retrabalhos)?reg.previaERP.retrabalhos:[];
      const marcadosMap=new Map();
      for(const e of reg.eventos||[]){
        if(e.retrabalho!==true||!e.retrabalhoId||e.natureza!=='saida'||list.some(x=>String(x.id)===String(e.retrabalhoId)&&(x.empresa||reg.company)===(e.empresa||reg.company)))continue;
        const chave=(e.empresa||reg.company)+'|'+e.retrabalhoId,old=marcadosMap.get(chave);
        if(old&&e.pagamentoId!=null&&old.movimentosIds.includes(String(e.pagamentoId)))continue;
        const valor=numero(e.valor),r=old||{id:e.retrabalhoId,empresa:e.empresa,osNumero:e.ordensServico?.[0],data:e.data,custoRegistrado:0,contas:[],movimentosIds:[],incluidoDRE:true};
        r.custoRegistrado=valor===null||r.custoRegistrado===null?null:soma([r.custoRegistrado,valor]);
        if(e.contaGerencial)r.contas=[...new Set([...r.contas,e.contaGerencial])];else r.incluidoDRE=false;
        if(e.pagamentoId!=null)r.movimentosIds.push(String(e.pagamentoId));
        marcadosMap.set(chave,r);
      }
      const marcados=[...marcadosMap.values()];
      for(const [index,r] of [...list,...marcados].entries()){
        const data=String(r.data||'').slice(0,10),d=/^\d{4}-\d{2}-\d{2}$/.test(data)?new Date(data+'T12:00:00Z'):null;
        if(!d||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==data){avisos.push('Há retrabalho sem data válida; não foi atribuído ao período.');continue;}
        if(!labels.includes(MESES[d.getUTCMonth()]+'/'+d.getUTCFullYear()))continue;
        const id=r.id!=null&&String(r.id).trim()?String(r.id):null,key=(r.empresa||reg.company||'')+'|'+(id||reg.label+'|sem-id-'+index);
        const contas=Array.isArray(r.contas)?[...new Set(r.contas.map(String))]:[];
        const custo=numero(r.custoRegistrado),estimado=numero(r.custoEstimado);
        const clean={id:id||'Sem identificador',key,empresa:r.empresa||reg.company,osNumero:String(r.osNumero??r.osId??'Não informada'),osId:r.osId??null,osOrigemId:r.osOrigemId??null,cliente:String(r.cliente||'Não informado'),servico:String(r.servico||'Não informado'),motivo:String(r.motivo||'Não informado'),data,status:String(r.status||'Não informado'),custoRegistrado:custo!==null&&custo>=0?custo:null,custoEstimado:estimado!==null&&estimado>=0?estimado:null,contas,movimentosIds:Array.isArray(r.movimentosIds)?r.movimentosIds.map(String):[],incluidoDRE:r.incluidoDRE===true,periodo:reg.label};
        if(!id)avisos.push('Há registros sem identificador estável; a deduplicação não pode ser garantida.');
        if(rows.has(key)&&JSON.stringify(rows.get(key))!==JSON.stringify(clean))avisos.push('Há versões divergentes do mesmo retrabalho; confira a origem.');
        rows.set(key,clean);
      }
    }
    const itens=[...rows.values()].sort((a,b)=>b.data.localeCompare(a.data)),conhecidos=itens.filter(r=>r.custoRegistrado!==null),estimados=itens.filter(r=>r.custoRegistrado===null&&r.custoEstimado!==null);
    const subtotal=a=>a.reduce((s,r)=>s+Math.round(r.custoRegistrado*100),0)/100;
    return {itens,completa:coberta&&avisos.length===0,avisos:[...new Set(avisos)],registrado:conhecidos.length?subtotal(conhecidos):coberta&&!avisos.length&&!itens.length?0:null,estimado:estimados.length?estimados.reduce((s,r)=>s+Math.round(r.custoEstimado*100),0)/100:null,semCusto:itens.filter(r=>r.custoRegistrado===null&&r.custoEstimado===null).length,incluido:subtotal(conhecidos.filter(r=>r.incluidoDRE)),semVinculo:itens.filter(r=>!r.contas.length).length};
  }
  const csvCell=v=>{if(typeof v==='number')return Number.isFinite(v)?'"'+v.toFixed(2).replace('.',',')+'"':'""';let s=String(v??'');if(/^\s*[=+@-]/.test(s)&&!/^[-+]?(?:\d+|\d{1,3}(?:\.\d{3})+),\d+(?:%| p\.p\.)$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  const csv=rows=>'\ufeff'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n');
  return {MESES,numero,soma,participacao,analisar,normal,deslocar,fotografia,composicao,internas,estruturaPlano,linhasPonte,origens,mesmoNome,ponteCaixa,comparar,compararConta,historico,movimentos,categoria,retrabalhos,csv};
})();
