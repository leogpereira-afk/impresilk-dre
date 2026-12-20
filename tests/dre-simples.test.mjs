// DRE Simples (Fase 3): classificação das contas, apuração que fecha com o caixa,
// margens sobre as vendas, DAS da guia por competência e a tela nas duas bases.
import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';import {test} from 'node:test';
const ler=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
const cel=(code,name,value)=>({code,name,value});
const q=ate=>({ate,estado:'aguardando-conferencia',regra:'caixa-v2',escopo:'compõe DRE'});
// Set completo: vendas 10.000; DAS 600 (+ parcelamento 300); devolução 50; variáveis 4.100 (materiais 3.000
// com 200 sem subconta, frete 500, comissão 500 e ICMS/DIFAL das compras 100); fixas 2.820; financeiro +20 −80;
// retiradas 1.000; máquina comprada 700; empréstimo pago 900 (+ 300 parcelamento); empréstimo recebido 2.000.
const SET=[cel('1','Receitas',12020),cel('1.1','Comunicação Visual',8000),cel('1.1.1','Produtos',8000),cel('1.2','Portas/Painéis',2000),cel('1.3','Rendimentos',20),cel('1.3.2','Juros',20),cel('1.4','Empréstimos',2000),cel('1.4.2','Pessoal',2000),
 cel('2','Despesas',10550),cel('2.1','Despesas Funcionários',2000),cel('2.1.4','Salário',1500),cel('2.1.12','Comissão Interna',500),cel('2.2','Despesas Administrativas',250),cel('2.2.1','Material de Escritório',200),cel('2.2.6','Devolução Cliente',50),
 cel('2.4','Despesas Impostos',1000),cel('2.4.1','DAS',900),cel('2.4.1.1','Parcelamento Impresilk',300),cel('2.4.1.2','Impresilk',500),cel('2.4.1.3','Universo',100),cel('2.4.2','ICMS',100),
 cel('2.5','Despesas Fixas',800),cel('2.5.2','Aluguel lote',800),cel('2.6','Despesas Máquinas/Equipamentos',700),cel('2.6.1','Aquisição',700),cel('2.11','Terceirização de Serviços',500),cel('2.11.4','Frete',500),
 cel('2.12','Materiais e Insumos',3000),cel('2.12.1','Impressão',2800),cel('2.13','Despesas Bancárias',980),cel('2.13.1','Tarifa de boletos',80),cel('2.13.7','Empréstimos Bancários',900),cel('2.14','Despesas Societárias',1000),cel('2.14.2','Retiradas Leonardo',1000),cel('2.15','Despesas Publicitárias',320),cel('2.15.7','Meta',320)];
const troca=(cells,mudancas,extras=[])=>[...cells.map(c=>c.code in mudancas?{...c,value:mudancas[c.code]}:{...c}),...extras];
// Ago: aluguel 1.000 (as fixas caem R$ 200 em Set, o resultado sobe R$ 200)
const AGO=troca(SET,{'2':10750,'2.5':1000,'2.5.2':1000});
const reg=(label,ate,cells,extra={})=>({id:label.replace('/','_'),label,company:'Impresilk + Universo',basis:'Caixa gerencial',origem:'erp',qualidade:q(ate),cells,...extra});
const REGISTROS=[reg('Ago/2026','2026-08-31',AGO),reg('Set/2026','2026-09-30',SET),
 reg('Out/2026','2026-10-08',[cel('1','Receitas',3000),cel('1.1','Comunicação Visual',3000),cel('2','Despesas',700),cel('2.4','Despesas Impostos',700),cel('2.4.1','DAS',700),cel('2.4.1.2','Impresilk',580),cel('2.4.1.3','Universo',120)])];
function context({periodo='Set/2026',cfg={},registros=REGISTROS,comparar=''}={}){
 const els={},campo={value:'',focus(){}};const doc={addEventListener(){},getElementById:id=>els[id]||(els[id]={onclick:null,elements:{namedItem:()=>campo}}),querySelector:()=>null,querySelectorAll:()=>[]};
 const c={structuredClone,document:doc,localStorage:{getItem:()=>null,setItem(){}},navigator:{onLine:true},location:{hash:''},URLSearchParams,crypto:{randomUUID:()=>'r'},confirm:()=>{c.confirmou=(c.confirmou||0)+1;return false;}};
 vm.createContext(c);
 for(const f of ['financeiro.js','graficos.js','dre-modelo.js','demonstrativos.js','glossario.js','cfo-modelo.js','cfo.js','app.js','gestao.js','pdf-cfo.js'])vm.runInContext(ler(f),c,{filename:f});
 c.run=s=>vm.runInContext(s,c);c.set=(k,v)=>{c.__v=v;c.run(`${k}=__v`);};c.json=s=>JSON.parse(c.run(`JSON.stringify(${s})`));c.els=els;c.campo=campo;
 c.set('state.records',structuredClone(registros));c.set('state.cfg',structuredClone(cfg));c.set('state.periodo',periodo);c.set('state.comparar',comparar);c.set('state.permissoes',{leitura:true,edicao:true,admin:true});
 c.run("dreUI.base='caixa';gestaoUI.dre='mes';toast=()=>{}");return c;
}
const apurar=(c,label='Set/2026')=>c.json(`(()=>{const a=DRESimples.apurar(state.records.find(r=>r.label===${JSON.stringify(label)}));return a&&{...a,pct:undefined}})()`);
const linhaTabela=(h,nome)=>{const i=h.indexOf(`<th scope="row">${nome}</th>`);return i<0?'':h.slice(i,h.indexOf('</tr>',i));};
// só a tabela de comparação (a cascata também tem uma tabela com os mesmos nomes)
const comparacao=h=>{const i=h.indexOf('dre-comparacao');return i<0?'':h.slice(i,h.indexOf('</table>',i));};
const VALORES={produtos:20000,servicos:0,outrasVendas:0,devolucoes:0,descontos:0,tributosVendas:500,custos:8000,despesasVendas:1000,administrativas:2000,outrasDespesas:0,outrasReceitas:0,equivalencia:0,receitasFinanceiras:0,despesasFinanceiras:100,descontinuadas:0,da:0};
const comp=(label,valores=VALORES,company='Impresilk + Universo')=>({label,company,fonte:'balancete',valores,estado:'parcial'});

test('cada conta cai na linha certa pela regra mais específica; o que não é despesa fica abaixo do resultado',()=>{
 const c=context(),k=code=>c.run(`DRESimples.classificar(${JSON.stringify(code)}).linha`),conf=code=>c.run(`DRESimples.classificar(${JSON.stringify(code)}).conferir`);
 const esperado={'1.1.1':'vendas','1.2.51':'vendas','1.5.2':'vendas','1.6.2':'vendas','1.3.2':'receitasFinanceiras','1.4.2':'emprestimos','1.7':'aIdentificar',
  '2.1.4':'pessoal','2.1.12':'variaveis','2.9.2':'pessoal','2.2.1':'administrativas','2.2.6':'devolucoes','2.8.3':'administrativas','2.8.5':'variaveis',
  '2.4.1.2':'das','2.4.1.3':'das','2.4.1.51':'das','2.4.1.1':'dividas','2.4.2':'variaveis','2.4.3':'das','2.4.3.1':'das','2.4.8':'impostosVendas','2.4.5.1':'taxas','2.4.6.2':'taxas','2.4.7':'despesasFinanceiras',
  '2.5.3':'ocupacao','2.3.2':'ocupacao','2.6.9':'variaveis','2.6.3':'variaveis','2.6.1':'investimentos','2.7.2':'veiculos','2.7.1':'investimentos','2.10.1':'variaveis','2.11.4':'variaveis','2.12.1':'variaveis',
  '2.12.11':'marketing','2.12.12':'marketing','2.12.51':'variaveis','2.12.52':'variaveis',
  '2.13.1':'despesasFinanceiras','2.13.5':'despesasFinanceiras','2.13.6':'dividas','2.13.7.1.3':'dividas','2.13.7.1.1':'investimentos','2.13.7.1.2':'investimentos','2.13.52':'semDetalhamento','2.13':'semDetalhamento','2.13.8':'semDetalhamento',
  '2.14.1.1':'socios','2.14.2':'socios','2.14.3':'dividas','2.14.3.4':'investimentos','2.15.7':'marketing','2.16.3':'investimentos','2.16.51':'dividas','2.17.3':'dividas','2.18':'transferencias','2.99':'semDetalhamento','2.20':'fixasOutras','1.8':'foraOutras'};
 for(const [code,linha] of Object.entries(esperado))assert.equal(k(code),linha,code);
 assert.equal(conf('2.4.1.51'),'DAS fora das subcontas da Impresilk e da Universo');assert.equal(conf('2.16.51'),'Empréstimo de terceiros dentro de Investimentos');
 for(const x of ['2.12.11','2.12.12'])assert.equal(conf(x),'',x);
 for(const x of ['2.12.51','2.12.52'])assert.match(conf(x),/sem nome: confirme se é material ou marketing/,x);
 assert.equal(conf('2.4'),'Imposto lançado sem subconta');assert.equal(conf('2.4.5.1'),'','IPTU não acende alarme');
 assert.match(conf('2.13.8'),/Bancária fora das subcontas de tarifa e juros/,'bancária nova não vira juros sem aviso');
 assert.match(conf('2.6.51'),/Conta nova ou renomeada no ERP/);assert.match(conf('2.7.51'),/Conta nova ou renomeada no ERP/);
 assert.equal(conf('2.1.51'),'','renomeada em Funcionários continua pessoal sem alarme');
 assert.match(c.run("DRESimples.classificar('2.4.3').nota"),/DARF do PGDAS: imposto do Simples do mês/);assert.match(c.run("DRESimples.classificar('2.4.2').nota"),/compras em outros estados/);assert.match(c.run("DRESimples.classificar('2.6.4').nota"),/tintas/);assert.equal(conf('2.6.3'),'','dúvida de todo mês vai em nota');
 assert.equal(conf('2.20'),'Saída sem linha na DRE');assert.match(conf('3.1'),/fora do plano/);
});
test('apuração: subtotais, resíduo da conta mãe e percentual sobre as vendas',()=>{
 const a=apurar(context()),l=a.linhas;
 assert.equal(l.vendas,10000);assert.equal(l.das,600);assert.equal(l.impostosVendas,0,'ICMS e DIFAL são das compras: custo, não imposto da venda');assert.equal(l.devolucoes,50);assert.equal(l.receitaLiquida,9350);
 assert.equal(l.variaveis,4100,'materiais 3.000 (com 200 sem subconta) + frete 500 + comissão 500 + ICMS/DIFAL das compras 100');assert.equal(l.margemContribuicao,5250);
 assert.equal(l.fixas,2820);assert.equal(l.ebitda,2430);assert.equal(l.receitasFinanceiras,20);assert.equal(l.despesasFinanceiras,80);assert.equal(l.resultado,2370);
 assert.equal(a.margens.margemContribuicao,52.5);assert.equal(a.margens.resultado,23.7);
 const mat=a.composicao.variaveis.find(x=>x.code==='2.12');assert.deepEqual([mat.valor,mat.residuo],[200,true]);
});
test('a DRE fecha com entradas menos saídas, e cada linha da ponte entra com o sinal certo',()=>{
 const a=apurar(context()),l=a.linhas;
 assert.equal(l.socios,1000);assert.equal(l.investimentos,700);assert.equal(l.dividas,1200);assert.equal(l.emprestimos,2000);assert.equal(a.caixa,1470);assert.equal(l.variacao,1470);assert.equal(a.diferenca,0);
 const extra=troca(SET,{'1':12210,'2':11550,'2.4':1050,'2.6':820},[cel('2.7','Despesas Veículos',300),cel('2.7.2','Combustível',300),cel('2.4.5','IPTU',50),cel('2.6.9','U.V',120),cel('2.20','Nova',30),cel('1.7','A identificar',150),cel('1.8','Nova entrada',40),cel('2.18','Transferência',500)]);
 const b=apurar(context({registros:[reg('Set/2026','2026-09-30',extra)]})),m=b.linhas;
 assert.deepEqual([m.veiculos,m.taxas,m.fixasOutras],[300,50,30]);assert.equal(m.variaveis,4220,'manutenção e insumos das máquinas (tintas) acompanham a produção');assert.equal(m.fixas,3200);assert.equal(m.ebitda,1930);
 assert.deepEqual([m.aIdentificar,m.foraOutras,m.transferencias],[150,40,500]);assert.equal(b.caixa,660);assert.equal(b.diferenca,0);
 const pulo=troca(SET,{},[cel('2.13.7.1.1','Máquina financiada',400)]);
 const p=apurar(context({registros:[reg('Set/2026','2026-09-30',pulo)]}));assert.equal(p.diferenca,0,'filha sem o nível do meio desconta da avó');assert.equal(p.linhas.investimentos,1100);assert.equal(p.linhas.dividas,800);
});
test('mês sem dados é null (nunca zero); valor estranho não vira NaN; registro sem as contas raiz fecha',()=>{
 const c=context();assert.equal(c.run('DRESimples.apurar(null)'),null);assert.equal(c.run('DRESimples.apurar({cells:[]})'),null);
 c.__r={cells:[cel('1','R',null),cel('1.1','V',null),cel('2','D',null)]};assert.equal(c.run('DRESimples.apurar(__r)'),null);
 c.__r={cells:[cel('1','R',100),cel('1.1','V',100),cel('2','D','abc')]};assert.equal(c.run('DRESimples.apurar(__r).linhas.variacao'),100);assert.equal(c.run('DRESimples.apurar(__r).caixa'),100);
 c.__r={cells:[cel('1.1','V',1000),cel('1.1.1','P',1000),cel('2.1','F',400),cel('2.1.4','S',400)]};assert.equal(c.run('DRESimples.apurar(__r).caixa'),600);assert.equal(c.run('DRESimples.apurar(__r).diferenca'),0);
 const est=troca(SET,{'2':10530,'2.13':960},[cel('2.13.5','Juros cartão',-20)]);
 const a=apurar(context({registros:[reg('Set/2026','2026-09-30',est)]}));assert.equal(a.linhas.despesasFinanceiras,60);assert.equal(a.diferenca,0);
});
test('DAS da competência: tudo o que saiu no DAS menos o parcelamento, com o resto à vista',()=>{
 const c=context();
 assert.deepEqual(c.json('DRESimples.dasDaGuia(state.records[1])'),{impresilk:500,universo:100,guias:600,resto:0,total:600,darf:null,temGuia:true});
 c.__r={cells:[cel('2.4.1','DAS',1700),cel('2.4.1.1','Parcelamento',300),cel('2.4.1.3','Universo',200),cel('2.4.1.51','DAS Impresilk',1200)]};
 assert.deepEqual(c.json('DRESimples.dasDaGuia(__r)'),{impresilk:null,universo:200,guias:200,resto:1200,total:1400,darf:null,temGuia:true},'conta renomeada não some');
 c.__r={cells:[cel('2.4.1','DAS',1400)]};assert.deepEqual(c.json('DRESimples.dasDaGuia(__r)'),{impresilk:null,universo:null,guias:0,resto:1400,total:1400,darf:null,temGuia:true},'só o total: há DAS pago');
 c.__r={cells:[cel('2.4.1','DAS',null),cel('2.4.1.2','Impresilk',null),cel('2.4.1.3','Universo',null)]};assert.deepEqual(c.json('DRESimples.dasDaGuia(__r)'),{impresilk:null,universo:null,guias:0,resto:0,total:0,darf:null,temGuia:false});
 assert.equal(c.run('DRESimples.dasDaGuia(null)'),null);
});
test('DARF do PGDAS é imposto do Simples do mês: entra com o DAS, por empresa, no resultado e na competência',()=>{
 const cells=troca(SET,{'2':10750,'2.4':1200},[cel('2.4.3','DARF',200),cel('2.4.3.1','Impresilk',200)]);
 const c=context({registros:[reg('Ago/2026','2026-08-31',AGO),reg('Set/2026','2026-09-30',cells)]});
 const a=apurar(c);assert.equal(a.linhas.das,800,'DAS 600 + DARF 200');assert.equal(a.linhas.dividas,1200,'DARF não é dívida');assert.equal(a.diferenca,0);
 assert.deepEqual(c.json('DRESimples.dasDaGuia(state.records[1])'),{impresilk:700,universo:100,guias:800,resto:0,total:800,darf:200,temGuia:true});
 c.__r={cells:[cel('2.4.3','DARF',300),cel('2.4.3.2','Universo',300)]};assert.deepEqual(c.json('DRESimples.dasDaGuia(__r)'),{impresilk:null,universo:300,guias:300,resto:0,total:300,darf:300,temGuia:true},'só DARF também é guia do Simples');
});
test('no Simples, IRPJ e CSLL vazios valem zero fora do DAS e não deixam o mês "parcial"',()=>{
 const c=context(),v=JSON.stringify(VALORES);
 assert.equal(c.run(`DREModelo.calcular(${v}).liquido`),8400);assert.equal(c.run(`DREModelo.calcular(${v}).tributosLucro`),0,'a parcela aparece como zero, a conta fecha no CFO e no PDF');
 assert.equal(c.run(`DREModelo.calcular({...${v},tributosLucro:300}).liquido`),8100);
 assert.equal(c.run(`DREModelo.calcular(${v},{regime:'lucro'}).liquido`),null,'fora do Simples, vazio continua bloqueando');
 assert.equal(c.run(`DREModelo.pendentes(${v}).length`),0);assert.equal(c.run(`DREModelo.pendentes({...${v},custos:null}).map(x=>x.id).join()`),'custos');
 assert.match(c.run("DREModelo.linhas.find(l=>l.id==='tributosLucro').nome"),/no Simples, dentro do DAS/);
});
test('tela de caixa: cards clicáveis com a cor certa, cascata com o DAS em vermelho e percentuais sobre as vendas',()=>{
 const h=context({comparar:'Ago/2026'}).run('renderDRE()');
 const cards=[...h.matchAll(/<button type="button" class="metric metric-param" data-dre-origem><span class="label">([^<]*)<\/span><strong class="([^"]*)">([^<]*)<\/strong>/g)].map(m=>[m[1],m[2],m[3]]);
 assert.deepEqual(cards.map(x=>x[0]),['Vendas · Set/2026','Margem de contribuição','Resultado operacional (EBITDA de caixa)','Resultado do mês']);
 assert.deepEqual(cards.map(x=>x[1]),['tom-entra','tom-entra','tom-entra','tom-entra']);assert.match(cards[1][2],/R\$\s5\.250,00/);
 assert.match(h,/class="g-marca-dado g-cor-saida"[^>]*data-dica="\(−\) Simples do mês \(DAS e DARF\)\n−R\$\s600,00 · −6,0% da base"[^>]*data-tom="tom-sai"/,'D37: "−" no dinheiro; D16: uma casa fixa; C18: data-tom no degrau');
 assert.match(h,/Margem de contribuição: R\$\s5\.250,00 \(52,5%\)/);
 const prej=context({registros:[reg('Set/2026','2026-09-30',troca(SET,{'2':14750,'2.5':5000,'2.5.2':5000}))]}).run('renderDRE()');
 assert.match(prej,/<span class="label">Resultado do mês<\/span><strong class="tom-sai">/,'prejuízo em vermelho');
 assert.match(h,/data-account="2\.1\.12">Comissão Interna<\/button>[^]*?<\/th><td class="num tom-sai">R\$\s500,00<\/td><td class="num">5,0%<\/td>/,'composição sobre as vendas');
 assert.match(h,/<caption>Contas do plano por linha da DRE · Set\/2026 · % sobre as vendas<\/caption>/);assert.match(h,/A DRE inteira fecha com o caixa do ERP: entradas menos saídas de Set\/2026 = R\$\s1\.470,00/);
 assert.ok(h.indexOf('metric-param')<h.indexOf('g-cascata')&&h.indexOf('g-cascata')<h.indexOf('Comparação ·'),'cards, gráficos, depois tabelas');
 assert.match(h,/<details class="card dre-movimento"><summary><h2 class="card-titulo">Movimento de caixa · entradas e saídas<\/h2><\/summary>/,'a matriz antiga fica recolhida');
 assert.equal((h.match(/class="dre-compact"/g)||[]).length,1,'as tabelas novas não se passam pela matriz antiga');
});
test('comparação: direção certa, detalhe zerado some e a ponte aparece sem cor (empréstimo não é "bom"); a variação do caixa subindo é boa (v133)',()=>{
 const h=comparacao(context({comparar:'Ago/2026'}).run('renderDRE()'));
 // v133 (C29): sem sinal de menos na variação; a seta e "a mais"/"a menos" dizem a direção
 assert.match(linhaTabela(h,'(−) Despesas fixas'),/<span class="delta-bom">▼ R\$\s200,00 a menos<\/span>/);
 assert.match(linhaTabela(h,'(=) Resultado do mês, antes dos sócios'),/<span class="delta-bom">▲ R\$\s200,00 a mais<\/span>/);
 assert.match(linhaTabela(h,'Pessoal'),/<td class="num tom-sai">R\$\s1\.500,00<\/td>/);assert.match(linhaTabela(h,'(=) Margem de contribuição'),/<td class="num tom-entra">R\$\s5\.250,00<\/td>/);
 assert.equal(linhaTabela(h,'Veículos'),'','linha zerada nos dois meses não aparece');
 const emp=REGISTROS.map(r=>r.label!=='Ago/2026'?r:{...r,cells:troca(AGO,{'1':10020,'1.4':0,'1.4.2':0})});
 const e=comparacao(context({registros:emp,comparar:'Ago/2026'}).run('renderDRE()'));
 assert.match(linhaTabela(e,'(+) Empréstimos recebidos'),/<span class="">▲ R\$\s2\.000,00 a mais<\/span>/,'empréstimo aparece, sem cor');
 // v133 (C28, decisão do dono): variação do caixa subindo é boa em todo o app, igual ao Dashboard e aos Indicadores
 assert.match(linhaTabela(e,'(=) Variação do caixa no mês'),/<span class="delta-bom">▲/,'a variação do caixa que sobe é pintada de bom, como no Dashboard');
});
test('mês em andamento é marcado nos quatro cards, com a cor do sinal (v133), e não entra na tendência',()=>{
 const out=context({periodo:'Out/2026',comparar:'Set/2026'}).run('renderDRE()');
 assert.equal((out.match(/coletado até 08\/10 \(mês em andamento\)<\/small>/g)||[]).length,4);
 // v133 (C3, decisão do dono): o sentido é fato também no mês em andamento; só setas e comparação ficam neutras
 assert.match(out,/<span class="label">Resultado do mês<\/span><strong class="tom-entra">/,'resultado parcial positivo em azul');
 assert.match(out,/Out\/2026 contra Set\/2026 · % sobre as vendas · sem comparação: Out\/2026 tem lançamentos só até/);
 assert.match(out,/data-dica="Out\*\nparcial, fora do gráfico"/,"D11: o parcial leva * e não se passa por sem dado");assert.match(out,/<th scope="row">Out\*<\/th><td class="num">Parcial, fora do gráfico<\/td>/);assert.match(out,/sem dado ou parcial \(\*\)/);assert.match(out,/<th scope="col" class="num selected-month">Out\/2026 \*<\/th>/);
});
test('mês sem dados: cards dizem o que fazer, o ano continua visível e nada vira zero',()=>{
 const h=context({periodo:'Jul/2026'}).run('renderDRE()');
 assert.equal((h.match(/<strong class="">Não apurado<\/strong>/g)||[]).length,4);assert.match(h,/Jul\/2026 sem dados coletados\. Use “Atualizar Mubisys”/);
 assert.match(h,/A margem de contribuição está melhorando\?/);assert.match(h,/DRE Simples mês a mês · 2026/);
 const set=context().run('renderDRE()'),meses=set.slice(set.indexOf('dre-simples-meses'),set.indexOf('</table>',set.indexOf('dre-simples-meses')));
 assert.match(linhaTabela(meses,'Receita bruta de vendas'),/^<th scope="row">Receita bruta de vendas<\/th><td class="num  "><span class="muted"[^>]*>—/,'Jan sem dados é —');
 assert.equal((linhaTabela(meses,'Receita bruta de vendas').match(/<span class="muted"/g)||[]).length,10,'Jan a Jul, Nov, Dez e o acumulado: —, nunca R$ 0,00');
});
test('o mês de comparação escolhido vale, inclusive de outro ano; sem dados, avisa em vez de trocar',()=>{
 assert.match(context({comparar:'Out/2026'}).run('renderDRE()'),/Comparação · Set\/2026 contra Out\/2026/);
 assert.match(context({comparar:'Jul/2026'}).run('renderDRE()'),/Jul\/2026 sem dados coletados: escolha outro mês em “Comparação”/);
 const c=context();assert.equal(c.run("dreMesDesloca('Dez/2026',1)"),'Jan/2027');assert.equal(c.run("dreMesDesloca('Jan/2027',-1)"),'Dez/2026');assert.equal(c.run("dreMesDesloca('set/2026',1)"),'Out/2026');
 const baixo=REGISTROS.map(r=>({...r,label:r.label.toLowerCase()}));assert.match(context({periodo:'set/2026',registros:baixo}).run('renderDRE()'),/Vendas · set\/2026<\/span><strong class="tom-entra">R\$\s10\.000,00/,'rótulo em minúsculas casa o mês');
});
test('competência: DAS pago ao lado do informado, comparação de outro ano, percentuais sobre a receita bruta',()=>{
 const cfg={demonstrativosCompetencia:{versao:1,meses:{Ago_2026:comp('Ago/2026'),Jul_2026:comp('Jul/2026',{...VALORES,produtos:18000}),Ago_2025:comp('Ago/2025',{...VALORES,produtos:16000})}}};
 const c=context({periodo:'Ago/2026',cfg,comparar:'Jul/2026'});c.run("dreUI.base='competencia'");const h=c.run('renderDRE()');
 assert.match(h,/Simples da competência Ago\/2026 \(DAS e DARF\) pago em Set\/2026: R\$\s600,00 \(Impresilk R\$\s500,00 · Universo R\$\s100,00\)\. Informado em “Tributos sobre vendas”: R\$\s500,00, menor que o Simples pago \(DAS e DARF\): confira\./);
 assert.match(linhaTabela(h,'(=) Lucro / prejuízo líquido'),/R\$\s8\.400,00<\/td><td class="num">42,0%<\/td><td class="num tom-entra">R\$\s6\.400,00<\/td><td class="num">35,6%<\/td>/);
 // I7: a tendência usa a mesma base do KPI "Margem líquida" (lucro líquido ÷ receita líquida = 8.400 ÷ 19.500)
 const kpi=h.match(/<span class="label">Margem líquida<\/span><strong class="[^"]*">([^<]*)<\/strong>/)[1];assert.equal(kpi,'43,1%');assert.match(h,new RegExp(`data-dica="Ago\\n${kpi}"`));
 assert.match(h,/O lucro sobre a receita está melhorando\?<\/h3><p>Lucro líquido ÷ receita líquida, nos meses com apuração\./);assert.match(h,/Ago\/2026 contra Jul\/2026 · % sobre a receita bruta/);
 // D19: os cartões da competência no mesmo desenho da DRE de caixa (cards-controle + metric-param), clicáveis e com tom
 const kpis=h.slice(h.indexOf('<div class="cards cards-controle">'),h.indexOf('</div>',h.indexOf('<div class="cards cards-controle">')));
 assert.equal((kpis.match(/<button class="metric[^"]*" data-cfo-rubrica=/g)||[]).length,3);assert.match(kpis,/<strong class="tom-entra">/);assert.doesNotMatch(h,/finance-kpis/);
 // metric-param chega pelo 5º argumento de metricRubricaCFO (contrato com a frente dfc, cfo.js)
 if(c.run("metricRubricaCFO('liquida','x',1,'y','metric-param')").includes('metric-param'))assert.equal((kpis.match(/<button class="metric metric-param[ "]/g)||[]).length,3);
 const c2=context({periodo:'Ago/2026',cfg,comparar:'Ago/2025'});c2.run("dreUI.base='competencia'");assert.match(c2.run('renderDRE()'),/Comparação · Ago\/2026 contra Ago\/2025/);
 const outra={demonstrativosCompetencia:{versao:1,meses:{Ago_2026:comp('Ago/2026'),Jul_2026:comp('Jul/2026',VALORES,'Só Impresilk')}}};
 const c3=context({periodo:'Ago/2026',cfg:outra,comparar:'Jul/2026'});c3.run("dreUI.base='competencia'");assert.match(c3.run('renderDRE()'),/sem comparação: empresas diferentes/);
 const ren=REGISTROS.map(r=>r.label!=='Set/2026'?r:{...r,cells:troca(SET,{'2.4.1':1100,'2.4':1200,'2':10750},[cel('2.4.1.51','DAS Impresilk',200)])});
 const c4=context({periodo:'Ago/2026',cfg,registros:ren});c4.run("dreUI.base='competencia'");assert.match(c4.run('renderDRE()'),/· R\$\s200,00 no DAS e no DARF fora das subcontas, a conferir\)/);
 const ir={demonstrativosCompetencia:{versao:1,meses:{Ago_2026:comp('Ago/2026',{...VALORES,tributosLucro:300})}}};
 const c5=context({periodo:'Ago/2026',cfg:ir});c5.run("dreUI.base='competencia'");assert.match(c5.run('renderDRE()'),/\(−\) IRPJ e CSLL fora do Simples\n−R\$\s300,00/,'IRPJ informado aparece como degrau');
 const sem={demonstrativosCompetencia:{versao:1,meses:{Ago_2026:comp('Ago/2026',{...VALORES,tributosVendas:null})}}};
 const c6=context({periodo:'Ago/2026',cfg:sem});c6.run("dreUI.base='competencia'");const h6=c6.run('renderDRE()');
 assert.match(h6,/Informado em “Tributos sobre vendas”: não informado\./);assert.match(h6,/<th scope="row">\(−\) Tributos sobre vendas \(Simples e ISS fora dele\)<\/th><td class="num">Não apurado<\/td>/,'tributo vazio não vira zero na cascata');
 const set=context({periodo:'Set/2026',cfg:{demonstrativosCompetencia:{versao:1,meses:{Set_2026:comp('Set/2026')}}}});set.run("dreUI.base='competencia'");
 const hs=set.run('renderDRE()');assert.match(hs,/Simples da competência Set\/2026 \(DAS e DARF\) pago em Out\/2026: R\$\s700,00 [^.]*, até 08\/10 \(mês em andamento\)\./);assert.doesNotMatch(hs,/menor que o Simples pago/,'mês de pagamento incompleto não acusa diferença');
});
test('CMV na edição mensal só usa valores de revenda por escolha do administrador',()=>{
 const c=context(),campos={};
 c.run('dialog=(t,h)=>{__dlg={t,h}};state.permissoes.admin=false;abrirCompetencia("Set/2026","cmv")');
 assert.equal(c.run('typeof __dlg'),'undefined');
 for(const {id} of c.json('DREModelo.campos'))campos[id]={value:'',focus(){this.foco=true;}};
 c.els.competenciaForm={elements:{namedItem:id=>campos[id]}};
 c.run('state.permissoes.admin=true;abrirCompetencia("Set/2026","cmv")');
 assert.match(c.run('__dlg.h'),/name="cmv" type="text" inputmode="decimal" value=""/);
 assert.equal(campos.cmv.foco,true);
 const {cmvInicial,cmvCompras,cmvFinal,competenciaUsarCMV,cmvResultado,competenciaZeros}=c.els;
 cmvInicial.value='1.100,05';cmvCompras.value='20,01';cmvCompras.oninput();
 assert.equal(competenciaUsarCMV.disabled,true);
 cmvFinal.value='2.000,00';cmvFinal.oninput();assert.equal(competenciaUsarCMV.disabled,true);assert.match(cmvResultado.textContent,/estoque final/i);
 cmvFinal.value='R$';cmvFinal.oninput();assert.equal(competenciaUsarCMV.disabled,true);
 cmvFinal.value='100,02';cmvFinal.oninput();assert.equal(competenciaUsarCMV.disabled,false);
 assert.equal(campos.cmv.value,'');
 competenciaUsarCMV.onclick();assert.equal(campos.cmv.value,'1.020,04');assert.equal(campos.custos.value,'');
 cmvFinal.value='0';competenciaUsarCMV.onclick();assert.equal(c.confirmou,1);assert.equal(campos.cmv.value,'1.020,04');
 competenciaZeros.onclick();assert.equal(campos.custos.value,'');assert.equal(campos.produtos.value,'0,00');
 campos.cmv.value='';competenciaZeros.onclick();assert.equal(campos.cmv.value,'');
});
test('formulário da competência: oferece o DAS pago só com o mês fechado, e não apaga o que foi digitado',()=>{
 const abrir=(label,registros=REGISTROS)=>{const c=context({periodo:label,registros});c.run('dialog=(t,h)=>{__dlg={t,h}}');c.run(`abrirCompetencia(${JSON.stringify(label)})`);return c;};
 const c=abrir('Ago/2026'),h=c.run('__dlg.h');
 assert.match(h,/Simples da competência Ago\/2026 \(DAS e DARF\) pago em Set\/2026: R\$\s600,00[^<]*<button type="button" id="competenciaUsarDAS">Usar em “Tributos sobre vendas”<\/button>/);
 assert.match(h,/<input name="tributosVendas" type="text" inputmode="decimal" value=""/,'nada é preenchido sem a pessoa pedir');
 c.els.competenciaUsarDAS.onclick();assert.equal(c.campo.value,'600,00');
 c.campo.value='1.100,00';c.els.competenciaUsarDAS.onclick();assert.equal(c.confirmou,1,'pede confirmação antes de trocar');assert.equal(c.campo.value,'1.100,00','sem confirmação, o valor digitado fica');
 const parcial=abrir('Set/2026').run('__dlg.h');assert.doesNotMatch(parcial,/competenciaUsarDAS/,'mês de pagamento em andamento não oferece o botão');assert.match(parcial,/até 08\/10 \(mês em andamento\)/);
 const neg=abrir('Ago/2026',REGISTROS.map(r=>r.label!=='Set/2026'?r:{...r,cells:troca(SET,{'2.4.1.2':-50,'2.4.1.3':0,'2.4.1':250,'2.4':350})})).run('__dlg.h');assert.doesNotMatch(neg,/competenciaUsarDAS/,'estorno não vira sugestão');
 const total=abrir('Ago/2026',REGISTROS.map(r=>r.label!=='Set/2026'?r:{...r,cells:[cel('1','R',100),cel('2','D',1400),cel('2.4','Impostos',1400),cel('2.4.1','DAS',1400)]})).run('__dlg.h');
 assert.match(total,/pago em Set\/2026: R\$\s1\.400,00 \(Impresilk sem guia · Universo sem guia · R\$\s1\.400,00 no DAS e no DARF fora das subcontas, a conferir\)/);assert.match(total,/competenciaUsarDAS/);
});
function editorCompetencia(cfg={}){
 const c=context({cfg}),els=c.els;
 c.run("state.D={};dreUI.base='competencia';dialog=(t,h)=>{__dlg={t,h}};render=()=>{};cfgConfirmada=()=>{}");
 c.window={};
 c.FormData=class {constructor(form){this.form=form;}get(id){return this.form.elements.namedItem(id).value;}};
 const campos=Object.fromEntries([...c.json('DREModelo.campos').map(x=>x.id),'company','fonte','notas'].map(id=>[id,{value:'',focus(){this.foco=true;}}]));
 els.competenciaForm={elements:{namedItem:id=>campos[id]}};
 els.detailDialog={open:true,close(){this.open=false;}};
 els.detailContent={contains:()=>true};
 const enviar=()=>els.competenciaForm.onsubmit({preventDefault(){},target:els.competenciaForm});
 const confirmar=()=>{const target=els.competenciaConfirmar;target.checked=true;target.onchange({target});};
 return {c,els,campos,enviar,confirmar};
}
test('troca do mês na janela redesenha a apuração e o botão abre o mês exibido',()=>{
 const {c,els}=editorCompetencia();
 c.run("state.anoTodo=true;state.comparar='Fev/2027';wireDRE()");
 Object.assign(els.drePeriodo,{validity:{valid:true},value:'2027-02'});
 els.drePeriodo.onchange({target:els.drePeriodo});
 assert.match(c.run('__dlg.h'),/Preencher Fev\/2027/);
 assert.equal(c.run('state.anoTodo'),false);
 assert.equal(c.run('state.comparar'),'');
 els.editarCompetencia.onclick();
 assert.equal(c.run('__dlg.t'),'Competência · Fev/2027');
});
test('competência só pré-preenche por solicitação em mês novo e preserva a versão salva',()=>{
 const {c}=editorCompetencia();
 c.sugestao={valores:{produtos:1250.44},fonte:'Relatório <OS>',notas:'Revisar essas vendas'};
 c.run('abrirCompetencia("Set/2026")');
 assert.match(c.run('__dlg.h'),/name="company" value="Impresilk \+ Universo"/);
 assert.match(c.run('__dlg.h'),/name="produtos"[^>]* value=""/);
 c.run('abrirCompetencia("Set/2026","",sugestao)');
 assert.match(c.run('__dlg.h'),/name="produtos"[^>]* value="1\.250,44"/);
 assert.match(c.run('__dlg.h'),/Relatório &lt;OS&gt;/);
 assert.match(c.run('__dlg.h'),/Revisar essas vendas/);
 assert.deepEqual(c.json('state.cfg'),{});
 c.set('state.cfg',{demonstrativosCompetencia:{meses:{Set_2026:comp('Set/2026',{produtos:700},'Entidade apurada')}}});
 c.run('abrirCompetencia("Set/2026","",sugestao)');
 assert.match(c.run('__dlg.h'),/name="produtos"[^>]* value="700,00"/);
 assert.match(c.run('__dlg.h'),/Entidade apurada/);
 assert.doesNotMatch(c.run('__dlg.h'),/Revisar essas vendas/);
});
test('competência rejeita valores malformados, revisa pendências e confirma a gravação na nuvem',async()=>{
 const {c,els,campos,enviar,confirmar}=editorCompetencia();
 const chamadas=[];
 let nuvem={};
 c.api=async(action,body)=>{
  chamadas.push(action);
  if(action==='setCfg')nuvem=structuredClone(body.cfg);
  return {ok:true,cfg:structuredClone(nuvem),atualizadoEm:'versão'};
 };
 c.run('abrirCompetencia("Set/2026")');
 campos.fonte.value='Balancete';campos.company.value='Impresilk + Universo';
 for(const invalido of ['R$','1,234','1..01','1 2','23.3,90']){
  campos.produtos.value=invalido;enviar();
  assert.match(els.competenciaErro.textContent,/Receita de produtos/);
  assert.equal(c.run('__dlg.t'),'Competência · Set/2026');
 }
 campos.produtos.value='R$ 1.234,56';campos.equivalencia.value='−R$ 1,50';
 enviar();
 assert.match(c.run('__dlg.h'),/Rubricas pendentes \(14\)/);
 assert.match(c.run('__dlg.h'),/<li>Receita de serviços<\/li>/);
 assert.doesNotMatch(c.run('__dlg.h'),/<li>IRPJ|<li>CMV/);
 await els.competenciaSalvar.onclick();assert.deepEqual(chamadas,[]);
 confirmar();await els.competenciaSalvar.onclick();
 assert.deepEqual(chamadas,['getCfg','setCfg','getCfg']);
 const salvo=c.json('state.cfg.demonstrativosCompetencia.meses.Set_2026');
 assert.equal(salvo.estado,'parcial');assert.equal(salvo.valores.produtos,1234.56);assert.equal(salvo.valores.equivalencia,-1.5);
 assert.equal(salvo.valores.servicos,null);assert.equal(els.detailDialog.open,false);
});
test('editar competência não grava com outra sessão nem confirma uma leitura divergente',async()=>{
 for(const troca of [true,false]){
  const {c,els,campos,enviar,confirmar}=editorCompetencia();
  const chamadas=[];
  c.api=async action=>{
   chamadas.push(action);
   if(troca)c.run("STORE_KEY+='-outro'");
   return {ok:true,cfg:{}};
  };
  c.run('abrirCompetencia("Set/2026")');
  campos.fonte.value='Balancete';campos.company.value='Impresilk + Universo';campos.produtos.value='1200';
  els.competenciaZeros.onclick();assert.equal(campos.tributosLucro.value,'');assert.equal(campos.tributosDiferidos.value,'');
  enviar();confirmar();await els.competenciaSalvar.onclick();
  assert.deepEqual(chamadas,troca?['getCfg']:['getCfg','setCfg','getCfg']);
  assert.deepEqual(c.json('state.cfg'),{});assert.equal(els.detailDialog.open,true);
  assert.match(els.competenciaSaveErro.textContent,troca?/sessão/:/confirmar/);
 }
});
test('planilha da base de caixa leva a DRE Simples; composição escapa nomes do ERP; apuração não se repete a cada render',()=>{
 const c=context();c.run('download=(n,t)=>{__csv=t}');c.run('exportarDRECSV()');const csv=c.run('__csv');
 assert.match(csv,/DRE Simples \(base de caixa\)/);assert.match(csv,/"\(=\) Margem de contribuição";"5250,00";"52,50%"/);
 const x=REGISTROS.map(r=>r.label!=='Set/2026'?r:{...r,cells:troca(SET,{'2':10650,'2.13':1080},[cel('2.13.52','<img src=x onerror=alert(1)>',100)])});
 const h=context({registros:x}).run('renderDRE()');assert.match(h,/· 1 a conferir<\/h2><\/summary>/);assert.doesNotMatch(h,/<img src=x/);assert.match(h,/&lt;img src=x onerror=alert\(1\)&gt;/);
 const p=context();p.run('const __a=DRESimples.apurar;__n=0;DRESimples.apurar=r=>{__n++;return __a(r)}');p.run('renderDRE()');const primeira=p.run('__n');p.run('renderDRE()');
 assert.ok(primeira<=3,'um por mês com dados, não 26');assert.equal(p.run('__n'),primeira,'o segundo render reaproveita');
});

test('conta renomeada pelo robô (51+) decide pelo nome: materiais × marketing, publicidade e retirada de sócio',()=>{
 const c=context(),k=(code,nomes)=>JSON.parse(c.run(`JSON.stringify(DRESimples.classificar(${JSON.stringify(code)},x=>(${JSON.stringify(nomes)})[x]))`));
 // Em Materiais vale o nome da própria conta, mesmo debaixo de um grupo chamado "Agência".
 assert.equal(k('2.12.51',{'2.12.51':'Agência'}).linha,'marketing');
 assert.equal(k('2.12.51.3.1',{'2.12.51':'Agência','2.12.51.3':'Chapas','2.12.51.3.1':'3mm'}).linha,'variaveis');
 for(const n of ['PVC expandido','ACM Kynar','Manta magnética','Acabamentos diversos','6mm'])assert.equal(k('2.12.52.1',{'2.12.52.1':n}).linha,'variaveis',n);
 for(const n of ['Videomaker','Patrocínios','Outdoor','Instagram','Rádio','Panfletos'])assert.equal(k('2.12.52',{'2.12.52':n}).linha,'marketing',n);
 for(const n of ['Papel outdoor','Acabamento'])assert.equal(k('2.12.53',{'2.12.53':n}).linha,'variaveis',n+' é material');
 assert.match(k('2.12.51.1',{'2.12.51.1':'2.12.51.1'}).conferir,/sem nome/,'nome igual ao código: sem nome');
 for(const [code,n] of [['2.51','Despesas Externas'],['2.51.1','Despesas de viagem'],['2.51.1','Freelancer'],['2.51.3','Gráfica rápida'],['2.51.4','Frete'],['2.51.9','Terceirização de serviços']])
  assert.deepEqual([k(code,{'2.51':'Despesas Externas',[code]:n}).linha,k(code,{'2.51':'Despesas Externas',[code]:n}).conferir],['variaveis',''],'Despesas Externas (2021) → custo variável: '+n);
 assert.equal(k('2.52',{'2.52':'Outra coisa'}).linha,'fixasOutras','nome desconhecido continua sem linha');
 assert.equal(k('2.12.51.3.1',{'2.12.51.3.1':'3mm'}).conferir,'','pelo nome: sem alarme');
 // 2.51 "Despesas Publicitárias": o grupo inteiro é marketing; outro nome segue sem linha.
 // Jul a set de 2024: o grupo "Despesas Publicitárias" trazia material de produção; só o nome de marketing fica em marketing.
 assert.equal(k('2.51.1.1.2',{'2.51':'Despesas Publicitárias','2.51.1.1.2':'Leitoso'}).linha,'variaveis');
 assert.equal(k('2.51.2.6.2',{'2.51':'Despesas Publicitárias','2.51.2.6':'2.51.2.6','2.51.2.6.2':'Kynar'}).linha,'variaveis');
 for(const [code,n] of [['2.51.1','Instagram'],['2.51.4','Agência']])assert.equal(k(code,{'2.51':'Despesas Publicitárias',[code]:n}).linha,'marketing',n);
 assert.equal(k('2.99',{'2.99':'Fatura de cartão (sem detalhamento)'}).linha,'semDetalhamento','2.99 mantém a regra própria');
 assert.equal(k('2.51',{'2.51':'Outra coisa'}).linha,'fixasOutras');
 // 2.14.51 "Distribuição Leonardo" (retirada de sócio): o grupo inteiro é sócio.
 for(const code of ['2.14.51','2.14.51.2','2.14.51.3'])assert.deepEqual([k(code,{'2.14.51':'Distribuição Leonardo','2.14.51.2':'Leonardo','2.14.51.3':'Combustível'}).linha,k(code,{'2.14.51':'Distribuição Leonardo'}).conferir],['socios',''],code);
 assert.match(k('2.14.51',{'2.14.51':'Outra conta'}).conferir,/Conta nova ou renomeada no ERP/,'sem nome de sócio: continua a conferir');
 // Na apuração, o nome vem das células do próprio mês.
 const reg={label:'Set/2026',cells:[{code:'1',name:'Receitas',value:1000},{code:'1.1',name:'CV',value:1000},{code:'2',name:'Despesas',value:300},{code:'2.12',name:'Materiais',value:300},{code:'2.12.51',name:'Agência',value:300},{code:'2.12.51.1',name:'6mm',value:200}]};
 const a=JSON.parse(c.run(`JSON.stringify(DRESimples.apurar(${JSON.stringify(reg)}).linhas)`));
 assert.deepEqual([a.variaveis,a.marketing],[200,100]);
});

test('apuração diz quanto das saídas ficou sem plano de contas (2.99)',()=>{
 const c=context();const reg={label:'Mar/2020',cells:[{code:'1',name:'Receitas',value:1000},{code:'1.1',name:'CV',value:1000},{code:'2',name:'Despesas',value:800},{code:'2.13',name:'Bancárias',value:20},{code:'2.99',name:'Fatura de cartão (sem detalhamento)',value:780}]};
 const a=JSON.parse(c.run(`JSON.stringify(DRESimples.apurar(${JSON.stringify(reg)}))`));
 assert.equal(a.semConta,780);assert.equal(Math.round(a.pctSemConta),98);
});

test('v133: cards do Ano com mês parcial pela cor do sinal, árvore do ERP com cor por valor e Δ pela direção, subtotal do grupo colorido',()=>{
 const c=context({periodo:'Out/2026'});
 const ano=c.run("dreSimplesAno('Out/2026',[dreMesCaixa('Set/2026'),dreMesCaixa('Out/2026')],1,'').cards");
 const tons=[...ano.matchAll(/<strong class="([^"]*)">/g)].map(m=>m[1]);assert.deepEqual(tons,['tom-entra','tom-entra','tom-entra','tom-entra'],'C3: o ano que inclui o mês em andamento também tem cor');
 assert.match(ano,/inclui Out\/2026 \(parcial\)/);
 const est=REGISTROS.map(r=>r.label!=='Set/2026'?r:{...r,cells:[...troca(SET,{'2':10520}),cel('2.19','Estorno de tarifa',-30),cel('2.7','Carros',0)]});
 const h=context({registros:est,comparar:'Ago/2026'}).run('contasRegistradasDRE(regAtual())');
 assert.match(h,/>Estorno de tarifa<\/button><\/th><td class="num tom-entra">/,'C13: estorno de saída é dinheiro voltando');
 assert.match(h,/data-account="2\.7">Carros<\/button><\/th><td class="num ">/,'C13: zero fica neutro na árvore');
 assert.match(h,/data-account="2\.5">Despesas Fixas \(grupo 2\.5 do Mubisys\)<\/button><\/th><td class="num tom-sai">R\$\s800,00<\/td><td class="num">[^<]*<\/td><td class="num delta-bom">▼ R\$\s200,00/,'C11: despesa que cai é boa, com ▼ e sem sinal de menos; I1: grupo com nome de linha da DRE leva a origem');
 assert.match(h,/data-account="2\.14">Despesas Societárias<\/button><\/th><td class="num tom-sai">[^<]*<\/td><td class="num">[^<]*<\/td><td class="num ">/,'sócios: Δ neutro');
 const tela=context().run('renderDRE()');
 assert.match(tela,/<th scope="rowgroup" colspan="3">\(−\) Custos variáveis pagos · <span class="tom-sai">R\$\s4\.100,00<\/span><\/th>/,'C25: subtotal do grupo com a cor da linha');
 assert.match(tela,/<th scope="rowgroup" colspan="3">Receita bruta de vendas · <span class="tom-entra">/);
});
test('v133: a conferir com "°" (o "*" fica só para mês em andamento) e linhas de tendência neutras',()=>{
 const c=context({periodo:'Set/2026'});c.run("gestaoUI.dre='ano'");
 const t=c.run('tabelaDRE(dadosDRE())');
 assert.doesNotMatch(t,/marca-conferir[^>]*>\*</);
 const regs=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set'].map((m,i)=>reg(m+'/2026','2026-'+String(i+1).padStart(2,'0')+'-'+['31','28','31','30','31','30','31','31','30'][i],SET));
 const t2=context({registros:regs}).run('tabelaDRE(dadosDRE())');
 assert.match(t2,/ · mês sem rótulo = Aguardando conferência/,'I14: ° fica só para cobertura a conferir');assert.doesNotMatch(t2,/marca-conferir/);assert.match(t2,/<small class="sr-only">Aguardando conferência<\/small>/);
 const t3=context({registros:regs.map(r=>({...r,qualidade:{...r.qualidade,estado:'cobertura-nao-validada'}}))}).run('tabelaDRE(dadosDRE())');
 assert.match(t3,/<b class="marca-conferir">°<\/b> = Cobertura a conferir/);assert.match(t3,/<b class="marca-conferir" title="Cobertura a conferir">°<\/b>/);
 const h=context().run('renderDRE()');assert.match(h,/g-linha-area[\s\S]*?g-area-preenchida g-cor-resultado/,'C12: margem de contribuição pode ser negativa: série neutra');assert.doesNotMatch(h,/g-area-preenchida g-cor-marca/);
});
test('v133 (I1): grupo do Mubisys com o nome de uma linha da DRE Simples ganha a origem; os demais ficam como no ERP',()=>{
 const c=context();
 const nomes=c.json("F.composicao(state.records.find(r=>r.label==='Set/2026'),'2').itens.map(x=>x.name)");
 assert.ok(nomes.includes('Despesas Fixas (grupo 2.5 do Mubisys)'));assert.ok(nomes.includes('Materiais e Insumos'));assert.ok(nomes.includes('Despesas Funcionários'));
 assert.equal(c.json("F.composicao(state.records.find(r=>r.label==='Set/2026'),'2.5').itens.map(x=>x.name)").join(),'Aluguel lote','subconta não muda');
});

// v135
test('DRE Simples mês a mês: região com nome, valores sem "R$" e a célula leva à composição da linha (D14, N10, N11)',()=>{
 const c=context(),h=c.run("dreMesesSimples('Ago/2026',dreMesesDoAno('Ago/2026').map(dreMesCaixa))");
 assert.match(h,/<div class="table-scroll" role="region" tabindex="0" aria-label="DRE Simples mês a mês">/);
 assert.match(h,/<caption>Base de caixa · R\$ ·/,'a legenda continua dizendo R$');
 const corpo=h.slice(h.indexOf('<tbody>'),h.indexOf('</tbody>'));assert.doesNotMatch(corpo,/R\$/,'sem "R$" em cada célula: o Acumulado cabe a 1440 sem cobrir o mês');
 const vendas=linhaTabela(h,'Receita bruta de vendas');
 assert.match(vendas,/<button type="button" class="cfo-value" data-dre-ir="vendas" data-periodo="Ago\/2026" aria-label="Receita bruta de vendas em Ago\/2026: 10\.000,00\. Ver as contas">10\.000,00<\/button>/);
 assert.match(vendas,/data-dre-ir="vendas" data-periodo="Set\/2026"[^>]*>10\.000,00<\/button>/,'cada mês com dados leva ao próprio mês');
 assert.match(linhaTabela(h,'(−) Simples do mês (DAS e DARF)'),/>−?600,00<\/button>|>-600,00<\/button>/,'saída sem "R$" e com o sinal colado ao número');
 assert.match(linhaTabela(h,'Receita bruta de vendas'),/<span class="muted"[^>]*>—/,'mês sem dados continua —, sem botão');
 assert.doesNotMatch(linhaTabela(h,'Veículos'),/data-dre-ir/,'linha sem contas não vira botão');
 assert.match(c.run('renderDRE()'),/<tbody data-dre-linha="vendas"><tr class="dre-composicao-grupo">/,'a composição marca o corpo de cada linha');
 // o clique vai ao mês (desligando o Ano) e abre "De onde vem cada linha" na linha clicada
 const btn={dataset:{dreIr:'vendas',periodo:'Jul/2026'}},alvo={rolou:0,scrollIntoView(){this.rolou++;}},det={open:false,querySelector:s=>s==='tbody[data-dre-linha="vendas"]'?alvo:null};
 c.document.querySelectorAll=s=>s==='[data-dre-ir]'?[btn]:[];c.document.querySelector=s=>s==='.dre-composicao'?det:null;
 c.requestAnimationFrame=f=>f();c.CSS={escape:s=>s};c.run("var __ida=[];selecionarPeriodo=l=>__ida.push(l);");
 c.run('wireDRE()');btn.onclick();
 assert.deepEqual(c.json('__ida'),['Jul/2026']);assert.equal(det.open,true);assert.equal(alvo.rolou,1);
});
test('Ano: a nota diz "somado" e o mês em andamento (I16); percentuais e p.p. com uma casa, sem "-0" (D16)',()=>{
 const c=context(),r=c.run("(()=>{const ms=dreMesesDoAno('Out/2026').map(dreMesCaixa);return dreSimplesAno('Out/2026',ms,9,'').resto;})()");
 assert.match(r,/2026 somado de janeiro a Out, com Out\/2026 em andamento\. As contas de cada linha são por mês: escolha um mês na barra para vê-las\./);assert.doesNotMatch(r,/inteiro, de janeiro|inteiro: de janeiro/);
 assert.equal(c.run('drePct(15.87)'),'15,9%');assert.equal(c.run('drePct(61)'),'61,0%');assert.equal(c.run('drePct(-0.04)'),'0,0%');
 assert.equal(c.run('valorDRE(15.87,true)'),'15,9%');assert.equal(c.run('valorDRE(-0.01,true)'),'0,0%');
 const h=comparacao(context({comparar:'Ago/2026'}).run('renderDRE()'));assert.doesNotMatch(h,/-0 p\.p\.|>0 p\.p\.|-0,0/);assert.match(h,/\d,\d p\.p\.|0,0 p\.p\./);
});
