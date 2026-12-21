with mapa as (
  select v->>'id' as membro,min(v->>'chave') as ficha
  from public.pcp_config_global p cross join lateral jsonb_array_elements(p.config->'vinculosRH') v
  where v->>'id' ~ '^[0-9]+$'
  group by v->>'id' having count(distinct v->>'chave')=1
), validos as (
  select m.membro,c.id as pessoa
  from mapa m join public.registros c on c.colecao='colaboradores' and c.id=m.ficha and not c.apagado
  where coalesce(c.registro->>'empresa','') in ('Impresilk','Universo','')
), ordens as (
  select p.id,p.registro r, (nullif(p.registro->>'finalizadaEm','')::timestamptz at time zone 'America/Sao_Paulo')::date as fim
  from public.pcp_registros p
  where p.colecao='os' and not p.apagado and jsonb_array_length(p.registro->'equipe')>0
  and nullif(p.registro->>'finalizadaEm','') is not null
  and coalesce(p.registro->>'statusERP','') not ilike '%cancel%'
  and (nullif(p.registro->>'baixaAutoERP','') is null or nullif(p.registro->'entregaLancada'->>'data','') is not null)
)
select o.id,o.r->>'numero' numero,o.fim as data,
  case when jsonb_typeof(o.r->'valorTotal')='number' then o.r->'valorTotal' end as valor,
  o.r->'retrabalho' as retrabalho,
  case when nullif(o.r->'entregaLancada'->>'data','') is not null then o.r->'entregaLancada'->>'data' end as "entregaLancada",
  array_agg(distinct v.pessoa) as "pessoaIds",jsonb_array_length(o.r->'equipe') as "tamanhoEquipe"
from ordens o cross join lateral jsonb_array_elements_text(o.r->'equipe') e
join validos v on v.membro=e
where o.fim>='2026-01-01' group by o.id,o.r,o.fim order by o.id
