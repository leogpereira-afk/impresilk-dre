select jsonb_build_array(
  id, registro->>'colaboradorId', registro->>'idMubi', registro->>'competencia',
  registro->>'dataPagamento', registro->>'pagoEm', registro->>'tipo', registro->'valor',
  registro->>'statusErp', registro->>'casadoPor', atualizado_em::date
) as e
from public.registros where not apagado and colecao='pagamentos'
and exists(select 1 from public.registros c where c.colecao='colaboradores' and not c.apagado
 and c.id=registros.registro->>'colaboradorId' and coalesce(c.registro->>'empresa','') in ('Impresilk','Universo',''))
order by id
