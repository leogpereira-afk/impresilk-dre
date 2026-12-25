import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {createHmac} from 'node:crypto';
import {gravarCompetencia,consultarCompetencia,ErroCompetencia} from '../supabase/functions/dre-sync/competencia-coleta.mjs';
import {carregarCors} from './cors-vm.mjs';

const agora=new Date('2025-02-20T18:00:00Z'), colecao='competencia-gerencial';
const item={codigo:'2.1.4',origem:'2.1.4',nome:'Salários',n:2,centavos:250010,pendente:false};
const mes={mes:'2025-02',desde:'2024-01-01',ate:'2025-02-19',linhas:[item]};
const row=(registro=mes)=>({id:registro.mes,colecao,registro,atualizado_em:'2025-02-19T21:00:00Z'});
function memoria(inicio=[]){
  const rows=structuredClone(inicio);
  return {rows,escritas:0,queda:false,corrida:false,
    rpc:async()=>({data:false}),
    from(tabela){
      const sb=this, filtros=[];
      let op,linha;
      const q={
        select(){return q;},eq(k,v){filtros.push(r=>r[k]===v);return q;},
        in(k,vs){filtros.push(r=>vs.includes(r[k]));return q;},
        update(v){op='update';linha=v;return q;},insert(v){op='insert';linha=v;return q;},
        maybeSingle:async()=>({data:{config:{}}}),
        then(ok,fail){
          if(tabela!=='dre_registros')return ok({data:[]});
          if(sb.queda)return fail(Error('Dados privados de diagnóstico'));
          if(op&&sb.corrida)return ok({data:[],error:null});
          const encontrados=rows.filter(r=>filtros.every(f=>f(r)));
          if(!op)return ok({data:encontrados.map(r=>({...r,ate:r.registro.ate}))});
          sb.escritas++;
          if(op==='insert'){
            if(rows.some(r=>r.id===linha.id&&r.colecao===linha.colecao))return ok({error:{code:'23505'}});
            rows.push(linha);return ok({data:[linha]});
          }
          for(const r of encontrados)Object.assign(r,linha);
          return ok({data:encontrados});
        }
      };
      return q;
    }
  };
}
const gravar=(sb,...meses)=>gravarCompetencia(sb,{meses},agora);

test('controle de versão por mês, gastos em centavos intactos e coleção do caixa preservada',async()=>{
  const caixa={...row(),colecao:'os'};
  const sb=memoria([caixa]);
  const agregado={...mes,linhas:[item,{...item,pendente:true,centavos:0},
    {...item,codigo:'2.99',origem:'',nome:'Sem plano de contas'},
    {...item,codigo:'2.99',origem:'2',nome:'Sem plano de contas'}]};
  assert.equal((await gravar(sb,agregado)).ok,true);
  assert.equal(sb.rows.length,2);assert.deepEqual(sb.rows[0],caixa);
  assert.equal(sb.rows[1].colecao,colecao);
  const novo={...agregado,ate:'2025-02-20'};
  await gravar(sb,novo);
  assert.equal(sb.rows.length,2);
  const r=await consultarCompetencia(sb,2025,agora);
  assert.equal(r.ok,true);assert.equal(r.versao,1);
  assert.deepEqual(Object.keys(r.meses),['2025-01','2025-02']);
  assert.equal(r.meses['2025-01'].gastos,null);
  const res=r.meses[mes.mes].gastos;
  assert.deepEqual(res,{...novo,em:sb.rows[1].atualizado_em});
  assert.equal(r.meses[mes.mes].entregas,null);assert.equal(r.meses[mes.mes].fiscal,null);
});

test('toda entrada do lote passa pela validação antes de qualquer gravação',async()=>{
  const sb=memoria(),anterior={...mes,mes:'2025-01'};
  for(const pacote of [[],Array(14).fill(mes),[mes,mes],
    ...[{mes:'2025-13'},{desde:'2025-02-01'},{desde:'2024-12-02'},{ate:'2025-02-29'},{ate:'2025-02-21'},
       {ate:'2025-01-31'},{linhas:[]},{linhas:[item,item]},{linhas:'inválido'},{detalhe:'privado'}]
       .map(patch=>[{...mes,...patch}]),[anterior,{...mes,ate:'2025-02-20'}],
    ...[{codigo:'1.1'},{origem:'1'},{centavos:1.2},{centavos:-1},{n:0},{n:'2'},{pendente:1},
        {origem:'',codigo:'2.1'},{nome:''},{nome:'documento 111.222.333-44'},{nome:'x@exemplo.com'},
        {nome:'<script>'},{fornecedor:'privado'},{tituloId:1},{pagamentos:[]}]
        .map(patch=>[anterior,{...mes,linhas:[{...item,...patch}]}])]){
    await assert.rejects(gravar(sb,...pacote),e=>e instanceof ErroCompetencia&&e.status===400);
  }
  assert.equal(sb.escritas,0);
});

test('títulos reservados são mascarados por código gerencial na gravação e na leitura',async()=>{
  const sb=memoria(),linhas=['2.14.3.4.1','2.14.3.40','2.14','2.5.1','2.4.5','2.13.6.1','2.4.50','2.5.30']
    .map((codigo,i)=>({...item,codigo,origem:'2.8.'+i,nome:i===6?'Avenida privada':i===7?'Outros':'Nome privado'}));
  const esperado=['Investimento','Dívida','Movimentação de sócios','Ocupação e utilidades',
    'Tributos e taxas','Dívida financeira','Conta reservada','Outros'];
  await gravar(sb,{...mes,linhas});
  assert.deepEqual(sb.rows[0].registro.linhas.map(x=>x.nome),esperado);
  sb.rows[0].registro.linhas=linhas;
  const leitura=await consultarCompetencia(sb,2025,agora);
  assert.deepEqual(leitura.meses[mes.mes].gastos.linhas.map(x=>x.nome),esperado);
  assert.doesNotMatch(JSON.stringify(leitura),/privad/i);
});

test('corte anterior e conflito concorrente são recusados',async()=>{
  const sb=memoria([row({...mes,ate:'2025-02-20'})]);
  await assert.rejects(gravar(sb,{...mes,mes:'2025-01'},mes),{status:409});
  assert.equal(sb.escritas,0);
  sb.corrida=true;
  await assert.rejects(gravar(sb,{...mes,ate:'2025-02-20'}),{status:409});
  assert.equal(sb.escritas,0);
});

test('ano inválido e armazenamento contaminado ou indisponível não vazam dados',async()=>{
  const sb=memoria([row({...mes,linhas:[{...item,cliente:'Privado'}]})]);
  for(const ano of [0,2026,'2025-02',null,['2025']])await assert.rejects(consultarCompetencia(sb,ano,agora),{status:400});
  for(const queda of [false,true]){
    sb.queda=queda;
    const r=await consultarCompetencia(sb,2025,agora);
    assert.equal(r.meses[mes.mes].gastos,null);
    assert.doesNotMatch(JSON.stringify(r),/privad|cliente/i);
    assert.match(r.meses[mes.mes].avisos.join(' '),/gastos/i);
  }
  await assert.rejects(gravar(sb,mes),e=>e.status===503&&!e.message.includes('privados'));
});

function servidor(){
  let handler;
  const env={DRE_COLLECTOR_TOKEN:'coletor-de-teste',DRE_TOKEN:'backup-de-teste',EQUIPE_JWT_SECRET:'segredo-de-teste-local'};
  const sb=memoria();
  const ctx={Deno:{env:{get:k=>env[k]||''},serve:f=>{handler=f;}},createClient:()=>sb,consultarCompetencia,gravarCompetencia,ErroCompetencia,
    Request,Response,TextEncoder,TextDecoder,atob,btoa,console,crypto:globalThis.crypto};
  vm.createContext(ctx);
  carregarCors(ctx);
  const src=fs.readFileSync(new URL('../supabase/functions/dre-sync/index.ts',import.meta.url),'utf8').replace(/^import .*;$/mg,'');
  vm.runInContext(stripTypeScriptTypes(src),ctx);
  const login=(sis='dre',exp=Math.floor(Date.now()/1000)+60)=>{
    const h=Buffer.from('{"alg":"HS256"}').toString('base64url');
    const p=Buffer.from(JSON.stringify({sis,sub:'teste',papel:'admin',exp})).toString('base64url');
    return {authorization:'Bearer '+h+'.'+p+'.'+createHmac('sha256',env.EQUIPE_JWT_SECRET).update(h+'.'+p).digest('base64url')};
  };
  return {sb,login,async call(body,headers={}){
    const r=await handler(new Request('https://fixture/dre-sync',{method:'POST',headers,body:JSON.stringify(body)}));
    return {status:r.status,body:await r.json()};
  }};
}
test('só o coletor grava, só o crachá vigente da DRE lê, o backup não usa as duas ações',async()=>{
  const {sb,login,call}=servidor(),coletor={'x-token':'coletor-de-teste'};
  const gravacao={action:'competenciaColeta',meses:[mes]},leitura={action:'competenciaFontes',ano:2025};
  for(const h of [{},{'x-token':'backup-de-teste'},login('pcp'),login('dre',1),login('dre',null)]){
    assert.ok([401,403].includes((await call(gravacao,h)).status));
    assert.ok([401,403].includes((await call(leitura,h)).status));
  }
  assert.equal((await call(gravacao,login())).status,403);
  assert.equal((await call(leitura,coletor)).status,403);
  assert.equal((await call({...leitura,ano:'x'},login())).status,400);
  assert.equal(sb.escritas,0);
  assert.equal((await call(gravacao,coletor)).status,200);
  const leituraOK=await call(leitura,login());
  assert.equal(leituraOK.status,200);assert.equal(leituraOK.body.meses[mes.mes].gastos.linhas[0].centavos,250010);
  assert.equal(sb.escritas,1);
});
