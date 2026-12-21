with registros_rh as (
  select id,colecao,registro as r,atualizado_em from public.registros where not apagado
)
select c.id, c.r->>'nome' as nome, nullif(trim(c.r->>'matriculaEsocial'),'') as matricula,
  coalesce(j.r->>'nome',nullif(c.r->>'cargoLivre',''),nullif(c.r->>'funcao','')) as cargo,
  coalesce(a.r->>'nome',nullif(c.r->>'setor','')) as setor, g.r->>'nome' as gestor,
  s.r->>'nome' as situacao, c.r->>'empresa' as empresa,
  c.r->>'dataAdmissao' as admissao, c.r->>'dataDesligamento' as desligamento,
  case when length(regexp_replace(c.r->>'cpf','[^0-9]','','g'))=11 then
   encode(sha256(convert_to(':sal'||regexp_replace(c.r->>'cpf','[^0-9]','','g'),'utf8')),'hex') end as chave,
  case when c.r->>'idPessoa' ~ '^[0-9]{6}$' then
   encode(sha256(convert_to(':sal'||(c.r->>'idPessoa'),'utf8')),'hex') end as referencia,
  c.atualizado_em::date as atualizado
from registros_rh c
left join registros_rh a on a.colecao='areas' and a.id=c.r->>'areaId'
left join registros_rh j on j.colecao='cargos' and j.id=c.r->>'cargoId'
left join registros_rh s on s.colecao='status' and s.id=c.r->>'statusId'
left join registros_rh g on g.colecao='colaboradores' and g.id=c.r->>'gestorId'
where c.colecao='colaboradores' and coalesce(c.r->>'empresa','') in ('Impresilk', 'Universo', '')
order by c.id
