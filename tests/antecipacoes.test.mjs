import assert from 'node:assert/strict';
import vm from 'node:vm';
import test from 'node:test';
import {readFileSync} from 'node:fs';
const x={window:{}};
vm.runInNewContext(readFileSync(new URL('../antecipacoes.js',import.meta.url),'utf8'),x);
const A=x.window.AntecipacoesDRE;
const c={esc:s=>String(s).replaceAll('<','&lt;'),money:v=>'R$ '+v.toFixed(2),table:(h,t)=>[h,...t].map(r=>r.join(' ')).join('\n')};
const mov=(tipo,conta,centavos,baixa,incluido=true)=>({dia:'2026-03-08',tipo,conta,centavos,baixa,titulo:baixa,empresa:'A < B',conciliado:true,incluido});
const reg=()=>({label:'Mar/2026',qualidade:{de:'2026-03-01',ate:'2026-03-31'},cells:[
  {code:'1.4.3',value:200},{code:'1.4.3.1',value:200,name:'Adiantamento · Fonte A'},
  {code:'2.13.6',value:60},{code:'2.13.6.1',value:60,name:'Liquidação · Fonte A'},
  {code:'2.13.4',value:1.17},{code:'1.4',value:730},{code:'2.13.5',value:5}
],antecipacoes:{versao:1,movimentos:[
  mov('entrada','1.4.3.1',20000,'11'),mov('liquidacao','2.13.5.1',6000,'11'),
  mov('liquidacao','2.13.5.1',6000,'12',false),{...mov('juros','2.10.4',117,'13'),conciliado:false}
]}});
test('separa caixa, pagamentos excluídos, juros e conciliação, sem somar a conta mãe nem casar por valor',()=>{
  const r=reg(),antes=JSON.stringify(r),t=A.apurar([r]);
  assert.equal(t.dre.efeito,13883);
  assert.equal(t.erp.efeito,7883);
  assert.equal(t.fora.length,1);
  assert.equal(t.movimentos.filter(m=>m.canal==='Fonte A').length,3);
  const p=A.painel(c,[r]);
  for(const s of ['Fora da DRE','título 12','1 baixa sem conciliação','R$ 138.83','R$ 78.83','não informa a dívida','A &lt; B'])assert.ok(p.html.includes(s),s);
  assert.equal(p.rows.filter(r=>r[0]==='08/03/2026').length,4);
  assert.equal(JSON.stringify(r),antes);
});
test('período com mês faltante, dados duplicados e divergências bloqueia valor enganoso',()=>{
  assert.ok(A.apurar([reg(),null]).erro);
  assert.ok(A.apurar([reg(),reg()]).erro);
  const r=reg();r.cells[0].value=1;
  assert.match(A.painel(c,[r]).html,/diverge/);
  assert.equal(A.painel(c,[{}]).html,'');
});
test('ano inclui mês sem movimentação e preserva pagamentos de fora',()=>{
  const mes={label:'Fev/2026',cells:[],antecipacoes:{versao:1,movimentos:[]}};
  assert.match(A.painel(c,[mes]).html,/Sem antecipações/);
  assert.match(A.painel(c,[mes,reg()]).html,/Conferir mês a mês/);
  assert.equal(A.apurar([mes,reg()]).meses[1].fora.liquidacao,6000);
});
