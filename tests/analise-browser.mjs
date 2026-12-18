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
try{
 for(const mobile of [false,true]){
  const srv=criarServidor(),reg=srv.registros.find(r=>r.label==='Set/2026');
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
  assert.equal(await page.locator('#viewTabs .vig-ico').count(),6);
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
  await navegar(page,'dre');await page.selectOption('#aCompararPeriodo','Jul/2026');assert.match(await page.locator('.a-painel').first().innerText(),/Jul\/2026/);await page.locator('[data-a-rubrica="resultado"]').first().click();assert.ok(await page.locator('#detailDialog').isVisible());await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-detalhe.png`),fullPage:true});await page.locator('#detailClose').click();await page.waitForTimeout(120);
  await page.locator('[data-a-dre-modo="ano"]').click();assert.equal(await page.locator('.a-anual thead th').count(),13);
  for(const tipo of ['csv','pdf'])await baixar(page,tipo,`${mobile?'mobile':'desktop'}-dre`);
  await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-dre.png`),fullPage:true});
  await navegar(page,'analises');await page.locator('[data-a-go="retrabalho"]').click();assert.equal(await page.locator('#pageContent tbody tr').count(),3);await page.getByRole('button',{name:'O.S. OS-TESTE-001'}).click();assert.match(await page.locator('#detailContent').innerText(),/já incluído/);await page.locator('#detailClose').click();await page.waitForTimeout(120);await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-retrabalho.png`),fullPage:true});for(const tipo of ['csv','pdf'])await baixar(page,tipo,`${mobile?'mobile':'desktop'}-retrabalho`);
  await page.selectOption('#aReCliente','Cliente Fictício B');assert.equal(await page.locator('#pageContent tbody tr').count(),1);await page.evaluate(()=>{state.view='inicio';render();});await page.locator('[data-a-base="competencia"]').click();assert.match(await page.locator('.a-contexto').innerText(),/Competência/);assert.equal(await page.locator('[data-a-rubrica="margemContribuicao"] strong').innerText(),'—');await page.locator('[data-a-base="caixa"]').click();
  await page.locator('#themeToggle').click();await page.screenshot({path:path.join(OUT,`${mobile?'mobile':'desktop'}-escuro.png`),fullPage:true});
  const largura=await page.evaluate(()=>({page:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(largura.page<=largura.viewport+1,JSON.stringify(largura));
  report.resultados.push({formato:mobile?'390px':'1440px',metricas,composicaoConfere:true,historico12Meses:true,contasBuscaFavoritos:true,exportacoes:true,retrabalhoRegistradoEstimadoSeparados:true,semOverflow:true});await ctx.close();
 }
 assert.deepEqual(report.erros,[]);console.log(JSON.stringify(report,null,2));
}finally{await fs.writeFile(path.join(OUT,'aceite-browser.json'),JSON.stringify(report,null,2));await browser.close();server.close();}
