/* Aceite navegável com dados fictícios; toda rede externa é bloqueada. */
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {criarServidor} from './visual/fixture.mjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url)),OUT=path.resolve(process.env.DRE_EVIDENCIAS||'../dre-evidencias');
await fs.mkdir(OUT,{recursive:true});
const types={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname;const target=path.resolve(ROOT,'.'+decodeURIComponent(p==='/'?'/index.html':p));if(!target.startsWith(ROOT)){res.writeHead(403).end();return;}const data=await fs.readFile(target);res.writeHead(200,{'content-type':types[path.extname(target)]||'application/octet-stream'}).end(data);}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(8793,'127.0.0.1',r));process.env.DRE_URL='http://127.0.0.1:8793/';
process.env.PLAYWRIGHT ||= process.platform==='win32'?new URL('../../browser-tools/node_modules/playwright/index.mjs',import.meta.url).href:'playwright';
if(process.platform==='win32')process.env.CHROME ||= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const {lancar,contexto,estabilizar}=await import('./visual/base.mjs');
const browser=await lancar(),report={ficticio:true,redeExternaBloqueada:true,resultados:[],erros:[]};
async function navegar(page,view){const b=page.locator(`#viewTabs [data-view="${view}"]`);if(!await b.isVisible())await page.locator('#menuToggle').click();await b.click();await estabilizar(page);assert.equal(await page.evaluate(()=>state.view),view);}
async function baixar(page,tipo,nome){const pending=page.waitForEvent('download');await page.locator(`[data-a-export="${tipo}"]`).click();const dl=await pending,target=path.join(OUT,nome+'.'+tipo);await dl.saveAs(target);const data=await fs.readFile(target);assert.ok(data.length>100);if(tipo==='pdf')assert.equal(data.subarray(0,4).toString(),'%PDF');return data;}
async function verificarTitulos(page,tabelas=['.a-anual','.av-periodo']){
  const titulos=[/1\.0\s*\(\+\)\s*RECEITA\s+BRUTA/,/2\.0\s*\(−\)\s*DEDUÇÕES\s+DA\s+RECEITA/,/3\.0\s*\(=\)\s*RECEITA\s+OPERACIONAL\s+LÍQUIDA/];
  assert.equal(await page.locator('.a-anual thead th:not(.g-acumulado)').count(),13);
  for(const tabela of tabelas){
    const linhas=await page.locator(tabela+' tr.av-principal[data-rubrica]:visible').allInnerTexts();
    for(const [i,titulo] of titulos.entries())assert.match(linhas[i]||'',titulo,tabela);
  }
}
async function verificarTabelaAnual(page,mobile){
  const tabela=page.locator('.a-anual'),todas=page.locator('[data-a-todas]'),filtro=page.locator('[data-a-zeradas]');
  const deducoes=tabela.locator('[data-a-grupo="deducoes"]');
  const internas=tabela.locator('tr.av-interna:visible'),conta=nome=>internas.filter({hasText:nome});
  const saldos=()=>tabela.locator('tr.av-subtotal').allTextContents();
  assert.equal(await page.locator('.av-periodo').count(),0);
  await verificarTitulos(page,['.a-anual']);
  const antes=await saldos();
  assert.ok(antes.length>0);
  assert.equal(await internas.count(),0);
  assert.equal(await filtro.getAttribute('aria-pressed'),'false');
  await deducoes.click();
  assert.equal(await deducoes.getAttribute('aria-expanded'),'true');
  assert.equal(await conta('Lona front fictícia').count(),0);
  const das=conta('DAS Impresilk').locator('td');
  assert.equal(await das.count(),14);
  assert.match(await das.first().innerText(),/5\.400,00.*5,0%/s);
  assert.match(await das.nth(11).innerText(),/—/);
  await deducoes.click();
  assert.equal(await internas.count(),0);
  await todas.click();
  assert.match(await todas.innerText(),/Recolher tudo/i);
  assert.equal(await conta('Seguro fictício').count(),1);
  await filtro.click();
  assert.equal(await filtro.getAttribute('aria-pressed'),'true');
  assert.equal(await conta('Seguro fictício').count(),0);
  // O mês de referência é setembro. Uma saída exclusiva de janeiro deve continuar na tabela.
  assert.match(await conta('Rateio pontual').locator('td').first().innerText(),/25,00/);
  assert.equal(await conta('Lona front fictícia').count(),1);
  await verificarTitulos(page,['.a-anual']);
  assert.deepEqual(await saldos(),antes);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const arquivo=(mobile?'mobile':'desktop')+'-internas-anual';
  const csv=(await baixar(page,'csv',arquivo)).toString();
  assert.doesNotMatch(csv,/Seguro fictício/);
  assert.match(csv,/2\.0 \(−\) DEDUÇÕES DA RECEITA/);
  const linhas=csv.split(/\r?\n/).filter(l=>l.includes('DAS Impresilk'));
  assert.equal(linhas.length,2);
  for(const l of linhas)assert.equal(l.split(';').length,15);
  assert.match(linhas[0],/2\.4\.1\.2.*;"5400,00";/);
  assert.match(linhas[1],/;"5,0%";/);
  const pdf=(await baixar(page,'pdf',arquivo)).toString('latin1');
  assert.match(pdf,/Janeiro a junho/);
  assert.match(pdf,/Julho a dezembro/);
  assert.match(pdf,/DAS Impresilk/);
  assert.doesNotMatch(pdf,/Seguro fict/);
  await filtro.click();
  assert.equal(await conta('Seguro fictício').count(),1);
  await todas.click();
  assert.equal(await internas.count(),0);
  assert.deepEqual(await saldos(),antes);
}
async function verificarPlano(page,mobile){
  const matriz=page.locator('.av-matriz'),detalhe=page.locator('#detailContent');
  const ramo=(k,c)=>matriz.locator(`.av-plano[data-grupo="${k}"][data-codigo="${c}"]`);
  const mes=(k,c)=>ramo(k,c).locator('td').nth(8);
  const todos=page.locator('[data-a-todas]');
  const aba=modo=>page.locator(`[data-a-dre-modo="${modo}"]`).click();
  await aba('ano');await todos.click();
  const antes=await matriz.locator('.av-subtotal').allTextContents();
  for(const modo of ['ano','vertical','horizontal']){
    await aba(modo);
    assert.match(await ramo('deducoes','2.4').innerText(),/Impostos/);
    for(const [k,v] of [['deducoes','6.100,00'],['variaveis','800,00'],['dividas','1.400,00']]){
      assert.ok((await mes(k,'2.4').innerText()).includes(v),modo+' '+k);
    }
    const abrir=ramo('deducoes','2.4.1').locator('[data-a-ramo]');
    await abrir.click();
    assert.equal(await matriz.locator('[data-codigo="2.4.1.2"]').count(),0);
    assert.equal(await matriz.locator('[data-codigo="2.4.1.1"]').count(),1);
    assert.equal(await abrir.getAttribute('aria-expanded'),'false');
    assert.match(await todos.innerText(),/Expandir tudo/i);
    await todos.click();
    assert.equal(await matriz.locator('[data-codigo="2.4.1.2"]').count(),1);
    assert.equal(await matriz.locator('[data-codigo="2.99"]').count(),1);
    assert.equal(await matriz.locator('[data-rubrica="variacao"]').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  }
  await aba('ano');
  assert.deepEqual(await matriz.locator('.av-subtotal').allTextContents(),antes);
  const plano=page.locator('.a-contas');
  await ramo('variaveis','2.1').locator('td').first().locator('button').click();
  assert.equal(await detalhe.locator('[data-a-destino]').count(),2);
  assert.match(await detalhe.innerText(),/Jan\/2026/);
  await detalhe.locator('[data-a-plano]').click();
  await page.locator('#detailDialog').waitFor({state:'hidden'});
  assert.equal(await page.inputValue('#aBuscaConta'),'2.1');
  assert.match(await plano.locator('caption').innerText(),/Jan\/2026/);
  assert.equal(await plano.locator('tr[data-codigo="2.12"]').count(),0);
  assert.equal(await plano.locator('tr[data-codigo="2.1.12"]').count(),1);
  await plano.locator('[data-a-expand="2.1"]').click();
  assert.equal(await plano.locator('tr[data-codigo="2.1.12"]').count(),0);
  await plano.locator('[data-a-expand="2.1"]').click();
  const planilha=await page.evaluate(()=>JSON.stringify(ImpresilkAnalise.exportRows()));
  assert.match(planilha,/Comissões de vendas/);assert.doesNotMatch(planilha,/Materiais e insumos/);
  await plano.locator('[data-a-destino="variaveis"][data-codigo="2.1.12"]').click();
  assert.equal(await page.evaluate(()=>state.anoTodo),true);
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.aMes),'Jan/2026');
  await mes('deducoes','2.4').locator('button').click();
  assert.equal(await detalhe.locator('[data-a-destino]').count(),3);
  assert.match(await detalhe.innerText(),/8\.300,00/);
  await page.screenshot({path:path.join(OUT,(mobile?'mobile':'desktop')+'-distribuicao.png')});
  await detalhe.locator('[data-a-destino="dividas"]').click();
  await page.locator('#detailDialog').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.aChave),'dividas');
  await todos.click();
  await aba('cascata');
  const cascata=await page.evaluate(()=>ImpresilkAnalise.exportRows().map(r=>r[0]).join('|'));
  assert.match(cascata,/2.0 .−. DEDUÇÕES DA RECEITA/);assert.match(cascata,/C9 .=. VARIAÇÃO DE CAIXA/);
  await page.locator('.a-cascata [data-a-rubrica="deducoes"]').click();
  assert.match(await detalhe.locator('.av-soma-conta').filter({hasText:'Impostos'}).innerText(),/2\.4/);
  await page.locator('#detailClose').click();await page.locator('#detailDialog').waitFor({state:'hidden'});
  // O evento close dispara history.back() depois que o diálogo já ficou oculto.
  // A troca de mês seguinte precisa aguardar a saída da entrada do diálogo.
  await page.waitForFunction(()=>!history.state?.dialogo);
}
async function verificarExpansao(page,mobile){
  const todas=page.locator('#pageContent [data-a-todas]');
  const grupo=page.locator('.a-anual [data-a-grupo="deducoes"]');
  const internas=page.locator('tr.av-interna:visible');
  const das=tabela=>page.locator(tabela+' tr.av-interna[data-grupo="deducoes"]').filter({hasText:'DAS Impresilk'});
  const deducoesCSV=/^"[^"\r\n]*";"2\.0\s+\(−\)\s+DEDUÇÕES DA RECEITA";/m;
  const jan=das('.a-anual').locator('td').first(),fev=das('.a-anual').locator('td').nth(1);
  const arquivo=modo=>(mobile?'mobile':'desktop')+'-internas-'+modo;
  const resultado=page.locator('.a-anual [data-a-mes-rubrica="Jan/2026|resultado"]');
  const aba=modo=>page.locator('[data-a-dre-modo="'+modo+'"]').click();
  await aba('vertical');
  assert.equal(await todas.count(),1);
  assert.match(await todas.innerText(),/Expandir tudo/i);
  assert.equal(await internas.count(),0);
  await verificarTitulos(page);
  const total=await resultado.innerText();
  await grupo.click();
  assert.equal(await grupo.getAttribute('aria-expanded'),'true');
  assert.equal(await das('.a-anual').count(),1);
  assert.equal(await das('.av-periodo').count(),1);
  await verificarTitulos(page);
  assert.equal(await page.locator('tr.av-interna[data-grupo="vendas"]:visible').count(),0);
  // Base fictícia de janeiro de 2026. O DAS de 5.400 representa 5% da receita de 108.000.
  assert.match(await das('.a-anual').innerText(),/2\.4\.1\.2/);
  assert.match(await jan.innerText(),/5\.400,00/);
  assert.match(await jan.innerText(),/5,0%/);
  const csv=(await baixar(page,'csv',arquivo('vertical'))).toString();
  assert.match(csv,deducoesCSV);
  assert.match(csv,/DAS Impresilk/);
  assert.doesNotMatch(csv,/Lona front fictícia/);
  await das('.av-periodo').locator('[data-a-interna]').first().click();
  assert.match(await page.locator('#detailDialog').innerText(),/DAS Impresilk/);
  await page.locator('#detailClose').click();await page.locator('#detailDialog').waitFor({state:'hidden'});
  await grupo.click();
  assert.equal(await internas.count(),0);
  await todas.click();
  assert.match(await todas.innerText(),/Recolher tudo/i);
  assert.match(await page.locator('.a-anual').innerText(),/Lona front fictícia/);
  assert.equal(await resultado.innerText(),total);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await aba('horizontal');
  assert.match(await todas.innerText(),/Recolher tudo/i);
  assert.equal(await das('.a-anual').count(),1);
  assert.equal(await page.inputValue('#avReferenciaMatriz'),'ano');
  // Fevereiro de 2026 (5.600) frente a fevereiro de 2025 (5.000), depois janeiro de 2026 (5.400).
  assert.match(await fev.innerText(),/5\.600,00/);
  assert.match(await fev.innerText(),/12,0%/);
  await page.selectOption('#avReferenciaMatriz','mes');
  await verificarTitulos(page);
  assert.match(await fev.innerText(),/3,7%/);
  await fev.locator('[data-a-interna]').click();
  assert.match(await page.locator('#detailDialog').innerText(),/Jan\/2026.*3,7%/);
  await page.locator('#detailClose').click();
  await page.locator('#detailDialog').waitFor({state:'hidden'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const mensal=(await baixar(page,'csv',arquivo('horizontal'))).toString();
  assert.match(mensal,deducoesCSV);
  const imposto=mensal.split(/\r?\n/).filter(l=>l.startsWith('"Fev/2026"')&&l.includes('DAS Impresilk'));
  assert.equal(imposto.length,1);
  assert.match(imposto[0],/Jan\/2026/);
  assert.match(imposto[0],/3,7%/);
  await page.selectOption('#avReferenciaMatriz','ano');
  await todas.click();
  assert.equal(await internas.count(),0);
  await verificarTitulos(page);
  assert.match(await todas.innerText(),/Expandir tudo/i);
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(ImpresilkAnalise.exportRows())),/DAS Impresilk/);
}
async function verificarZeradas(page){
  // Dois anos completos para testar tanto os doze meses quanto o acumulado.
  await page.evaluate(()=>selecionarAno(2025));
  await page.selectOption('#aCompararPeriodo','2024');
  const filtro=page.locator('#pageContent [data-a-zeradas]');
  const todas=page.locator('#pageContent [data-a-todas]');
  const conta=nome=>page.locator('tr.av-interna:visible').filter({hasText:nome});
  const zerada=conta('Seguro fictício');
  const totais=()=>page.locator('.av-tabela tr.av-subtotal').allTextContents();
  const exportado=()=>page.evaluate(()=>JSON.stringify(ImpresilkAnalise.exportRows()));
  await page.locator('[data-a-dre-modo="vertical"]').click();
  assert.equal(await filtro.getAttribute('aria-pressed'),'false');
  assert.match(await filtro.innerText(),/Ocultar zeradas/i);
  await todas.click();
  const vertical=await totais();
  assert.equal(await zerada.count(),2);
  assert.match(await exportado(),/Seguro fictício/);
  await filtro.click();
  assert.equal(await filtro.getAttribute('aria-pressed'),'true');
  assert.match(await filtro.innerText(),/Mostrar zeradas/i);
  assert.equal(await zerada.count(),0);
  assert.doesNotMatch(await exportado(),/Seguro fictício/);
  await verificarTitulos(page);
  assert.deepEqual(await totais(),vertical);
  await page.locator('[data-a-dre-modo="horizontal"]').click();
  assert.equal(await filtro.getAttribute('aria-pressed'),'true');
  await verificarTitulos(page);
  const horizontal=await totais();
  await todas.click();
  await todas.click();
  assert.equal(await zerada.count(),0);
  // Água custa 400 em todos os meses. Variação zero não significa saldo zero.
  assert.equal(await conta('Água').count(),2);
  assert.match(await conta('Água').first().locator('td').first().innerText(),/400,00.*0,0%/s);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await filtro.click();
  assert.equal(await filtro.getAttribute('aria-pressed'),'false');
  assert.equal(await zerada.count(),2);
  assert.deepEqual(await totais(),horizontal);
  await todas.click();
  await page.evaluate(()=>selecionarAno(2026));
}
try{
 for(const mobile of [false,true]){
  const srv=criarServidor(),reg=srv.registros.find(r=>r.label==='Set/2026');
  for(const r of srv.registros){
    r.cells.push({code:'2.5.5',name:'Seguro fictício',level:3,parent:'2.5',value:0});
    // Desmembrar parte da energia sem alterar o total de despesas da base de teste.
    const rateio=r.label==='Jan/2026'?25:0;
    r.cells.find(c=>c.code==='2.5.2').value-=rateio;
    r.cells.push({code:'2.5.6',name:'Rateio pontual',level:3,parent:'2.5',value:rateio});
  }
  srv.cfg.demonstrativosCompetencia.meses.Ago_2026.valores.cmv=1234.56;
  const evento=reg.eventos.find(e=>e.natureza==='saida');
  reg.retrabalhoCobertura={completa:false,fonte:'fixture sintética'};
  reg.retrabalhos=[{id:'RT-FICTICIO-01',empresa:evento.empresa,osNumero:'OS-TESTE-001',data:'2026-09-12',cliente:'Cliente Fictício A',servico:'Impressão fictícia',motivo:'Acabamento de teste',custoRegistrado:250,custoEstimado:300,contas:[evento.contaGerencial],movimentosIds:[evento.pagamentoId],incluidoDRE:true,status:'Concluído'},{id:'RT-FICTICIO-02',empresa:evento.empresa,osNumero:'OS-TESTE-002',data:'2026-09-13',cliente:'Cliente Fictício B',servico:'Instalação fictícia',motivo:'Estimativa de teste',custoEstimado:80,contas:[],status:'Em análise'}];
  const responder=srv.responder;srv.responder=(url,body)=>body.action==='retrabalhos'?Promise.resolve({ok:true,versao:1,consultadoEm:'2026-09-22T15:00:00Z',cobertura:{completa:false,semData:1},itens:[{id:'pcp:OS-FICTICIA-003',osNumero:'OS-TESTE-003',empresa:'Empresa não informada no PCP',data:'2026-09-14',cliente:'Cliente Fictício PCP',servico:'Serviço de teste',motivo:'Marcação operacional de teste',status:'Em produção',custoRegistrado:null,custoEstimado:null,contas:[],movimentosIds:[],incluidoDRE:false}]}):responder(url,body);
  const ctx=await contexto(browser,{mobile,servidor:srv}),page=await ctx.newPage();
  page.on('pageerror',e=>report.erros.push(e.message));
  await page.goto(process.env.DRE_URL+'#tela=inicio&mes=Set%2F2026');await page.locator('.a-kpis').waitFor();await estabilizar(page);
  const metricas=await page.locator('.a-metrica>strong').allTextContents();assert.equal(metricas.length,4);assert.match(await page.locator('.a-contexto').innerText(),/Parcial até 21\/09/);
  assert.ok(await page.evaluate(()=>[...document.querySelectorAll('.a-metrica>strong')].every(el=>el.scrollWidth<=el.clientWidth+1)),'valores sem quebra ou corte');
  await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-visao-geral.png`),fullPage:true});
  assert.equal(await page.locator('#viewTabs [data-view] .vig-ico').count(),15);
  assert.equal(await page.locator('#iaMenu [data-secao] .vig-ico').count(),7);
  assert.equal(await page.locator('.a-dupla h2 .vig-ico').count(),2);
  assert.doesNotMatch(await page.locator('.a-dupla').innerText(),/<svg|undefined|NaN/);
  assert.equal(await page.locator('#aCompararPeriodo option[value="Set/2026"]').count(),0);
  await page.selectOption('#aCompararPeriodo','Jul/2026');
  assert.match(page.url(),/comparar=Jul%2F2026/);
  assert.equal(await page.locator('.a-kpis .a-delta').count(),0);
  await page.selectOption('#aCompararPeriodo','');
  assert.equal(await page.locator('.vig-ref').count(),0);
  const linhas=await page.evaluate(()=>ImpresilkAnalise.exportRows());
  assert.equal(linhas.find(l=>l[0]==='Variação de caixa')[1],await page.evaluate(()=>ImpresilkAnalise.foto().valores.variacao));
  await page.locator('[data-a-rubrica="resultado"]').first().click();await page.locator('dialog.a-drawer[open]').waitFor();const soma=await page.evaluate(()=>{const f=ImpresilkAnalise.foto();return [f.valores.resultado,DREAnalise.composicao(f,'resultado').reduce((s,x)=>s+x.valor,0)];});assert.equal(Math.round(soma[0]*100),Math.round(soma[1]*100));
  await page.locator('#detailContent [data-a-conta]').first().click();await page.locator('[data-a-detail-tab="historico"]').click();assert.equal(await page.locator('#aTabHistorico tbody tr').count(),12);await page.locator('#detailClose').click();await page.waitForTimeout(120);
  await navegar(page,'detalhe');await page.locator('#aBuscaConta').fill('2.12');assert.ok(await page.locator('.a-contas tbody tr').count()>0);await page.locator('[data-a-favorito]').first().click();await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-plano-contas.png`),fullPage:true});for(const tipo of ['csv','pdf'])await baixar(page,tipo,`${mobile?'mobile':'desktop'}-plano-contas`);
  await navegar(page,'dre');await page.locator('[data-a-dre-modo="cascata"]').click();await page.selectOption('#aCompararPeriodo','Jul/2026');assert.match(await page.locator('.a-painel').first().innerText(),/Jul\/2026/);await page.locator('[data-a-rubrica="resultado"]').first().click();assert.ok(await page.locator('#detailDialog').isVisible());await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-detalhe.png`),fullPage:true});await page.locator('#detailClose').click();await page.waitForTimeout(120);
  await page.locator('[data-a-dre-modo="ano"]').click();assert.equal(await page.locator('.a-anual thead th').count(),15);
  for(const tipo of ['csv','pdf'])await baixar(page,tipo,`${mobile?'mobile':'desktop'}-dre`);
  await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-dre.png`),fullPage:true});
  assert.deepEqual(await page.locator('[data-a-dre-modo]').allTextContents(),['DRE Detalhada','Análise vertical','Análise horizontal','Gráficos','Tabela anual','Cascata e comparação']);
  assert.match(await page.locator('.a-anual [data-a-mes-rubrica="Jan/2026|vendas"]').innerText(),/100,0%/);
  await verificarTabelaAnual(page,mobile);
  await page.locator('[data-a-dre-modo="vertical"]').click();
  assert.match(await page.locator('.av-periodo tbody tr').first().innerText(),/100,0%/);
  await page.locator('[data-a-dre-modo="horizontal"]').click();
  assert.equal(await page.locator('.av-periodo tbody tr').first().locator('td').last().innerText(),'—');
  await page.selectOption('#aCompararPeriodo','');
  await page.evaluate(()=>selecionarPeriodo('Ago/2026'));
  assert.match(await page.locator('.av-periodo thead').textContent(),/Jul\/2026/);
  assert.match(await page.locator('.av-periodo tbody tr').first().locator('td').last().innerText(),/\d,\d%/);
  await page.evaluate(()=>selecionarAno(2026));
  await page.selectOption('#aCompararPeriodo','2025');
  for(const modo of ['vertical','horizontal']){
    await page.locator(`[data-a-dre-modo="${modo}"]`).click();
    await estabilizar(page);
    assert.equal(await page.locator('.a-anual thead th:not(.g-acumulado)').count(),13);
    assert.doesNotMatch(await page.locator('#pageContent').innerText(),/undefined|NaN|Infinity/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const nome=(mobile?'mobile':'desktop')+'-'+modo;
    const csv=(await baixar(page,'csv',nome)).toString();
    assert.match(csv,modo==='vertical'?/Diferença \(p\.p\.\)/:/Variação %/);
    assert.match(csv,/100,0%/);assert.match(csv,/Jan\/2025/);
    await baixar(page,'pdf',nome);
    await page.screenshot({path:path.join(OUT,nome+'.png'),fullPage:true});
  }
  const jan=page.locator('.a-anual [data-a-mes-rubrica="Jan/2026|vendas"]');
  assert.match(await jan.innerText(),/%/);
  assert.match(await page.locator('.a-anual [data-a-mes-rubrica="Set/2026|vendas"]').innerText(),/Parcial/);
  await jan.click();assert.match(await page.locator('#detailContent').innerText(),/Jan\/2026/);
  await page.locator('#detailClose').click();await page.waitForTimeout(120);
  await verificarExpansao(page,mobile);
  await verificarZeradas(page);
  await verificarPlano(page,mobile);
  await page.evaluate(()=>selecionarPeriodo('Ago/2026'));
  await page.locator('[data-a-base="competencia"]').click();
  await page.locator('[data-a-dre-modo="vertical"]').click();
  assert.equal(await page.evaluate(()=>state.periodo),'Ago/2026');
  assert.match(await page.locator('.av-cmv summary').innerText(),/1\.234,56/);
  assert.equal(await page.locator('.av-plano,[data-rubrica="variacao"],[data-rubrica="dividas"]').count(),0);
  const custos=page.locator('.av-periodo [data-a-grupo="custos"]');
  await custos.click();
  assert.equal(await page.locator('.av-periodo tr.av-interna[data-grupo="custos"] [data-a-rubrica="cmv"]').count(),1);
  await page.locator('[data-a-rubrica="cmv"]').first().click();
  assert.match(await page.locator('#detailContent').innerText(),/1\.234,56/);
  await page.locator('#detailClose').click();await page.waitForTimeout(120);
  await custos.click();
  assert.equal(await page.locator('.av-periodo tr.av-interna:visible').count(),0);
  await page.locator('.av-cmv summary').first().click();
  await page.locator('#pageContent [data-a-cmv="Ago/2026"]').click();
  assert.equal(await page.locator('#competenciaForm [name="cmv"]').inputValue(),'1.234,56');
  await page.locator('#competenciaForm summary').filter({hasText:'Calcular CMV'}).click();
  for(const [id,v] of [['Inicial','2.000,00'],['Compras','965,15'],['Final','1.050,10']])await page.locator('#cmv'+id).fill(v);
  assert.match(await page.locator('#cmvResultado').innerText(),/1\.915,05/);
  await page.locator('#competenciaForm [name="cmv"]').fill('');
  await page.locator('#competenciaUsarCMV').click();
  assert.equal(await page.locator('#competenciaForm [name="cmv"]').inputValue(),'1.915,05');
  await page.locator('#competenciaCancelar').click();await page.waitForTimeout(120);
  assert.match(await page.locator('.av-cmv summary').innerText(),/1\.234,56/);
  await page.locator('[data-a-base="caixa"]').click();
  await page.evaluate(()=>selecionarPeriodo('Set/2026'));
  await page.locator('[data-a-dre-modo="ano"]').click();
  await navegar(page,'inicio');await page.getByRole('button',{name:'Análise CFO',exact:true}).first().click();await page.locator('[data-a-go="retrabalho"]').click();assert.equal(await page.locator('#pageContent tbody tr').count(),3);await page.getByRole('button',{name:'O.S. OS-TESTE-001'}).click();assert.match(await page.locator('#detailContent').innerText(),/já incluído/);await page.locator('#detailClose').click();await page.waitForTimeout(120);await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-retrabalho.png`),fullPage:true});for(const tipo of ['csv','pdf'])await baixar(page,tipo,`${mobile?'mobile':'desktop'}-retrabalho`);
  await page.selectOption('#aReCliente','Cliente Fictício B');assert.equal(await page.locator('#pageContent tbody tr').count(),1);await page.evaluate(()=>{state.view='inicio';render();});await page.locator('[data-a-base="competencia"]').click();assert.match(await page.locator('.a-contexto').innerText(),/Competência/);assert.equal(await page.locator('[data-a-rubrica="margemContribuicao"] strong').innerText(),'—');await page.locator('[data-a-base="caixa"]').click();
  await page.locator('#themeToggle').click();await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-escuro.png`),fullPage:true});
  const largura=await page.evaluate(()=>({page:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(largura.page<=largura.viewport+1,JSON.stringify(largura));
  const menus=['inicio','lancamentos','caixa','diario','pagar','receber','dre','auditoria','orcamento','planejamento','detalhe','pessoas','config'];
  assert.deepEqual(await page.locator('#viewTabs [data-view]').evaluateAll(es=>es.map(e=>e.dataset.view)),[menus[0],'inteligencia',...menus.slice(1,10),'cemig',...menus.slice(10)]);
  const abaAnalises=page.locator('#viewTabs [data-view="inteligencia"]');
  assert.equal(await abaAnalises.getAttribute('aria-expanded'),'false');
  assert.equal(await abaAnalises.getAttribute('aria-controls'),'iaMenu');
  assert.match(await abaAnalises.textContent(),/Análises/);
  assert.equal(await page.locator('#iaMenu [aria-current="page"]').count(),0,'menu recolhido sem página selecionada');
  await navegar(page,'cemig');
  assert.match(await page.locator('#pageContent').innerText(),/extrato/i);
  assert.equal(await page.locator('#viewTabs [data-view="cemig"]').getAttribute('aria-current'),'page');
  for(const view of menus){
    await navegar(page,view);
    assert.equal(await page.locator('#viewTabs [aria-current="page"]').count(),1,view);
    assert.equal(await page.locator('.g-kpi').count(),5,view);
    assert.equal(await page.locator('.g-scope').innerText(),'Impresilk + Universo',view);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),view);
  }
  // Setembro ainda não tem revisão. Trazer apenas referências e títulos sintéticos.
  const servidorOriginal=srv.responder;
  const ate='2026-09-22',em=ate+'T10:00:00Z';
  srv.responder=async(url,body)=>body.action==='competenciaFontes'?{ok:true,versao:1,meses:body.ano===2026?{
    '2026-09':{entregas:{valor:1500.12,quantidade:2,ate,em},
      fiscal:{valor:1200.45,produtos:800.45,producao:800.45,revenda:0,servicos:400,quantidade:5,revisar:0,ate,em},
      gastos:{mes:'2026-09',desde:'2025-08-01',ate,em,linhas:[
        {codigo:'2.1.4',origem:'2.1.4',nome:'Salário fictício',centavos:10011,n:1,pendente:false},
        {codigo:'2.5.4',origem:'2.5.4',nome:'Serviço fictício',centavos:5000,n:1,pendente:true}
      ]}}
  }:{} }:servidorOriginal(url,body);
  await navegar(page,'dre');
  await page.evaluate(()=>{CompetenciaERP.limpar();selecionarPeriodo('Set/2026');});
  await page.locator('[data-a-base="competencia"]').click();
  await estabilizar(page);
  await page.locator('[data-a-dre-modo="detalhada"]').click();
  const valorPrev=()=>page.locator('tr[data-rubrica="saldoParcial"]').innerText();
  assert.match(await valorPrev(),/1\.400,01/);
  assert.equal(await page.locator('tr[data-rubrica="resultado"]').count(),0);
  await page.locator('[data-a-grupo="pessoal"]').click();
  await page.locator('[data-a-interna="2.1.4"]').first().click();
  assert.match(await page.locator('#detailContent').innerText(),/100,11/);
  await page.locator('#detailClose').click();await estabilizar(page);
  const fonte=page.locator('.ce-opcoes select[aria-label="Exibir"]');
  await fonte.selectOption('fiscal');
  assert.match(await valorPrev(),/1\.100,34/);
  assert.equal(srv.cfg.demonstrativosCompetencia.meses.Set_2026,undefined);
  await page.getByRole('button',{name:'Revisar com valores das notas'}).click();
  const form=page.locator('#competenciaForm');
  assert.equal(await form.locator('[name="company"]').inputValue(),'Impresilk + Universo');
  assert.equal(await form.locator('[name="produtos"]').inputValue(),'800,45');
  assert.equal(await form.locator('[name="cmv"]').inputValue(),'');
  await form.locator('[name="outrasVendas"]').fill('0,00');
  await form.locator('button[type="submit"]').click();
  assert.equal(await page.locator('#competenciaSalvar').isDisabled(),true);
  await page.locator('#competenciaConfirmar').check();
  await page.locator('#competenciaSalvar').click();
  await page.locator('#detailDialog').waitFor({state:'hidden',timeout:5000});
  await estabilizar(page);
  assert.equal(srv.cfg.demonstrativosCompetencia.meses.Set_2026.valores.produtos,800.45);
  assert.equal(srv.cfg.demonstrativosCompetencia.meses.Set_2026.valores.cmv,null);
  assert.equal(await fonte.inputValue(),'revisada');
  assert.match(await page.locator('[data-rubrica="vendas"]').innerText(),/1\.200,45/);
  await page.evaluate(()=>selecionarPeriodo('Ago/2026'));
  assert.match(await page.locator('.av-cmv summary').innerText(),/1\.234,56/);
  await page.evaluate(()=>selecionarPeriodo('Set/2026'));
  assert.match(await page.locator('[data-rubrica="vendas"]').innerText(),/1\.200,45/);
  await fonte.selectOption('entregas');
  assert.match(await valorPrev(),/1\.400,01/);
  assert.equal(await page.locator('.ce-opcoes button.g-primary').innerText(),'Revisar Set/2026');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  report.resultados.push({competenciaRevisada:true,formato:mobile?'390px':'1440px',menus:menus.length,quadros:menus.length*5,metricas,composicaoConfere:true,historico12Meses:true,contasBuscaFavoritos:true,exportacoes:true,retrabalhoRegistradoEstimadoSeparados:true,semOverflow:true});await ctx.close();
 }
 assert.deepEqual(report.erros,[]);console.log(JSON.stringify(report,null,2));
}finally{await fs.writeFile(path.join(OUT,'aceite-browser.json'),JSON.stringify(report,null,2));await browser.close();server.close();}
