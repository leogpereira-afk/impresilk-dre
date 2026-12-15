// Entrada com Google no DRE: o trecho copiado do Painel, a tela e a senha compartilhada.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const ler=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
const snippet=ler('snippets/entrada-google.js');
const app=ler('app.js');
const html=ler('index.html');

function memoria(){
  const box=new Map();
  return {box,localStorage:{
    getItem:k=>box.has(k)?box.get(k):null,
    setItem:(k,v)=>box.set(k,String(v)),
    removeItem:k=>box.delete(k),
  }};
}

function googleFalso({credential,cair,aoDesligar}={}){
  let entregue=false;
  return {accounts:{id:{
    // O silêncio devolve a credencial uma vez. O botão só registra o callback.
    initialize(o){if(credential&&!entregue){entregue=true; o.callback({credential});}},
    prompt(n){if(cair&&n) n({isNotDisplayed(){return true;},isSkippedMoment(){return false;},isDismissedMoment(){return false;}});},
    cancel(){},
    disableAutoSelect(){aoDesligar?.();},
    renderButton(_el,opts){this.ultimo=opts;},
  }}};
}

function carregarSnippet({fetch,google}={}){
  const mem=memoria();
  const ctx={...mem,fetch,google,document:{createElement:()=>({}),head:{appendChild(){}}},setTimeout,clearTimeout};
  vm.createContext(ctx);
  vm.runInContext(snippet,ctx);
  return ctx;
}

test('o trecho entra no dre e grava só o crachá desse sistema',async()=>{
  const ctx=carregarSnippet({
    google:googleFalso({credential:'cred'}),
    fetch:async(_url,opts)=>{
      const body=JSON.parse(opts.body);
      ctx.acoes=(ctx.acoes||[]).concat(body.action);
      if(body.action==='configGoogle') return {ok:true,json:async()=>({clientId:'publico'})};
      assert.equal(body.action,'entrarGoogle');
      assert.equal(body.idToken,'cred');
      return {ok:true,json:async()=>({ok:true,crachas:{dre:{token:'tok-dre'},painel:{token:'tok-painel'}}})};
    },
  });
  const r=await ctx.EntradaGoogle.entrarSistema('dre','impresilk_dre_cracha');
  assert.equal(r.token,'tok-dre');
  assert.equal(ctx.box.get('impresilk_dre_cracha'),'tok-dre');
  assert.equal(ctx.box.has('impresilk_google_sem_auto'),false);
});

test('crachá já no aparelho, saída explícita e vínculo pendente não pedem o Google de novo nem gravam token',async()=>{
  const ctx=carregarSnippet({
    google:googleFalso({credential:'cred'}),
    fetch:async()=>{throw new Error('não devia chamar a rede');},
  });
  ctx.box.set('impresilk_dre_cracha','ja-existe');
  const ja=await ctx.EntradaGoogle.entrarSistema('dre','impresilk_dre_cracha');
  assert.equal(ja.token,'ja-existe');
  assert.equal(ja.motivo,undefined);
  ctx.google.accounts.id.disableAutoSelect=()=>{ctx.desligou=true;};
  ctx.EntradaGoogle.aoSair();
  assert.equal(ctx.box.get('impresilk_google_sem_auto'),'1');
  assert.equal(ctx.desligou,true);
  ctx.box.delete('impresilk_dre_cracha');
  const sem=await ctx.EntradaGoogle.entrarSistema('dre','impresilk_dre_cracha');
  assert.equal(sem.motivo,'sem-auto');
  assert.equal(sem.token,undefined);
});

test('vínculo pendente não grava crachá; sem sessão cai na hora, sem esperar os 8s',async()=>{
  const pendente=carregarSnippet({
    google:googleFalso({credential:'cred'}),
    fetch:async(_u,opts)=>{
      const body=JSON.parse(opts.body);
      if(body.action==='configGoogle') return {ok:true,json:async()=>({clientId:'publico'})};
      return {ok:false,status:401,json:async()=>({erro:'Seu vínculo com o Google está aguardando aprovação da direção — entre com sua senha.',motivo:'pendente'})};
    },
  });
  const r=await Promise.race([
    pendente.EntradaGoogle.entrarSistema('dre','impresilk_dre_cracha'),
    new Promise((_ok,falha)=>setTimeout(()=>falha(new Error('demorou')),1000)),
  ]);
  assert.equal(r.motivo,'pendente');
  assert.match(r.erro,/aprovação/);
  assert.equal(pendente.box.has('impresilk_dre_cracha'),false);
  const silencio=carregarSnippet({
    google:googleFalso({cair:true}),
    fetch:async(_u,opts)=>{
      const body=JSON.parse(opts.body);
      assert.equal(body.action,'configGoogle');
      return {ok:true,json:async()=>({clientId:'publico'})};
    },
  });
  const s=await Promise.race([
    silencio.EntradaGoogle.entrarSistema('dre','impresilk_dre_cracha'),
    new Promise((_ok,falha)=>setTimeout(()=>falha(new Error('o silêncio não tem teto')),1000)),
  ]);
  assert.equal(s.motivo,'silencio');
  assert.equal(s.token,undefined);
  assert.match(snippet,/8000/);
});

function pagina(){
  const mem=memoria();
  const els={};
  const novo=()=>({hidden:true,textContent:'',value:'',attrs:{},clientWidth:300,classList:{toggle(){},contains(){return false;}},
    setAttribute(k,v){this.attrs[k]=v;},focus(){this.focou=true;},replaceChildren(){},close(){},
    addEventListener(){},querySelector:()=>({disabled:false})});
  const ctx={
    ...mem,
    navigator:{onLine:true},
    crypto:globalThis.crypto,
    console,
    setTimeout,clearTimeout,setInterval,clearInterval,
    document:{
      addEventListener(){},
      getElementById(id){return els[id]||=novo();},
      createElement(){return {async:true,listeners:{},addEventListener(ev,fn){this.listeners[ev]=fn;},set src(v){this._src=v; queueMicrotask(()=>this.listeners.error?.());}}},
      head:{appendChild(){}},
      querySelector(){return null;},
      querySelectorAll:()=>[],
      body:{classList:{toggle(){},contains(){return false;}}},
    },
    pedidos:[],
    fetch:async(_url,opts)=>{
      const body=JSON.parse(opts.body||'{}');
      ctx.pedidos.push(body);
      if(body.action==='configGoogle') return {ok:true,json:async()=>({clientId:'123456789012-abc.apps.googleusercontent.com'})};
      if(body.action==='entrarGoogle') return ctx.respostaGoogle(body);
      return {ok:false,json:async()=>({})};
    },
    respostaGoogle:()=>({ok:false,json:async()=>({motivo:'recusado',erro:'não'})}),
  };
  ctx.window=ctx;
  ctx.addEventListener=()=>{};
  vm.createContext(ctx);
  vm.runInContext(snippet+'\n'+app,ctx);
  ctx.document.getElementById('authEntrando').hidden=false;
  ctx.document.getElementById('authFormulario').hidden=true;
  ctx.document.getElementById('loginForm').hidden=true;
  ctx.AUTH={
    temCracha:()=>mem.box.has('impresilk_dre_cracha'),
    cracha:()=>mem.box.get('impresilk_dre_cracha')||'',
    esquecer(){mem.box.delete('impresilk_dre_cracha'); ctx.esqueceu=true;},
    async entrar(senha){ctx.senhaDigitada=senha; mem.box.set('impresilk_dre_cracha','por-senha'); return {token:'por-senha'};},
  };
  ctx.onAuthed=async()=>{ctx.entrou=true; ctx.document.getElementById('authOverlay').hidden=true; ctx.document.getElementById('appShell').hidden=false;};
  const el=id=>ctx.document.getElementById(id);
  return {ctx,el,box:mem.box};
}

test('com crachá no aparelho abre sem chamar o Google',async()=>{
  const {ctx,el,box}=pagina();
  box.set('impresilk_dre_cracha','plantado');
  await vm.runInContext('entradaAoAbrir()',ctx);
  assert.equal(ctx.entrou,true);
  assert.equal(ctx.pedidos.length,0);
  assert.equal(el('authOverlay').hidden,true);
  assert.equal(el('appShell').hidden,false);
  assert.equal(el('authFormulario').hidden,true);
});

test('sem sessão mostra o Google e deixa a senha recolhida',async()=>{
  const {ctx,el}=pagina();
  ctx.google=googleFalso({cair:true});
  await vm.runInContext('entradaAoAbrir()',ctx);
  assert.equal(ctx.entrou,undefined);
  assert.equal(el('authEntrando').hidden,true);
  assert.equal(el('authFormulario').hidden,false);
  assert.equal(el('loginGoogle').hidden,false);
  assert.equal(el('loginForm').hidden,true);
  assert.equal(el('abrirSenha').attrs['aria-expanded'],'false');
  assert.equal(ctx.google.accounts.id.ultimo.text,'signin_with');
  assert.equal(ctx.pedidos.some(p=>p.action==='entrarGoogle'),false);
});

test('vínculo pendente mostra a recusa e abre a senha',async()=>{
  const {ctx,el,box}=pagina();
  ctx.google=googleFalso({credential:'cred'});
  ctx.respostaGoogle=()=>({ok:false,status:401,json:async()=>({erro:'Seu vínculo com o Google está aguardando aprovação da direção.',motivo:'pendente'})});
  await vm.runInContext('entradaAoAbrir()',ctx);
  assert.equal(ctx.entrou,undefined);
  assert.equal(box.has('impresilk_dre_cracha'),false);
  assert.equal(el('loginForm').hidden,false);
  assert.equal(el('abrirSenha').attrs['aria-expanded'],'true');
  assert.match(el('loginErr').textContent,/aprovação/);
});

test('sem client id e botão que não carrega abrem a senha com aviso',async()=>{
  const semId=pagina();
  semId.ctx.fetch=async(_u,opts)=>{
    const body=JSON.parse(opts.body||'{}');
    semId.ctx.pedidos.push(body);
    return {ok:true,json:async()=>({clientId:''})};
  };
  semId.ctx.google=googleFalso({cair:true});
  await vm.runInContext('entradaAoAbrir()',semId.ctx);
  assert.equal(semId.el('loginForm').hidden,false);
  assert.equal(semId.el('loginGoogle').hidden,true);
  assert.equal(semId.el('abrirSenha').hidden,true);
  assert.match(semId.el('loginErr').textContent,/Entre com usuário e senha/);
  const botao=pagina();
  botao.ctx.google=undefined;
  await vm.runInContext('montarBotaoGoogle()',botao.ctx);
  assert.equal(botao.el('loginForm').hidden,false);
  assert.equal(botao.el('abrirSenha').attrs['aria-expanded'],'true');
  assert.match(botao.el('loginErr').textContent,/Não consegui carregar o botão do Google/);
});

test('o botão do Google grava o crachá do dre e apaga a trava do Sair',async()=>{
  const {ctx,box}=pagina();
  box.set('impresilk_google_sem_auto','1');
  ctx.fetch=async(_u,opts)=>{
    const body=JSON.parse(opts.body);
    assert.equal(body.action,'entrarGoogle');
    assert.equal(body.idToken,'cred-botao');
    return {ok:true,json:async()=>({ok:true,crachas:{dre:{token:'tok-pessoa'}}})};
  };
  await vm.runInContext('concluirGoogle("cred-botao")',ctx);
  assert.equal(box.get('impresilk_dre_cracha'),'tok-pessoa');
  assert.equal(box.has('impresilk_google_sem_auto'),false);
  assert.equal(ctx.entrou,true);
});

test('Sair desliga a entrada automática e a senha continua no equipe-auth',async()=>{
  const {ctx,box,el}=pagina();
  ctx.google=googleFalso({aoDesligar:()=>{ctx.desligou=true;}});
  box.set('impresilk_dre_cracha','ativo');
  await vm.runInContext('logout()',ctx);
  assert.equal(ctx.esqueceu,true);
  assert.equal(ctx.desligou,true);
  assert.equal(box.get('impresilk_google_sem_auto'),'1');
  assert.equal(box.has('impresilk_dre_cracha'),false);
  assert.equal(el('authFormulario').hidden,false);
  assert.equal(el('loginForm').hidden,true);
  ctx.entradaAoAbrir=async()=>{};
  vm.runInContext('initApp()',ctx);
  el('loginPass').value='senha-compartilhada';
  await el('loginForm').onsubmit({preventDefault(){},target:{querySelector:()=>({disabled:false})}});
  assert.equal(ctx.senhaDigitada,'senha-compartilhada');
  assert.equal(box.get('impresilk_dre_cracha'),'por-senha');
  assert.equal(el('loginPass').value,'');
  el('loginForm').hidden=true;
  el('abrirSenha').onclick();
  assert.equal(el('loginForm').hidden,false);
  assert.equal(el('abrirSenha').attrs['aria-expanded'],'true');
  assert.equal(el('loginPass').focou,true);
  el('abrirSenha').onclick();
  assert.equal(el('loginForm').hidden,true);
  assert.equal(el('abrirSenha').attrs['aria-expanded'],'false');
});

test('a porta de senha do DRE não mudou: usuário equipe e a mesma chave de crachá',async()=>{
  const auth=ler('auth.js');
  assert.match(auth,/const USUARIO = 'equipe'/);
  assert.match(auth,/const K_TOKEN = 'impresilk_dre_cracha'/);
  assert.match(auth,/chamar\('login', \{ usuario: USUARIO, senha \}\)/);
  assert.doesNotMatch(auth,/EntradaGoogle|entrarGoogle|configGoogle/);
  const mem=memoria();
  const ctx={...mem,fetch:async(url,opts)=>{
    ctx.chamada={url,body:JSON.parse(opts.body)};
    return {ok:true,status:200,json:async()=>({token:'cracha-senha'})};
  }};
  vm.createContext(ctx);
  vm.runInContext(ler('config.js')+'\n'+auth,ctx);
  await vm.runInContext('AUTH.entrar("senha-da-equipe")',ctx);
  assert.match(ctx.chamada.url,/\/equipe-auth$/);
  assert.deepEqual(ctx.chamada.body,{acao:'login',sistema:'dre',usuario:'equipe',senha:'senha-da-equipe'});
  assert.equal(ctx.box.get('impresilk_dre_cracha'),'cracha-senha');
});

test('a página copia o trecho, recolhe a senha e não traz segredo',()=>{
  assert.match(html,/id="authEntrando"[^>]*role="status"/);
  assert.match(html,/>Entrando…</);
  assert.match(html,/id="abrirSenha"[^>]*aria-expanded="false"[^>]*aria-controls="loginForm"/);
  assert.match(html,/>Não tem Google\? Entrar com usuário e senha</);
  assert.match(html,/id="loginForm" hidden>/);
  assert.match(html,/id="loginPass" type="password"/);
  assert.match(html,/src="snippets\/entrada-google\.js\?v=/);
  assert.doesNotMatch(html,/painel-impresilk\/snippets/);
  assert.match(html,/script-src 'self' https:\/\/cdn\.jsdelivr\.net\/npm\/xlsx@0\.18\.5\/dist\/xlsx\.full\.min\.js https:\/\/accounts\.google\.com\/gsi\/client/);
  assert.match(html,/frame-src https:\/\/accounts\.google\.com\/gsi\//);
  assert.match(html,/connect-src 'self' https:\/\/heveemylixartyijxewh\.supabase\.co https:\/\/accounts\.google\.com\/gsi\//);
  assert.doesNotMatch(html,/client_secret|GOCSPX-|private_key|BEGIN PRIVATE/);
  assert.match(app,/EntradaGoogle\.entrarSistema\('dre',CHAVE_DRE\)/);
  assert.match(app,/EntradaGoogle\?\.aoSair\?\.\(\)/);
  assert.match(app,/AUTH\.entrar\(\$\$\('loginPass'\)\.value\)/);
  assert.match(app,/ESPERA_ENTRADA_MS=8000/);
  assert.match(ler('sw.js'),/\.\/snippets\/entrada-google\.js\?v=\$\{V\}/);
  assert.match(ler('scripts/build_site.py'),/snippets\/entrada-google\.js/);
});

test('sem crachá o botão de senha aparece antes da resposta e a configuração é consultada uma vez', async()=>{
  const {ctx,el}=pagina();
  ctx.google=googleFalso({cair:true});
  const tarefa=ctx.entradaAoAbrir();
  assert.equal(el('authEntrando').hidden,true);
  assert.equal(el('authFormulario').hidden,false);
  assert.equal(el('abrirSenha').hidden,false);
  assert.equal(el('loginForm').hidden,true);
  await tarefa;
  assert.deepEqual(ctx.pedidos.map(p=>p.action),['configGoogle']);
});

test('sem sessão e com saída explícita não pede seleção automática, mas o botão continua disponível', async()=>{
  const {ctx,el,box}=pagina();
  box.set('impresilk_google_sem_auto','1');
  ctx.google=googleFalso({credential:'ignorar'});
  ctx.google.accounts.id.prompt=()=>assert.fail('não pedir Google automático');
  ctx.google.accounts.id.initialize=op=>assert.equal(op.auto_select,false);
  await ctx.entradaAoAbrir();
  assert.deepEqual(ctx.pedidos.map(p=>p.action),['configGoogle']);
  assert.equal(ctx.google.accounts.id.ultimo.text,'signin_with');
  assert.equal(el('abrirSenha').hidden,false);
  assert.equal(box.has('impresilk_dre_cracha'),false);
});

test('acesso automático ainda funciona sem interação e sem consultas repetidas',async()=>{
  const {ctx,box}=pagina();
  ctx.google=googleFalso({credential:'auto'});
  ctx.respostaGoogle=()=>({ok:true,json:async()=>({crachas:{dre:{token:'automatico'}}})});
  await ctx.entradaAoAbrir();
  assert.equal(ctx.entrou,true);
  assert.equal(box.get('impresilk_dre_cracha'),'automatico');
  assert.deepEqual(ctx.pedidos.map(p=>p.action),['configGoogle','entrarGoogle']);
});

test('abrir senha cancela o Google durante configuração, prompt ou resposta, inclusive após enviar senha',async()=>{
  for(const etapa of ['config','prompt','resposta','falha']){
    const {ctx,box,el}=pagina();
    let callback,liberar,terminou;
    const respostaPendente=etapa==='resposta'||etapa==='falha';
    const trava=new Promise(ok=>liberar=ok);
    const fetch=ctx.fetch;
    ctx.fetch=async(url,op)=>{
      const acao=JSON.parse(op.body).action;
      if((etapa==='config'&&acao==='configGoogle')||(respostaPendente&&acao==='entrarGoogle'))await trava;
      if(etapa==='falha'&&acao==='entrarGoogle') throw new Error('rede');
      return fetch(url,op);
    };
    ctx.google=googleFalso({});
    ctx.google.accounts.id.initialize=op=>{
      if(op.auto_select){
        callback=op.callback;
        if(respostaPendente)callback({credential:'auto'});
      }
    };
    ctx.respostaGoogle=()=>({ok:true,json:async()=>({crachas:{dre:{token:'tardio'}}})});
    const iniciar=ctx.entradaAoAbrir;
    ctx.entradaAoAbrir=()=>terminou=iniciar();
    ctx.initApp();
    await new Promise(setImmediate);
    el('abrirSenha').onclick();
    assert.equal(el('loginForm').hidden,false);
    assert.equal(el('loginPass').focou,true);
    if(respostaPendente){
      el('loginPass').value='senha';
      await el('loginForm').onsubmit({preventDefault(){},target:{querySelector:()=>({disabled:false})}});
      assert.equal(box.get('impresilk_dre_cracha'),'por-senha');
    }
    liberar();
    if(etapa==='prompt')callback({credential:'auto'});
    await terminou;
    if(respostaPendente){
      assert.equal(box.get('impresilk_dre_cracha'),'por-senha');
      assert.equal(el('authOverlay').hidden,true);
    }else{
      assert.equal(ctx.pedidos.some(p=>p.action==='entrarGoogle'),false);
      assert.equal(box.has('impresilk_dre_cracha'),false);
      assert.equal(el('loginForm').hidden,false);
      assert.equal(ctx.entrou,undefined);
    }
    assert.equal(ctx.pedidos.filter(p=>p.action==='configGoogle').length,1);
    assert.equal(box.has('impresilk_google_sem_auto'),false);
  }
});
