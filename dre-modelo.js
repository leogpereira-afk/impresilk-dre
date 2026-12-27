/* DRE por competência: rubricas informadas e revisadas, sem inferência a partir do caixa. */
var DREModelo=(()=>{
 const campos=[
  ['produtos','Receita de produtos','Receitas','Vendas reconhecidas no mês, mesmo que ainda não recebidas.'],
  ['servicos','Receita de serviços','Receitas','Serviços reconhecidos pela entrega ou execução aplicável.'],
  ['outrasVendas','Outras receitas de vendas','Receitas','Outras receitas da atividade principal. Não inclua empréstimos.'],
  ['devolucoes','Devoluções e cancelamentos','Deduções','Informe o valor da redução, como número positivo.'],
  ['descontos','Descontos incondicionais','Deduções','Descontos que reduzem o valor da venda.'],
  ['tributosVendas','Tributos sobre vendas','Deduções','No Simples: o imposto da competência (DAS e DARF do PGDAS) e o ISS pago fora dele. ICMS e DIFAL das compras ficam nos custos.'],
  ['cmv','CMV · custo das mercadorias vendidas','Custos das vendas','Opcional. Informe só o custo das mercadorias revendidas. Deixe em branco se não houver apuração. Use zero se ficou confirmado que não houve custo de revenda.'],
  ['custos','Custo total das vendas','Custos das vendas','Some produtos fabricados, mercadorias revendidas e serviços prestados. Inclua o CMV uma vez. Sem o total, o lucro fica pendente.'],
  ['despesasVendas','Despesas com vendas','Operação','Comissões, divulgação e estrutura comercial do período.'],
  ['administrativas','Despesas administrativas','Operação','Despesas administrativas incorridas, pagas ou não.'],
  ['outrasDespesas','Outras despesas operacionais','Operação','Demais despesas do período que não constam nos campos anteriores.'],
  ['outrasReceitas','Outras receitas operacionais','Operação','Receitas operacionais fora das vendas, sem duplicar as rubricas anteriores.'],
  ['equivalencia','Resultado de equivalência patrimonial','Operação','Se aplicável, positivo para ganho e negativo para perda.',true],
  ['receitasFinanceiras','Receitas financeiras','Financeiro e tributos','Juros e rendimentos reconhecidos. Não inclua principal de empréstimos.'],
  ['despesasFinanceiras','Despesas financeiras','Financeiro e tributos','Juros e encargos do período; a amortização do principal fica fora.'],
  ['tributosLucro','IRPJ e CSLL correntes','Financeiro e tributos','No Simples Nacional, IRPJ e CSLL já estão dentro do DAS: deixe vazio. Preencha só se houver apuração fora do Simples.'],
  ['tributosDiferidos','IRPJ e CSLL diferidos','Financeiro e tributos','No Simples, deixe vazio. Fora dele: despesa positiva; benefício tributário negativo, conforme a apuração contábil.',true],
  ['descontinuadas','Resultado líquido de operações descontinuadas','Ajustes e informações','Se aplicável, já líquido dos tributos. Ganho positivo; perda negativa.',true],
  ['da','Depreciação e amortização incluídas acima','Ajustes e informações','Informação para calcular EBITDA. Este valor já deve integrar os custos e despesas acima: não será descontado novamente.']
 ].map(([id,nome,grupo,ajuda,assinado=false])=>({id,nome,grupo,ajuda,assinado,opcional:id==='cmv'}));
 const cent=v=>v==null||v===''||typeof v!=='number'||!Number.isFinite(v)?null:Math.round(v*100);
 // Apenas mercadorias de revenda, a custo. Os três valores são auxiliares
 // locais e não fazem parte das rubricas persistidas da competência.
 function cmvRevenda(inicial,compras,final){
  if([inicial,compras,final].some(x=>cent(x)==null||x<0||x>1e12))throw new Error('Informe três valores válidos e não negativos.');
  const custo=cent(inicial)+cent(compras)-cent(final);
  if(custo<0)throw new Error('O estoque final supera a soma do estoque inicial e das compras líquidas. Confira os valores.');
  if(custo>1e14)throw new Error('O CMV ultrapassa o limite do campo. Confira os valores.');
  return custo/100;
 }
 function validar(valores){
  const clean={};for(const f of campos){const x=valores?.[f.id];if(x==null||x===''){clean[f.id]=null;continue;}if(typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>1e12)throw new Error('Valor inválido em '+f.nome);if(!f.assinado&&x<0)throw new Error('Informe valor positivo em '+f.nome);clean[f.id]=Math.round(x*100)/100;}
  if(clean.cmv!=null&&clean.custos!=null&&clean.cmv>clean.custos)throw new Error('O CMV faz parte do custo total das vendas e não pode superá-lo. Confira os dois valores.');
  return clean;
 }
 // As duas empresas são do Simples: IRPJ e CSLL estão dentro do DAS. Campo vazio
 // nessas duas linhas vale zero fora do DAS (o rótulo da linha diz isso); valor
 // informado continua valendo. Também não conta como rubrica pendente.
 const DENTRO_DO_DAS=['tributosLucro','tributosDiferidos'];
 const pendentes=(valores,regime='simples')=>campos.filter(c=>!c.opcional&&valores?.[c.id]==null&&!(regime==='simples'&&DENTRO_DO_DAS.includes(c.id)));
 function calcular(valores,{regime='simples'}={}){
  const v=validar(valores),out={...v};
  const calc=(id,parts)=>{const nums=parts.map(([key,sinal])=>[cent(out[key]),sinal]);out[id]=nums.some(([n])=>n==null)?null:nums.reduce((sum,[n,sinal])=>sum+n*sinal,0)/100;};
  calc('bruta',[['produtos',1],['servicos',1],['outrasVendas',1]]);
  calc('deducoes',[['devolucoes',1],['descontos',1],['tributosVendas',1]]);
  calc('liquida',[['bruta',1],['deducoes',-1]]);
  calc('bruto',[['liquida',1],['custos',-1]]);
  calc('operacional',[['bruto',1],['despesasVendas',-1],['administrativas',-1],['outrasDespesas',-1],['outrasReceitas',1],['equivalencia',1]]);
  calc('financeiro',[['receitasFinanceiras',1],['despesasFinanceiras',-1]]);
  calc('antesTributos',[['operacional',1],['financeiro',1]]);
  if(regime==='simples')for(const k of DENTRO_DO_DAS)if(out[k]==null)out[k]=0;
  calc('continuadas',[['antesTributos',1],['tributosLucro',-1],['tributosDiferidos',-1]]);
  calc('liquido',[['continuadas',1],['descontinuadas',1]]);
  calc('ebitda',[['operacional',1],['da',1]]);
  for(const [key,total] of [['margemBruta','bruto'],['margemOperacional','operacional'],['margemLiquida','liquido'],['margemEbitda','ebitda']])out[key]=out.liquida>0&&out[total]!=null?out[total]/out.liquida*100:null;
  return out;
 }
 const linhas=[
  ['bruta','Receita bruta','total','Receita bruta'],['produtos','Produtos','detail','Receita'],['servicos','Serviços','detail','Receita'],['outrasVendas','Outras vendas','detail','Receita'],
  ['deducoes','(−) Deduções da receita','normal','Deduções'],['devolucoes','Devoluções e cancelamentos','detail','Devoluções'],['descontos','Descontos incondicionais','detail','Desconto'],['tributosVendas','Tributos sobre vendas','detail','Tributos sobre vendas'],
  ['liquida','(=) Receita líquida','subtotal','Receita líquida'],['custos','(−) Custo total das vendas','normal','CPV / CMV / CSP'],['cmv','CMV · parcela de revenda dos custos','info','CPV / CMV / CSP'],['bruto','(=) Lucro bruto','subtotal','Lucro bruto'],['margemBruta','Margem bruta','ratio','Margem bruta'],
  ['despesasVendas','(−) Despesas com vendas','normal','Despesa operacional'],['administrativas','(−) Despesas administrativas','normal','Despesa administrativa'],['outrasDespesas','(−) Outras despesas operacionais','normal','Despesa operacional'],['outrasReceitas','(+) Outras receitas operacionais','normal','Receita'],['equivalencia','(+/−) Equivalência patrimonial','normal','Equivalência patrimonial'],
  ['operacional','(=) Resultado antes de financeiro e tributos','subtotal','EBIT / LAJIR'],['margemOperacional','Margem operacional','ratio','Margem operacional'],['receitasFinanceiras','(+) Receitas financeiras','normal','Receita financeira'],['despesasFinanceiras','(−) Despesas financeiras','normal','Despesa financeira'],['antesTributos','(=) Resultado antes dos tributos sobre o lucro','subtotal','LAIR'],['tributosLucro','(−) IRPJ e CSLL correntes · no Simples, dentro do DAS','normal','IRPJ e CSLL'],['tributosDiferidos','(−/+) IRPJ e CSLL diferidos · no Simples, dentro do DAS','normal','Tributo diferido'],['continuadas','(=) Resultado das operações continuadas','subtotal','Resultado líquido'],['descontinuadas','(+/−) Operações descontinuadas, líquido','normal','Operação descontinuada'],['liquido','(=) Lucro / prejuízo líquido','result','Resultado líquido'],['margemLiquida','Margem líquida','ratio','Margem líquida'],
  ['da','Depreciação e amortização já incluídas','info','Depreciação'],['ebitda','EBITDA / LAJIDA · operações continuadas','subtotal','EBITDA / LAJIDA'],['margemEbitda','Margem EBITDA','ratio','Margem EBITDA']
 ].map(([id,nome,tipo,termo])=>({id,nome,tipo,termo}));
 function acumulado(months){const keys=Object.keys(calcular({}));const out={};for(const key of keys.filter(k=>!k.startsWith('margem'))){const values=months.map(x=>calcular(x?.valores||{})[key]);out[key]=!values.length||values.some(v=>v==null)?null:values.reduce((sum,v)=>sum+Math.round(v*100),0)/100;}for(const [key,total] of [['margemBruta','bruto'],['margemOperacional','operacional'],['margemLiquida','liquido'],['margemEbitda','ebitda']])out[key]=out.liquida>0&&out[total]!=null?out[total]/out.liquida*100:null;return out;}
  return {campos,linhas,validar,calcular,acumulado,pendentes,DENTRO_DO_DAS,cmvRevenda};
})();

/* A competência usa um campo próprio da configuração existente, protegido pela
   versão da nuvem. Não cria nem substitui registros de recebimento/pagamento. */
var DRECompetencia=(()=>{
 const campo='demonstrativosCompetencia';
 const obter=(cfg,id)=>cfg?.[campo]?.meses?.[id]||null;
 // O jsonb devolve as chaves em outra ordem: compara com chaves ordenadas em
 // todos os níveis. A ordem dos itens de uma lista continua contando.
 const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
 const igual=(a,b)=>JSON.stringify(canon(a||null))===JSON.stringify(canon(b||null));
 async function salvar({api,admin,id,original,registro}){
  if(!admin)throw new Error('A gravação da competência exige acesso de administração.');
  if(!/^(Jan|Fev|Mar|Abr|Mai|Jun|Jul|Ago|Set|Out|Nov|Dez)_\d{4}$/.test(id)||id!==registro.label.replace('/','_'))throw new Error('Período inválido.');
  if(!registro.company?.trim()||!registro.fonte?.trim()||!registro.revisao)throw new Error('Informe empresas, fonte e revisão.');
  const valores=DREModelo.validar(registro.valores);
  if(Object.values(valores).every(v=>v==null))throw new Error('Preencha ao menos uma rubrica.');
  const fresh=await api('getCfg');if(!fresh.ok)throw new Error('Não foi possível conferir a versão da nuvem.');
  const antigo=obter(fresh.cfg,id);
  // Resposta perdida: uma nova tentativa não duplica a revisão já confirmada.
  if(antigo?.revisao===registro.revisao)return fresh;
  if(!igual(antigo,original))throw new Error('Este mês mudou na nuvem. Sua edição foi preservada. Feche, leia a nuvem e confira a nova versão antes de editar novamente.');
  const area=fresh.cfg?.[campo]||{};
  if(area.versao&&area.versao!==1)throw new Error('Atualize o painel para editar esta versão do demonstrativo.');
  const historico=antigo?[{...antigo,historico:undefined},...(antigo.historico||[])].slice(0,3):[];
  const clean={label:registro.label,company:registro.company.trim(),fonte:registro.fonte.trim(),notas:String(registro.notas||'').slice(0,3000),basis:'competencia',valores,revisao:registro.revisao,revisadoEm:registro.revisadoEm,estado:DREModelo.pendentes(valores).length?'parcial':'preenchido',historico};
  const cfg={...fresh.cfg,[campo]:{...area,versao:1,meses:{...area.meses,[id]:clean}}};
  const res=await api('setCfg',{cfg,baseAtualizadoEm:fresh.atualizadoEm||null});
  if(!res.ok)throw new Error(res.conflito?'A base mudou durante a gravação. Tente salvar novamente para conferir a versão mais recente.':res.erro||'Gravação não confirmada. Sua edição continua aberta.');
  return {ok:true,cfg,atualizadoEm:res.atualizadoEm};
 }
 return {campo,obter,igual,salvar};
})();

/* DRE Simples gerencial, na base de caixa. Cada conta do plano cai numa linha
   da DRE pela regra mais específica (o próprio código ou o prefixo mais longo).
   O que a conta mãe tem além das filhas (resíduo) segue a regra da própria mãe,
   para nada sumir nem contar duas vezes. Percentual sempre sobre as VENDAS.
   Sócios, investimentos, dívidas e transferências não são despesa: ficam
   abaixo do resultado, e a soma de tudo fecha com a variação do caixa.
   "conferir" marca só o que é anomalia de verdade (alarme sempre aceso ensina
   a ignorar); dúvidas de classificação que valem todo mês vão em "nota". */
var DRESimples=(()=>{
 const R=(linha,conferir='',nota='')=>({linha,conferir,nota});
 const REGRAS={
  '1':R('foraOutras','Entrada sem linha na DRE'),
  '1.1':R('vendas'),'1.2':R('vendas'),'1.5':R('vendas'),'1.6':R('vendas'),
  '1.3':R('receitasFinanceiras'),'1.4':R('emprestimos'),'1.7':R('aIdentificar'),
  '2':R('fixasOutras','Saída sem linha na DRE'),
  '2.1':R('pessoal'),'2.1.26.5':R('variaveis'),'2.1.23':R('variaveis'),'2.1.12':R('variaveis','','Comissão acompanha a venda'),
  '2.2':R('administrativas'),'2.2.6':R('devolucoes'),
  '2.3':R('ocupacao'),
  '2.4':R('taxas','Imposto lançado sem subconta'),
  '2.4.1':R('das','DAS fora das subcontas da Impresilk e da Universo'),'2.4.1.1':R('dividas','','Parcelamento do DAS é dívida'),'2.4.1.2':R('das'),'2.4.1.3':R('das'),
  '2.4.2':R('variaveis','','ICMS e DIFAL das compras em outros estados: custo da compra'),'2.4.8':R('impostosVendas','','ISS pago fora do DAS'),
  '2.4.3':R('das','DARF fora das subcontas da Impresilk e da Universo','DARF do PGDAS: imposto do Simples do mês'),'2.4.3.1':R('das','','DARF do PGDAS: imposto do Simples do mês'),'2.4.3.2':R('das','','DARF do PGDAS: imposto do Simples do mês'),
  '2.4.4':R('taxas'),'2.4.5':R('taxas'),'2.4.6':R('taxas'),'2.4.7':R('despesasFinanceiras'),
  '2.5':R('ocupacao'),
  '2.6':R('variaveis','','Manutenção e insumos das máquinas (tintas etc.): acompanham a produção'),'2.6.1':R('investimentos','','Compra de máquina é investimento'),
  '2.7':R('veiculos'),'2.7.1':R('investimentos','','Compra de veículo é investimento'),
  '2.8':R('administrativas'),'2.8.5':R('variaveis','','Comissão acompanha a venda'),
  '2.9':R('pessoal'),'2.10':R('variaveis'),'2.11':R('variaveis'),'2.12':R('variaveis','','Compras pagas no mês, não o custo do que foi vendido'),
  '2.12.11':R('marketing','','Marketing lançado dentro de Materiais'),'2.12.12':R('marketing','','Marketing lançado dentro de Materiais'),
  '2.13':R('semDetalhamento','Bancária fora das subcontas de tarifa e juros: confira se é dívida ou despesa'),'2.13.1':R('despesasFinanceiras'),'2.13.2':R('despesasFinanceiras'),'2.13.3':R('despesasFinanceiras'),'2.13.4':R('despesasFinanceiras'),'2.13.5':R('despesasFinanceiras'),'2.13.6':R('dividas'),'2.13.7':R('dividas'),'2.13.7.1.1':R('investimentos'),'2.13.7.1.2':R('investimentos'),'2.13.10':R('despesasFinanceiras'),'2.13.9':R('despesasFinanceiras'),'2.13.52':R('semDetalhamento','Fatura de cartão sem os lançamentos'),
  '2.14':R('socios'),'2.14.3':R('dividas'),'2.14.3.4':R('investimentos'),
  '2.15':R('marketing'),'2.16':R('investimentos'),'2.16.51':R('dividas','Empréstimo de terceiros dentro de Investimentos'),
  '2.17':R('dividas'),'2.18':R('transferencias'),'2.99':R('semDetalhamento')
 };
 // [id, nome, tipo, sentido]: sentido +1 entra, −1 sai (para a cor e a cascata)
 const LINHAS=[
  ['vendas','Receita bruta de vendas','total',1],
  ['das','(−) Simples do mês (DAS e DARF)','deducao',-1],['impostosVendas','(−) ISS fora do DAS','deducao',-1],['devolucoes','(−) Devoluções a clientes','deducao',-1],
  ['receitaLiquida','(=) Receita líquida','subtotal',1],
  ['variaveis','(−) Custos variáveis pagos','custo',-1],
  ['margemContribuicao','(=) Margem de contribuição','subtotal',1],
  ['fixas','(−) Despesas fixas','grupo',-1],
  ['pessoal','Pessoal','detalhe',-1],['ocupacao','Ocupação e utilidades','detalhe',-1],['administrativas','Administrativas e terceiros','detalhe',-1],['veiculos','Veículos','detalhe',-1],['marketing','Marketing','detalhe',-1],['taxas','Taxas e IPTU','detalhe',-1],['fixasOutras','Saídas sem linha na DRE','detalhe',-1],
  ['ebitda','(=) Resultado operacional (EBITDA de caixa)','subtotal',1],
  ['receitasFinanceiras','(+) Rendimentos e outras receitas','financeiro',1],['despesasFinanceiras','(−) Juros, tarifas e IOF','financeiro',-1],
  ['resultado','(=) Resultado do mês, antes dos sócios','resultado',1],
  ['socios','(−) Retiradas e arrendamento','ponte',-1],['investimentos','(−) Investimentos e parcelas de ativos','ponte',-1],['dividas','(−) Dívidas, parcelamento do DAS e antecipações','ponte',-1],['transferencias','(−) Transferências entre empresas','ponte',-1],['semDetalhamento','(−) Saídas sem detalhamento','ponte',-1],
  ['emprestimos','(+) Empréstimos recebidos','ponte',1],['aIdentificar','(+) Entradas a identificar','ponte',1],['foraOutras','(+) Entradas sem linha na DRE','ponte',1],
  ['variacao','(=) Variação do caixa no mês','resultado',1]
 ].map(([id,nome,tipo,sentido])=>({id,nome,tipo,sentido}));
 const BASICAS=LINHAS.filter(l=>!['receitaLiquida','margemContribuicao','fixas','ebitda','resultado','variacao'].includes(l.id)).map(l=>l.id);
 const FIXAS=['pessoal','ocupacao','administrativas','veiculos','marketing','taxas','fixasOutras'];
 const cent=v=>Math.round(Number(v)*100);
 // Conta nova ou renomeada pelo ERP (sufixo 51 em diante, sem regra própria) sob
 // uma mãe que mistura despesa com compra ou dívida: a linha é só um palpite.
 const MISTAS=['2.6','2.7','2.14','2.16'];
 /* Conta renomeada pelo robô (51 em diante): o número muda de sentido de um mês para o
    outro (2.12.51 é "Agência" num mês e "Acabamento" no seguinte), então quem decide é o
    nome. Revisão da auditoria de 12/10 (80 meses): chapas, PVC, ACM e acabamentos iam
    para Marketing; "Despesas Publicitárias" (2.51) caía sem linha; "Distribuição Leonardo"
    (2.14.51, retirada de sócio) ficava a conferir. */
 const NOME_MARKETING=/ag[eê]ncia|v[ií]deo ?maker|patroc[ií]n|outdoor|instagram|facebook|google|an[uú]ncio|publicit|marketing|tr[aá]fego pago|influenc|propaganda|r[aá]dio|panflet/i;
 // Material vence: "Papel outdoor" é papel, não anúncio.
 const NOME_MATERIAL=/papel|lona|vinil|\d+ ?mm\b|pvc|acm|chapa|manta|acr[ií]lico|adesivo|tinta|acabamento|leitoso/i;
 const ehMarketing=n=>NOME_MARKETING.test(n)&&!NOME_MATERIAL.test(n);
 // "Despesas Externas" (2.51 em 2021): viagem, freelancer, frete, gráfica rápida e
 // terceirização ligados à produção → custo variável (Léo, 12/10).
 const NOME_EXTERNAS=/despesas externas|terceiriz|freelanc|frete|gr[aá]fica r[aá]pida|viage/i;
 const NOME_SOCIOS=/distribui[cç][aã]o|retirada|s[oó]cio|pr[oó] ?-?labore/i;
 function porNome(partes,nomeDe){
  const i=partes.findIndex((s,j)=>j>0&&Number(s)>=51);if(i<0)return null;
  const raiz=partes.slice(0,i).join('.'),cadeia=[];for(let j=i+1;j<=partes.length;j++)cadeia.push(String(nomeDe?.(partes.slice(0,j).join('.'))||''));
  const proprio=cadeia[cadeia.length-1],todos=cadeia.join(' '),regra=partes.slice(0,i+1).join('.');
  if(raiz==='2.12'){
   if(!proprio||proprio===partes.join('.'))return {...R('variaveis','Conta renomeada pelo robô sem nome: confirme se é material ou marketing'),regra};
   return ehMarketing(proprio)?{...R('marketing','','Marketing pelo nome (conta renomeada pelo robô)'),regra}:{...R('variaveis','','Material pelo nome (conta renomeada pelo robô)'),regra};
  }
  // 2.51 em diante (2.99 tem regra própria): vale o nome da PRÓPRIA conta. Em jul a set
  // de 2024 o grupo "Despesas Publicitárias" do Mubisys trazia vinil, lona, ACM, perfis e
  // LED: material de produção, não marketing (auditoria de 12/10). Só a conta com nome de
  // marketing fica em marketing; grupo de despesas externas, publicidade ou material vai
  // para custo variável; nome desconhecido segue sem linha, a conferir.
  if(raiz==='2'&&partes[1]!=='99'){
   if(ehMarketing(proprio))return {...R('marketing','','Marketing pelo nome (conta renomeada pelo robô)'),regra};
   if(cadeia.some(n=>NOME_EXTERNAS.test(n)||/publicit/i.test(n)||NOME_MATERIAL.test(n)))return {...R('variaveis','','Custo da produção pelo nome do grupo (conta renomeada pelo robô)'),regra};
  }
  if(raiz==='2.14'&&NOME_SOCIOS.test(todos))return {...R('socios','','Retirada de sócio (conta renomeada pelo robô)'),regra};
  return null;
 }
 function classificar(code,nomeDe){
  const partes=String(code).split('.');
  // 2.1.12 é comissão na régua gerencial. O catálogo ERP pode usar o mesmo
  // código para FGTS. Nunca transformar um encargo identificado em comissão.
  if((code==='2.1.12'||String(code).startsWith('2.1.12.'))&&/\bFGTS\b|fundo de garantia/i.test(nomeDe?.(code)||nomeDe?.('2.1.12')||''))
    return {...R('pessoal','Conferir correspondência de FGTS no plano de origem'),regra:'2.1'};
  const n=porNome(partes,nomeDe);if(n)return n;
  for(let i=partes.length;i>0;i--){const k=partes.slice(0,i).join('.');if(!REGRAS[k])continue;
   const r={...REGRAS[k],regra:k};
   if(!r.conferir&&i<partes.length&&Number(partes[i])>=51&&MISTAS.includes(k))r.conferir='Conta nova ou renomeada no ERP: confirme se é despesa, compra ou dívida';
   return r;}
  return {linha:String(code).startsWith('1')?'foraOutras':'fixasOutras',conferir:'Conta fora do plano conhecido',nota:'',regra:''};
 }
 // Apura um mês do caixa. Sem registro: null (Não apurado), nunca zero.
 function apurar(reg){
  if(!reg||!Array.isArray(reg.cells))return null;
  const cells=reg.cells.filter(c=>/^\d+(\.\d+)*$/.test(c?.code||'')&&c.value!=null&&c.value!==''&&Number.isFinite(Number(c.value)));
  if(!cells.length)return null;
  const valor=new Map(cells.map(c=>[c.code,cent(c.value)])),filhas=new Map(),nomes=new Map(cells.map(c=>[c.code,c.name||''])),nomeDe=code=>nomes.get(code);
  // cada conta desconta só da ancestral mais próxima que existe no mês
  for(const c of cells){const p=c.code.split('.');for(let i=p.length-1;i>0;i--){const a=p.slice(0,i).join('.');if(valor.has(a)){filhas.set(a,(filhas.get(a)||0)+valor.get(c.code));break;}}}
  const soma=Object.fromEntries(BASICAS.map(id=>[id,0])),composicao=Object.fromEntries(BASICAS.map(id=>[id,[]])),conferir=[];
  for(const c of cells){
   const proprio=valor.get(c.code)-(filhas.get(c.code)||0);if(!proprio)continue;
   const k=classificar(c.code,nomeDe),item={code:c.code,name:c.name||c.code,valor:proprio/100,residuo:filhas.has(c.code),conferir:k.conferir,nota:k.nota};
   soma[k.linha]+=proprio;composicao[k.linha].push(item);if(k.conferir)conferir.push({...item,linha:k.linha});
  }
  const v=k=>soma[k]||0,r=n=>n/100;
  const deducoes=v('das')+v('impostosVendas')+v('devolucoes'),receitaLiquida=v('vendas')-deducoes,margemContribuicao=receitaLiquida-v('variaveis');
  const fixas=FIXAS.reduce((t,k)=>t+v(k),0),ebitda=margemContribuicao-fixas,resultado=ebitda+v('receitasFinanceiras')-v('despesasFinanceiras');
  const ponte=v('emprestimos')+v('aIdentificar')+v('foraOutras')-v('socios')-v('investimentos')-v('dividas')-v('transferencias')-v('semDetalhamento');
  const linhas={...Object.fromEntries(BASICAS.map(k=>[k,r(v(k))])),receitaLiquida:r(receitaLiquida),margemContribuicao:r(margemContribuicao),fixas:r(fixas),ebitda:r(ebitda),resultado:r(resultado),variacao:r(resultado+ponte)};
  const vendas=v('vendas'),pct=k=>vendas>0?linhas[k]/r(vendas)*100:null;
  // a DRE inteira tem de fechar com entradas − saídas do ERP
  const total=code=>valor.has(code)?valor.get(code):cells.filter(c=>c.code.split('.').length===2&&c.code.startsWith(code+'.')).reduce((t,c)=>t+valor.get(c.code),0);
  const caixa=r(total('1')-total('2'));
  // Saídas sem plano de contas no Mubisys (o robô as põe em 2.99): em 2020 eram quase todas.
  // Mês com muita saída sem conta não serve para comparar custos e despesas.
  const semConta=(valor.get('2.99')||0)-(filhas.get('2.99')||0),saidas=total('2');
  for(const k of Object.keys(composicao))composicao[k].sort((a,b)=>Math.abs(b.valor)-Math.abs(a.valor));
  return {linhas,composicao,conferir,caixa,diferenca:Math.round((linhas.variacao-caixa)*100)/100,
   semConta:r(semConta),pctSemConta:saidas>0?semConta/saidas*100:null,
   margens:{margemContribuicao:pct('margemContribuicao'),ebitda:pct('ebitda'),resultado:pct('resultado'),receitaLiquida:pct('receitaLiquida')},pct};
 }
 // Imposto do Simples de uma competência (DAS 2.4.1 e DARF do PGDAS 2.4.3), pago no
 // mês seguinte. Recebe o registro do mês do pagamento; o parcelamento (2.4.1.1)
 // fica de fora; o que estiver fora das subcontas de cada empresa vai em "resto".
 function dasDaGuia(regPagamento){
  if(!regPagamento)return null;
  const vc=code=>{const c=regPagamento.cells?.find(x=>x.code===code);return c&&c.value!=null&&c.value!==''&&Number.isFinite(Number(c.value))?cent(c.value):null;};
  const soma=(...xs)=>xs.every(x=>x==null)?null:xs.reduce((t,x)=>t+(x||0),0);
  const imp=soma(vc('2.4.1.2'),vc('2.4.3.1')),uni=soma(vc('2.4.1.3'),vc('2.4.3.2')),parc=vc('2.4.1.1'),das=vc('2.4.1'),darf=vc('2.4.3');
  const tot=soma(das,darf),guias=(imp||0)+(uni||0),resto=tot==null?0:tot-guias-(parc||0);
  return {impresilk:imp==null?null:imp/100,universo:uni==null?null:uni/100,guias:guias/100,resto:resto/100,total:(guias+resto)/100,darf:darf==null?null:darf/100,temGuia:imp!=null||uni!=null||resto!==0};
 }
 return {REGRAS,LINHAS,FIXAS,classificar,apurar,dasDaGuia,ehMarketing};
})();

/* Código da conta no Mubisys. O painel guarda a numeração ANTIGA do plano (a da
   planilha de Dez/2025 a Jul/2026) para a série histórica continuar comparável; o
   robô (scripts/erp_mes.py, traduzir_plano) converte a numeração nova do Mubisys
   trocando prefixos. Aqui se faz a volta: gera os candidatos e só aceita os que a
   própria tradução de ida leva de volta ao mesmo código. As três tabelas são cópia
   das do robô (o teste tests/codigos-mubisys.test.mjs confere que não divergem). */
var CodigosMubisys=(()=>{
 const DE_PARA_PLANO_NOVO=[['2.13.5','2.13.6'],['2.13.3','2.14.3.5'],['2.13.4','2.16'],['2.13.2','2.13.7.1'],['2.13.1','2.13.7.1'],['2.11','2.14'],['2.10','2.13'],['2.9','2.12'],['2.8','2.11'],['2.7','2.8'],['2.6','2.7'],['2.5','2.6'],['2.4','2.5'],['2.3','2.4']];
 const DE_PARA_SUBCONTA=[['2.1.12.1.4','2.1.15.4'],['2.1.12.1.5','2.1.15.5'],['2.2.4.5.1','2.2.5.5.1'],['2.2.7.2.1','2.3.2.1'],['2.1.11.1','2.1.12.1'],['2.1.11.2','2.1.12.2'],['2.1.11.3','2.1.11.1'],['2.1.11.4','2.1.16'],['2.1.11.6','2.1.11.4'],['2.1.11.7','2.1.19'],['2.1.15.1','2.1.18'],['2.1.18.1','2.9.1'],['2.1.18.2','2.9.2'],['2.13.4.1','2.16.3'],['2.2.7.1','2.3.1'],['2.8.1.1','2.10.1.1'],['2.8.1.2','2.10.1.2'],['2.8.1.3','2.10.1.3'],['2.8.1.5','2.10.1.5'],['2.8.9.1','2.11.1'],['2.8.9.3','2.11.3'],['2.8.9.4','2.11.4'],['2.1.11','2.1.13'],['2.1.12','2.1.14'],['2.1.14','2.2.2'],['2.2.2','2.2.3'],['2.2.5','2.2.6'],['2.2.6','2.2.7'],['2.8.2','2.10.2'],['2.8.3','2.10.3'],['2.8.4','2.10.4'],['2.8.7','2.10.7']];
 const DE_PARA_FIXAS=[['2.4.1','2.5.1'],['2.4.3','2.5.3']];
 const REGRAS=[...DE_PARA_SUBCONTA,...DE_PARA_FIXAS,...DE_PARA_PLANO_NOVO],PRIMEIRO_CODIGO=51;
 // Espelho de scripts/erp_mes.py, com paridade verificada em codigos-mubisys.test.mjs.
 // Na revisão do plano, números antigos passaram a identificar outras contas.
 // A tradução inversa sem nome continua usando a tabela histórica.
 const ROTAS_REV5={
  '2.1.11':['Uniformes da equipe','2.1.13'],
  '2.1.12.1':['FGTS mensal','2.1.14.1'],
  '2.1.12.2':['Empréstimos de trabalhadores','2.1.14.2'],
  '2.1.12.3':['FGTS rescisório','2.1.14.3'],
  '2.1.13':['INSS da folha','2.1.27'],
  '2.1.15.1':['Padaria e lanches da equipe','2.1.18'],
  '2.1.18':['Divulgação de vagas','2.1.28'],
  '2.1.23':['Comissão comercial','2.1.23'],
  '2.3.1.1':['DAS parcelado · Impresilk','2.4.1.1'],
  '2.3.1.2':['DAS da Impresilk','2.4.1.2'],
  '2.3.1.3':['DAS da Universo','2.4.1.3'],
  '2.3.3.1':['DARF · Impresilk','2.4.3.1'],
  '2.3.3.2':['DARF da Universo','2.4.3.2'],
  '2.3.7':['ISSQN por competência','2.4.8'],
  '2.6.2.11':['Combustível da frota · a ratear','2.7.2.11'],
  '2.8.1.4':['Materiais de apoio à viagem','2.10.1.4'],
  '2.9.6.3':['Outros insumos de pintura','2.12.6.3'],
  '2.9.6.5':['Verniz','2.12.6.6'],
  '2.1.14':['Adicionais e serviços da equipe','2.1.26'],
  '2.1.14.1':['Diárias de trabalho','2.1.26.1'],
  '2.1.14.2':['Empreitas da equipe interna','2.1.26.2'],
  '2.1.14.3':['Limpeza pela equipe','2.1.26.3'],
  '2.1.14.4':['Horas extras','2.1.26.4'],
  '2.1.14.5':['Comissão interna','2.1.26.5'],
  '2.1.14.6':['Bônus','2.1.26.6'],
  '2.1.14.7':['Incentivo por viagem a serviço','2.1.26.7'],
  '2.2.2':['Material de escritório','2.2.3'],
  '2.2.3':['Serviços avulsos de associações comerciais','2.2.9'],
  '2.2.5':['Manutenção predial','2.2.10'],
  '2.2.5.1':['Manutenção de câmeras','2.2.10.1'],
  '2.2.5.2':['Manutenção da rede de telefonia','2.2.10.2'],
  '2.2.5.3':['Manutenção elétrica predial','2.2.10.3'],
  '2.2.5.4':['Manutenção hidráulica predial','2.2.10.4'],
  '2.2.5.5':['Manutenção de ar-condicionado','2.2.10.5'],
  '2.2.5.6':['Manutenção da estrutura predial','2.2.10.6'],
  '2.2.5.7':['Manutenção de extintores','2.2.10.7'],
  '2.2.6':['Devoluções e reembolsos a clientes','2.2.6'],
  '2.2.7':['Mensalidades de associações','2.2.7'],
  '2.10.1':['Tarifas de cobrança por boleto','2.13.1'],
  '2.10.2':['Outras tarifas bancárias','2.13.2'],
  '2.10.3':['Tarifas de manutenção de contas bancárias','2.13.3'],
  '2.10.4':['Juros de antecipação de recebíveis','2.13.4'],
  '2.10.5':['Juros de cartão de crédito','2.13.5'],
  '2.10.6':['IOF em extrato bancário','2.13.9'],
  '2.10.7':['Pagamento de fatura de cartão','2.99.1'],
  '2.10.8':['Juros de empréstimos e financiamentos','2.13.10'],
  '2.13.1':['Investimentos','2.16'],
  '2.13.1.1':['Investimentos','2.16.1'],
  '2.13.2':['Credinor','2.17.1'],
  '2.13.2.1':['Pronampe','2.17.1.1'],
  '2.13.2.2':['Veicular','2.13.7.1.2.1'],
  '2.13.3':['Banco do Nordeste','2.17.4'],
  '2.13.3.1':['Parcelas de financiamento de máquinas','2.13.7.1.1'],
  '2.13.3.2':['Financiamento de veículo','2.13.7.1.2'],
  '2.13.3.3':['Parcelas de crédito para capital de giro','2.13.7.1.3'],
  '2.13.4':['Empréstimos com terceiros','2.17.2'],
  '2.12':['Publicidade, comunicação e eventos','2.15'],
  '2.12.1':['Produção de conteúdo para redes sociais','2.15.1'],
  '2.12.2':['Panfletos','2.15.2'],
  '2.12.3':['Publicidade em rádio','2.15.3'],
  '2.12.4':['Serviços de agência publicitária','2.15.4'],
  '2.12.5':['Produção de vídeo publicitário','2.15.5'],
  '2.12.6':['Fotografia publicitária','2.15.6'],
  '2.12.7':['Meta','2.15.7'],
  '2.12.8':['Google','2.15.8'],
  '2.12.9':['Desenvolvimento de peças publicitárias','2.15.9'],
  '2.12.10':['Eventos promocionais','2.15.10'],
  '2.12.11':['Patrocínios','2.15.11'],
  '2.12.12':['Veiculação em outdoor','2.15.12'],
  '2.12.13':['Doações','2.15.13'],
 };
 const normalizarNome=nome=>String(nome||'').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
 function traduzir(c,nome=''){
  c=String(c);
  if(!c.startsWith('2.'))return c;
  if(c==='2.10.2'&&normalizarNome(nome)==='jurosmultaseoutrastarifasbancarias')return '2.13.2';
  const par=ROTAS_REV5[c];
  if(par&&normalizarNome(nome)===normalizarNome(par[0]))return par[1];
  for(const [novo,canon] of REGRAS)if(c===novo||c.startsWith(novo+'.'))return canon+c.slice(novo.length);
  return c;
 }
 const prefixo=(c,p)=>c===p||c.startsWith(p+'.');
 // Volta: candidatos das regras cujo destino casa com o código; vale o que a ida
 // devolve igual. Regra de folha que tem o código EXATO como destino é a resposta
 // (ex.: 2.16.3 ← 2.13.4.1); abaixo dela, as duas leituras possíveis aparecem.
 function candidatos(code){
  const validos=[];for(const [novo,canon] of REGRAS)if(prefixo(code,canon)){const n=novo+code.slice(canon.length);if(traduzir(n)===code)validos.push({n,exato:canon===code});}
  if(!validos.length)return traduzir(code)===code?[code]:[];
  const exatos=validos.filter(x=>x.exato);return [...new Set((exatos.length?exatos:validos).map(x=>x.n))].sort();
 }
 // Conta separada pelo robô por mudança de nome (algum nível 51 em diante): a
 // pendência do mês diz de qual conta veio. Filha de renomeada herda a origem da mãe.
 function origemRenomeada(code,reg){
  const pend=c=>(reg?.pendencias||[]).find(x=>x?.tipo==='conta-renomeada-no-erp'&&x.conta===c);
  const partes=code.split('.');
  for(let i=partes.length;i>1;i--){const anc=partes.slice(0,i).join('.'),m=String(pend(anc)?.texto||'').match(/a conta (\d+(?:\.\d+)*) aparece/);if(m)return m[1]+code.slice(anc.length);}
  return null;
 }
 const ROBO={'2.99':'criada pelo robô (fatura sem detalhamento)','1.1.98':'criada pelo robô (recebido sem O.S. completa)','1.1.99':'criada pelo robô (produto sem classificação)'};
 const NORDESTE='2.13.7.1';
 // A origem de um pagamento conciliado é mais precisa que a tradução histórica.
 function origensObservadas(code,reg){
  const nivelGrupo=code.includes('.')&&code.split('.').length===2;
  const origens=new Set();
  for(const e of reg?.eventos||[]){
   const d=String(e?.contaGerencial||''),m=String(e?.contaOrigem||'');
   if(!/^[12](\.\d+)*$/.test(m))continue;
   if(d===code)origens.add(m);
   else if(nivelGrupo&&prefixo(d,code))origens.add(m.split('.').slice(0,2).join('.'));
  }
  const resumo=reg?.trilhaClassificacao?.origensPorConta;
  if(!reg?.eventos?.length&&resumo&&code.startsWith('2.')){
   for(const [d,lista] of Object.entries(resumo)){
    if(!Array.isArray(lista)||!(d===code||nivelGrupo&&prefixo(d,code)))continue;
    for(const m of lista)if(typeof m==='string'&&/^2(\.\d+)+$/.test(m))
     origens.add(d===code?m:m.split('.').slice(0,2).join('.'));
   }
  }
  return [...origens].sort((a,b)=>a.localeCompare(b,'pt-BR',{numeric:true}));
 }
 // Resultado: {tipo, codigos, texto}. tipo: igual | traduzido | varios | os | robo | renomeada | dividida | sem-codigo.
 function noMubisys(code,reg=null){
  code=String(code||'');
  if(!/^\d+(\.\d+)*$/.test(code))return {tipo:'sem-codigo',codigos:[],texto:''};
  if(ROBO[code])return {tipo:'robo',codigos:[],texto:ROBO[code]};
  const partes=code.split('.'),temNovo=partes.slice(1).some(x=>Number(x)>=PRIMEIRO_CODIGO);
  // vendas: produto sem código próprio ganha 51 em diante, a partir da O.S.
  if(code.startsWith('1.')&&temNovo)return {tipo:'os',codigos:[],texto:'criada pela O.S.'};
  const observados=origensObservadas(code,reg);
  if(observados.length)return {
   tipo:observados.length>1?'varios':observados[0]===code?'igual':'traduzido',
   codigos:observados,
   texto:`Mubisys ${observados.join(' ou ')}`
  };
  if(['caixa-rev5-1','caixa-rev5-2'].includes(reg?.trilhaClassificacao?.versao)&&code.startsWith('2.'))
   return {tipo:'sem-codigo',codigos:[],texto:'Origem sem vínculo confirmado neste mês'};
  if(code.startsWith('2.')&&temNovo){
   const origem=origemRenomeada(code,reg),cs=origem?candidatos(origem):[];
   return {tipo:'renomeada',codigos:cs,texto:cs.length?`renomeada; no Mubisys ${cs.join(' ou ')}`:'renomeada pelo robô: conferir no Mubisys'};
  }
  // Nordeste: o Mubisys tem 2.13.1 e 2.13.2; o robô separa pela descrição em .1/.2/.3.
  if(prefixo(code,NORDESTE)&&code!==NORDESTE)return {tipo:'dividida',codigos:['2.13.1','2.13.2'],texto:'Mubisys 2.13.1 ou 2.13.2 (separado pela descrição)'};
  // 2.13.7 soma as parcelas do Nordeste (2.13.1/2.13.2); o que fica direto nela vem do 2.10.7.
  if(code==='2.13.7')return {tipo:'varios',codigos:['2.10.7','2.13.1','2.13.2'],texto:'Mubisys 2.13.1 ou 2.13.2 (Nordeste) ou 2.10.7'};
  const cs=candidatos(code);
  if(!cs.length)return {tipo:'sem-codigo',codigos:[],texto:'conferir no Mubisys'};
  return {tipo:cs.length>1?'varios':cs[0]===code?'igual':'traduzido',codigos:cs,texto:`Mubisys ${cs.join(' ou ')}`};
 }
 // Rótulo curto para pôr ao lado do código do painel (vazio quando é o mesmo).
 function rotulo(code,reg=null){const r=noMubisys(code,reg);return r.tipo==='igual'?'':r.texto;}
 return {traduzir,candidatos,noMubisys,rotulo,DE_PARA_PLANO_NOVO,DE_PARA_SUBCONTA,DE_PARA_FIXAS,ROTAS_REV5};
})();
