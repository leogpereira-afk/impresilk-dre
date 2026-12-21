select t.key as titulo, c.id as pessoa
from public.config_global g
cross join lateral jsonb_each_text(g.config->'vinculosMubiTitulo') t
join public.registros c on c.colecao='colaboradores' and c.id=t.value and not c.apagado
where coalesce(c.registro->>'empresa','') in ('Impresilk','Universo','') and t.key ~ '^[0-9]+$'
order by t.key
