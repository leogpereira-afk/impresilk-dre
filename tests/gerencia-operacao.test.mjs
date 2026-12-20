import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {consultarGiro} from '../supabase/functions/dre-sync/giro.mjs';

const ler = f => fs.readFileSync(new URL('../'+f, import.meta.url),'utf8');
const window = {};
vm.runInNewContext(ler('gerencia-operacao.js'),{window});
const G=window.GOperacao;

const posicao='2026-12-20T14:00:00.000Z';
const dia=i=>new Date(Date.parse(posicao)+i*86400000).toISOString().slice(0,10);
const tit=(id,valor,delta,extra={})=>({id,valor,vencimento:dia(delta),...extra});
function servidor(pagar,recebiveis,bancos){
  const lidos=[];
  const from=t=>{
    let chave;
    return {
      select(){return this},
      eq(c,v){chave=v;return this},
      async maybeSingle(){
        lidos.push(chave);
        return {data:t==='painel_config_global'?{corte:'2025-01-01'}:{atualizado_em:posicao,valor:({pagar,recebiveis,bancos})[chave]}};
      },
      async order(){return {data:[]};}
    };
  };
  return {from,lidos};
}
const payload=(sb,detalhar=true)=>consultarGiro(sb,{detalhar},new Date(posicao));
const esc=v=>String(v??'').replaceAll('<','&lt;').replaceAll('>','&gt;');
function ctx({giro,params={},records=[],labels=['Dez/2026'],receber}={}){
  const botoes=[],destinos=[],fichas=[];
  return {params,records,botoes,destinos,fichas,f:{labels,atualizadoEm:posicao},periodo:labels[0],hoje:dia(0),
    load:key=>({data:key==='capitalGiro'?giro:receber}),
    money:v=>'R$ '+v.toFixed(2),esc,
    table:(h,rows)=>[h,...rows].map(row=>row.join(' | ')).join('\n'),
    select:(s,opts)=>esc(s+JSON.stringify(opts)),input:s=>esc(s),
    btn:(s,fn)=>{botoes.push([s,fn]);return esc(s);},
    go:(id,p={})=>destinos.push([id,p]),drawer:(s,html)=>fichas.push([s,html])};
}
const render=(id,c)=>{
  const p=G.pagina(id,c);
  assert.equal(p.cards.length,5);
  for(const card of p.cards)assert.equal(typeof card.detail(),'string');
  return p;
};
const linhas=()=>[
  tit('X',500,0,{pago:500,valorTitulo:1000,empresa:'Impresilk',fornecedor:'<svg>F'}),
  tit('X',500,0,{pago:500,valorTitulo:1000,empresa:'Universo',fornecedor:'<svg>F'}),
  tit('X',500,0,{pago:500,valorTitulo:1000,empresa:'Universo'}),
  tit('Y',100,-1),tit('Z',210,1),tit('D7',70.08,7),tit('D8',80,8),
  tit('D30',87,30),tit('D31',31,31),tit('antiga',900,-850),tit('sem',400,0,{vencimento:''}),
  tit('prevista',40,0,{tipo:'provisao'}),tit('convertida',210,1,{tipo:'provisao',tituloGeradoId:'Z'})
];
const clientes=()=>[
  tit('a',300,-1,{cliente:'Mesmo nome',cnpj:'11.222.333/0001-81',nf:'<script>',os:'O1,O2'}),
  tit('b',500,0,{cliente:'Cliente alterado',cnpj:'11222333000181',valorTitulo:1000,pago:500}),
  tit('c',200,1,{cliente:'Mesmo nome',cnpj:'00000000000000'}),
  tit('d',600,70,{cliente:'<svg>Outro',cnpj:'12345678911'})
];
test('Carteiras ampliadas usam posição, corte e horizonte próprios. Bancos e documentos são protegidos',async()=>{
  const sb=servidor(linhas(),clientes(),[{banco:'Banco A',conta:'98765432',saldo:100.22}]);
  const legado=await payload(sb,false);
  assert.ok(!legado.bancos && !legado.carteiras && !sb.lidos.includes('bancos'));
  const giro=await payload(sb), r=G.posicao(ctx({giro})),p=r.pagar;
  assert.equal(giro.bancos.itens[0].conta,'••••32');
  assert.doesNotMatch(JSON.stringify(giro),/11222333000181|11\.222\.333|98765432|12345678911|cnpj/i);
  assert.equal(giro.receber.totais.aberto,1000);
  assert.equal(r.receber.aberto,1600);
  assert.equal(r.receber.ate,dia(90));
  assert.equal(r.receber.hoje,500);
  assert.equal(r.receber.vencido,300);
  assert.equal(r.receber.proximos,200);
  assert.equal(r.receber.completa,true);
  assert.equal(p.ate,dia(60));
  assert.equal(p.completa,true);
  assert.equal(p.aberto,1578.08);
  assert.equal(p.vencido,100);
  assert.equal(p.hoje,1000);
  assert.equal(p.proximos,280.08);
  assert.equal(p.dados.repetidos,1);
  assert.equal(p.provisoes.length,1);
  assert.equal(p.provisoes[0].valor,40);
  assert.equal(p.antigas.length,1);
  assert.equal(p.semData.length,1);
  assert.equal(giro.semanas.semanas[0].pagar,1210);
  assert.equal(giro.semanas.semanas[0].previstas,40);
  assert.match(ler('supabase/functions/dre-sync/index.ts'),/body\.detalhar === true && !permissoes\.admin[\s\S]{0,120}detalhar:false/);
});
test('Posição de 201 títulos mantém o total independente e separa lista limitada da agenda',async()=>{
  const p=Array.from({length:201},(_,i)=>tit('p'+i,1,i%2));
  const sb=servidor(p,clientes());
  const antigo=ctx({giro:await payload(sb,false)});
  const parcial=render('pagar',antigo);
  assert.equal(parcial.cards[0].value,'R$ 201.00');
  assert.equal(parcial.cards[2].value,'Não apurado');
  assert.equal(parcial.cards[3].value,'Não apurado');
  assert.match(parcial.html,/200 de 201 títulos.*R\$ 1\.00/);
  const novo=ctx({giro:await payload(sb)});
  const todos=render('pagar',novo);
  assert.equal(todos.rows.length,204);
  assert.equal(todos.cards[2].value,'R$ 101.00');
  assert.equal(todos.cards[3].value,'R$ 100.00');
  assert.equal(novo.botoes.filter(([s])=>s==='Abrir').length,40);
  assert.equal(G.dashboard(novo)[1].value,'R$ 201.00');
});
test('Abas, filtros, pesquisa visual, exportação e grupos. Documento inválido não une homônimos',async()=>{
  const giro=await payload(servidor(linhas(),clientes()));
  const c=ctx({giro}), p=render('pessoas',c);
  assert.equal(p.cards[0].value,'1');
  assert.equal(p.cards[1].value,'R$ 1600.00');
  assert.equal(p.cards[4].value,'50,0%');
  assert.doesNotMatch(p.html,/<svg>|<script>/);
  const sem=render('pessoas',ctx({giro,params:{parte:'sem'}}));
  assert.equal(sem.cards[1].value,'R$ 800.00');
  const f=render('pessoas',ctx({giro,params:{papel:'pagar'}}));
  assert.equal(f.cards[1].value,'R$ 1578.08');
  assert.equal(f.cards[4].value,'Sem apuração');
  const filtro=render('receber',ctx({giro,params:{faixa:'vencido'}}));
  assert.equal(filtro.cards[0].value,'R$ 300.00');
  assert.equal(filtro.rows.length,4);
  const pesquisa=render('pagar',ctx({giro,params:{busca:'<svg>F'}}));
  assert.equal(pesquisa.cards[0].value,'R$ 1578.08');
  assert.equal(pesquisa.rows.length,5);
  const aberto=ctx({giro,params:{faixa:'hoje'}});
  render('receber',aberto);
  aberto.botoes.find(([s])=>s==='Abrir')[1]();
  assert.match(aberto.fichas[0][1],/Original.*1000\.00[\s\S]*Baixado.*500\.00/);
  aberto.botoes.find(([s])=>s==='Simular atraso de 7 dias')[1]();
  assert.equal(aberto.destinos[0][1].atrasoId,'b');
});
const evento=(id,valor,mais={})=>({data:dia(0),tituloId:'1',empresa:'Impresilk',natureza:'entrada',pagamentoId:id,valor,regraClassificacao:'v1',contaGerencial:'1.1',ordensServico:['A','B'],...mais});
const reg=eventos=>({eventos,label:'Dez/2026',trilhaClassificacao:{versao:'v1'},cells:[{code:'1',value:800},{code:'2',value:20.05}]});
test('Baixas parciais, múltiplas O.S., homônimo, transferência pareada, estorno e divergência de plano',()=>{
  const entrada=evento('p1',300), par={transferenciaId:'T1',transferenciaConfirmada:true};
  const r=reg([entrada,{...entrada,ordensServico:['C']},evento('p2',200),evento('p1',300,{empresa:'Universo'}),
    evento('s1',30.05,{natureza:'saida',contaGerencial:'2.12'}),evento('s2',-10,{natureza:'saida',contaGerencial:'2.1.1'}),
    evento('i1',100,par),evento('i2',100,{...par,natureza:'saida'})]);
  const c=ctx({records:[r]});
  const m=G.movimentos(c);
  assert.equal(m.itens.length,7);
  assert.equal(m.itens[0].ordensServico.length,3);
  assert.equal(m.entradas,800);
  assert.equal(m.saidas,20.05);
  assert.equal(m.liquido,779.95);
  assert.equal(m.suspeitas.length,1);
  const p=render('lancamentos',ctx({records:[r],params:{conta:'2.1'}}));
  assert.equal(p.cards[1].value,'R$ -10.00');
  assert.equal(p.rows.length,2);
  const semVersao=render('lancamentos',ctx({records:[{...r,trilhaClassificacao:null}]}));
  assert.equal(semVersao.cards[3].value,'Não apurado');
  const soResumo=render('lancamentos',ctx({records:[reg([])]}));
  assert.equal(soResumo.cards[0].value,'R$ 800.00');
  assert.equal(soResumo.cards[4].value,'Sem trilha');
});
test('Sem servidor e sem histórico mantêm os títulos dos quadros. Ausência não vira zero',()=>{
  for(const id of ['pagar','receber','pessoas','lancamentos']) {
    const p=render(id,ctx());
    assert.ok(p.cards.every(k=>k.value!=='R$ 0.00'));
  }
});

test('Mesmo identificador sem empresa preserva homônimos e elimina só cópias integrais',async()=>{
  const itens=[tit('1',500,0,{cliente:'Loja',nf:'A'}),tit('1',500,0,{cliente:'Loja',nf:'B'}),tit('2',100,-1)];
  const entrada=[...itens,...itens.map(x=>Object.fromEntries(Object.entries(x).reverse()))];
  const giro=await payload(servidor(entrada,entrada));
  const {pagar,receber}=G.posicao(ctx({giro}));
  for(const c of [pagar,receber]){
    assert.equal(c.aberto,1100);
    assert.equal(c.hoje,1000);
    assert.equal(c.quantidade,3);
    assert.equal(c.dados.repetidos,3);
    assert.equal(c.dados.colisoes,1);
    assert.equal(c.dados.qualidade,'Parcial');
    assert.equal(c.titulos.filter(t=>t.id==='1').length,2);
    assert.match(c.dados.avisos.join(' '),/Mantidas para conferência/);
  }
  assert.equal(giro.semanas.semanas[0].pagar,1000);
  assert.equal(giro.semanas.semanas[0].receber,1000);
});
