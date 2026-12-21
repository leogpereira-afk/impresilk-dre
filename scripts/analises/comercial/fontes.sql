-- Somente leitura. No Supabase do Painel Comercial, exportar em NDJSON
-- privado, um objeto por registro, com os nomes assinalados em cada SELECT.
-- $1::date = corte inclusivo em America/Sao_Paulo, igual ao do GET do Mubisys.
-- Paginar com ordenação estável. Conferir cobertura antes de consolidar.

-- os.ndjson
select id,numero,cliente,vendedor,data,bruto,desconto,valor,itens,
       comercial->>'clienteId' as cid, comercial->>'tipo' as tipo,
       comercial->>'dataAprovacao' as aprovacao,comercial->>'empresaNome' as empresa,
       comercial->>'unidadesConfirmadas' as unidades,atualizado_em as atualizacao
from public.painel_ordens
where left(comercial->>'dataAprovacao',10) between '2026-01-01' and to_char($1::date,'YYYY-MM-DD')
  and comercial->>'tipo' in ('Normal','Parcial')
  and comercial->>'valorConfirmado'='true'
  and comercial->>'cancelada'='false'
order by id;

-- orc.ndjson
select j->>'id' id,j->>'numero' numero,j->>'clienteId' cid,j->>'vendedorNome' vendedor,
       j->>'dataCadastro' data,j->>'dataFechamento' fim,j->>'situacao' situacao,
       j->>'valor' valor,j->>'custo' custo,j->>'desconto' desconto,
       j->>'valorBruto' bruto,j->>'empresaNome' empresa,atualizado_em as atualizacao
from public.painel_cache cross join lateral jsonb_array_elements(valor) j
where chave='orcamentos' and left(j->>'dataCadastro',10) between '2026-01-01' and to_char($1::date,'YYYY-MM-DD')
order by j->>'id';
