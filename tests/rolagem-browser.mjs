// Verificação em Chromium com as respostas fictícias do painel e sem servidor externo.
// PLAYWRIGHT e CHROME seguem a convenção de tests/visual/base.mjs.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {BASE,abrirApp,contexto,estabilizar,lancar} from './visual/base.mjs';
const raiz=fileURLToPath(new URL('../',import.meta.url));
const browser=await lancar();
try{
  for(const [width,height] of [[1024,580],[1510,843],[390,670],[844,390],[320,568]]){
    const mobile=width<=900;
    const ctx=await contexto(browser,{mobile});
    await ctx.route(BASE+'**',async route=>{
      const rel=new URL(route.request().url()).pathname.slice(1)||'index.html';
      if(!/^[a-z0-9_.\/-]+$/i.test(rel)||rel.includes('..'))return route.abort();
      try{await route.fulfill({path:path.join(raiz,rel)});}catch{await route.fulfill({status:404,body:''});}
    });
    const {page,erros}=await abrirApp(ctx,{hash:'#tela=auditoria&mes=Set%2F2026&base=caixa'});
    await page.setViewportSize({width,height});
    const loc=s=>page.locator(s);
    const menu=loc('#menuToggle');
    const nav=loc('#viewTabs');
    await estabilizar(page);
    await page.evaluate(()=>document.querySelector('.workspace').scrollTo(0,200));
    const y=await page.evaluate(()=>document.querySelector('.workspace').scrollTop);
    assert.ok(y>0,'A página de teste precisa ser mais alta que a tela');
    if(mobile){
      const pos=await menu.boundingBox();
      assert.ok(pos.y>=0&&pos.y+pos.height<=height,'O menu precisa ficar acessível ao descer');
      await menu.click();
    }
    assert.equal(await nav.locator('button[data-view="cemig"]').count(),1);
    if(mobile)assert.equal((await menu.innerText()).trim(),'Fechar menu');

    await nav.locator('button').first().focus();
    await page.keyboard.press('End');
    const bounds=await nav.evaluate(n=>{
      const a=document.activeElement.getBoundingClientRect();
      const b=document.querySelector('#logoutBtn').getBoundingClientRect();
      return {ativo:a.top>=0&&a.bottom<=innerHeight,sair:b.top>=0&&b.bottom<=innerHeight,scroll:document.querySelector('.workspace').scrollTop,largura:document.documentElement.scrollWidth};
    });
    assert.ok(bounds.ativo&&bounds.sair,'Último item e Sair precisam continuar visíveis');
    assert.ok(Math.abs(bounds.scroll-y)<=1,'O menu não pode deslocar a tela por trás');
    assert.ok(bounds.largura<=width+1,'O menu não deve alargar a página');
    if(mobile){
      await page.keyboard.press('Escape');
      assert.equal(await menu.getAttribute('aria-expanded'),'false');
      assert.ok(Math.abs((await page.evaluate(()=>document.querySelector('.workspace').scrollTop))-y)<=1,'Fechar o menu preserva o ponto anterior');
    }
    await loc('#pageContent select[aria-label="Período"]').selectOption('todos');
    const tabela=loc('#pageContent .g-scroll:has(thead th:text-is("Ficha"))').first();
    await tabela.waitFor();
    const deslocamento=()=>tabela.evaluate(t=>[t.scrollLeft,t.scrollTop]);
    await tabela.evaluate(t=>{t.scrollLeft=100;t.scrollTop=100;});
    const [x0,y0]=await deslocamento();
    assert.ok(y0>0,'A lista de teste precisa ter rolagem vertical');
    if(mobile)assert.ok(x0>0,'A tabela larga deve rolar internamente');
    assert.equal(await tabela.evaluate(t=>getComputedStyle(t).overscrollBehaviorY),'auto','No fim da tabela a roda continua na página');
    assert.equal(await tabela.locator('thead th').first().evaluate(t=>getComputedStyle(t).position),'sticky','O cabeçalho acompanha as linhas');
    await page.evaluate(()=>render());
    await estabilizar(page);
    assert.deepEqual(await deslocamento(),[x0,y0],'Atualização na mesma tela conserva ambas as direções');
    if(!mobile){
      // Roda no limite superior da grade, com espaço acima na página.
      await tabela.evaluate(t=>{t.scrollTop=0;t.scrollIntoView({block:'center'});});
      const antes=await page.evaluate(()=>document.querySelector('.workspace').scrollTop);
      const rect=await tabela.boundingBox();
      await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
      await estabilizar(page,50);
      await page.mouse.wheel(0,-95);
      await page.mouse.wheel(0,-95);
      await page.waitForFunction(y=>document.querySelector('.workspace').scrollTop<y,antes,{timeout:1800});
    }
    await tabela.evaluate(t=>{t.scrollTop=t.scrollLeft=0;});
    await tabela.locator('tbody button').first().click();
    await loc('#detailDialog[open]').waitFor();
    const origem=await page.evaluate(()=>document.querySelector('.workspace').scrollTop);
    await page.keyboard.press('Escape');
    await estabilizar(page);
    assert.ok(Math.abs((await page.evaluate(()=>document.querySelector('.workspace').scrollTop))-origem)<=1,'Fechar a ficha preserva o ponto de leitura');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
    await tabela.evaluate(t=>{t.scrollTop=120;t.scrollLeft=85;});
    // A roda pode ainda mover a grade antes do clique. A referência do
    // Voltar é o deslocamento real no instante da saída, em ambos os eixos.
    if(mobile)await menu.click();
    await tabela.evaluate(t=>{
      document.querySelector('#viewTabs [data-view="caixa"]').addEventListener('click',()=>{
        window.posicaoAoSair=[t.scrollLeft,t.scrollTop];
      },{capture:true,once:true});
    });
    await nav.locator('button[data-view="caixa"]').click();
    const ultimo=await page.evaluate(()=>window.posicaoAoSair);
    assert.ok(ultimo[1]>0&&(!mobile||ultimo[0]>0),'A grade deve estar deslocada na saída');
    await estabilizar(page);
    assert.equal(await page.evaluate(()=>state.view),'caixa');
    if(mobile)assert.equal(await page.evaluate(()=>document.activeElement.id),'pageTitle');
    await page.goBack();
    await estabilizar(page);
    assert.equal(await page.evaluate(()=>state.view),'auditoria');
    assert.deepEqual(await deslocamento(),ultimo,'Voltar preserva a posição na grade');
    const barra=loc('.imp-atalhos');
    const limites=await barra.boundingBox();
    assert.ok(limites && Math.abs(limites.y+limites.height-height)<2,'Atalhos na base da janela');
    await barra.locator('button').nth(2).click();
    await estabilizar(page);
    assert.equal(await page.evaluate(()=>state.view),'caixa');
    assert.equal(await barra.locator('[aria-current=page]').textContent(),'Caixa');
    await barra.locator('.imp-ver-menu').click();
    if(mobile){
      await nav.waitFor();
      assert.equal(await menu.getAttribute('aria-expanded'),'true');
      await page.keyboard.press('Escape');
    }else{
      await nav.waitFor({state:'hidden'});
      await barra.locator('.imp-ver-menu').click();
      await nav.waitFor();
    }
    assert.deepEqual(erros.filter(e=>e.tipo==='pageerror'),[]);
    console.log('OK',width,height,'deslocamentos',x0,y0);
    await ctx.close();
  }
}finally{await browser.close();}
