import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lerFontesCompetencia} from '../supabase/functions/dre-sync/fontes-competencia.mjs';

const agora=new Date('2026-02-20T15:00:00Z');
const mes='2026-02', ate='2026-02-20', em=ate+'T14:00:00Z';
const entrega=(numero='51',valor=12.34,data=ate)=>({numero,valor,data,cliente:'Dado privado'});
const pacote=(os=[entrega()],extra={})=>({chave:'entregues:'+mes,valor:{v:3,em,mes,total:os.length,os,...extra}});
const linha=empresa=>({empresa,mes,ate,atualizado_em:em,dados:{
  producao:10001,revenda:1002,servicos:2020,outras:505,nfe:2,nfse:1,revisar:1,canceladas:3,extra:'Dado privado'
}});
const fiscais=()=>['impresilk','universo'].map(linha);
function banco(pcp=[pacote()],fiscal=fiscais()){
  const queries=[];
  return {queries,from(tabela){
    const registros={pcp_meta:pcp,painel_fiscal_meses:fiscal}[tabela];
    assert.ok(registros);
    return {select(campos){
      const filtros=[];
      queries.push({tabela,campos,filtros});
      return {in(k,vs){filtros.push([k,vs]);return this;},
        then(ok,fail){
          if(registros instanceof Error)return fail(registros);
          if(!Array.isArray(registros))return ok(registros);
          return ok({data:registros.filter(r=>filtros.every(([k,vs])=>vs.includes(r[k]))),error:null});
        }};
    }};
  }};
}
const ler=async(...args)=>(await lerFontesCompetencia(banco(...args),2026,agora))[mes];

test('dois CNPJs, centavos fiscais e reais do PCP, sem expor clientes ou misturar outras notas',async()=>{
  const sb=banco([pacote([entrega(),entrega(52,0.30000000000000004)])],[...fiscais(),linha('terceira')]);
  const dados=await lerFontesCompetencia(sb,'2026',agora);
  assert.deepEqual(Object.keys(dados),['2026-01',mes]);
  assert.equal(sb.queries.length,2);
  assert.deepEqual(sb.queries.find(x=>x.tabela==='pcp_meta').filtros,[['chave',['entregues:2026-01','entregues:2026-02']]]);
  assert.doesNotMatch(JSON.stringify(dados),/Dado privado|cliente|numero/);
  const {entregas:e,fiscal:f,avisos}=dados[mes];
  assert.equal(e.valor,12.64);assert.equal(e.quantidade,2);assert.equal(e.escopoComprovado,false);
  assert.equal(f.produtos,220.06);assert.equal(f.servicos,40.4);assert.equal(f.valor,260.46);
  assert.equal(f.outras,10.1);assert.equal(f.quantidade,6);assert.equal(f.revisar,2);assert.equal(f.canceladas,6);
  assert.equal(e.ate,ate);assert.equal(f.ate,ate);assert.ok(e.parcial&&f.parcial);
  assert.match(avisos.join(' '),/CNPJ/);assert.match(avisos.join(' '),/revis/i);
  assert.equal(dados['2026-01'].fiscal,null);assert.equal(dados['2026-01'].entregas,null);
});

test('mês bissexto, virada de Brasília e corte do PCP pela coleta, sem projetar o restante',async()=>{
  const fev='2024-02',ultimo=fev+'-29',coleta='2024-03-01T01:01:00+00:00';
  const p={chave:'entregues:'+fev,valor:{v:2,em:coleta,os:[entrega(5,1,ultimo)]}};
  const rows=fiscais().map(x=>({...x,mes:fev,ate:ultimo,atualizado_em:coleta}));
  const dados=await lerFontesCompetencia(banco([p],rows),2024,new Date('2024-03-01T02:59:59Z'));
  assert.equal(Object.keys(dados).length,2);
  assert.equal(dados[fev].fiscal.parcial,false);assert.equal(dados[fev].entregas.ate,ultimo);
  p.valor.os[0].data=fev+'-05';p.valor.em=fev+'-09T15:00:00Z';
  const parcial=(await lerFontesCompetencia(banco([p],rows),2024,agora))[fev];
  assert.equal(parcial.entregas.ate,fev+'-09');assert.equal(parcial.entregas.parcial,true);
  assert.match(parcial.avisos.join(' '),/corte/i);
});

test('sem consolidar só uma empresa, repetir CNPJ ou juntar cortes diferentes',async()=>{
  const [a,b]=fiscais();
  for(const fs of [[a],[a,a],[a,b,b],[a,{...b,ate:'2026-02-19'}],[a,{...b,ate:'2026-02-29'}],
      [a,{...b,dados:{...b.dados,servicos:null}}],[a,{...b,dados:{...b.dados,nfse:0.1}}],
      [a,{...b,atualizado_em:'2026-02-19T09:00:00Z'}]]){
    const r=await ler(undefined,fs);
    assert.equal(r.fiscal,null);assert.equal(r.entregas.valor,12.34);assert.ok(r.avisos.length);
  }
});

test('PCP com versão, mês, data, total, duplicidade ou valor inválidos não gera receita',async()=>{
  for(const ps of [[pacote([])],[pacote(),pacote()],[pacote([entrega(),entrega()])],
      [pacote(undefined,{v:1})],[pacote(undefined,{mes:'2026-01'})],[pacote(undefined,{total:2})],
      [pacote(undefined,{em:'2026-02-21T07:00:00Z'})],[pacote(undefined,{em:'2026-02-19T11:00:00Z'})],
      [pacote([entrega(3,123,'2026-02-29')])],[pacote([entrega(3,1,'2026-01-05')])],
      [pacote([entrega(12,null)])],[pacote([entrega('',15)])],[pacote([entrega('12',1.001)])]]){
    const r=await ler(ps);
    assert.equal(r.entregas,null);assert.equal(r.fiscal.valor,260.46);
  }
});

test('mesma O.S. em dois meses exige revisão antes de somar os períodos',async()=>{
  const jan={chave:'entregues:2026-01',valor:{v:2,em,os:[entrega(51,19,'2026-01-31')]}};
  const dados=await lerFontesCompetencia(banco([jan,pacote()]),2026,agora);
  for(const r of Object.values(dados)){
    assert.equal(r.entregas,null);
    assert.match(r.avisos.join(' '),/mais de um mês|meses diferentes/i);
  }
});

test('sem zeros por falha de leitura, sem vazar erros técnicos e sem consultar ano futuro',async()=>{
  const erro=Error('Dado privado');
  const falha=await ler(erro,{error:erro,data:fiscais()});
  assert.equal(falha.fiscal,null);assert.equal(falha.entregas,null);
  assert.ok(falha.avisos.length>=2);assert.doesNotMatch(JSON.stringify(falha),/Dado privado/);
  const sb=banco();
  assert.deepEqual(await lerFontesCompetencia(sb,2027,agora),{});
  await assert.rejects(lerFontesCompetencia(sb,'2026-02',agora),/ano/i);
  assert.equal(sb.queries.length,0);
});
