-- Somente a posição validada da Direção. O titular é cadastrado no ambiente,
-- nunca enviado pela rotina, e não há acesso via cliente do PostgREST.
create table public.dre_analises_diarias (
  id boolean primary key default true check(id),
  titular text not null check (length(titular)>0),
  corte date,
  atualizado_em timestamptz,
  pacote text,
  check ((corte is null and atualizado_em is null and pacote is null) or
         (corte is not null and atualizado_em is not null and pacote is not null))
);
alter table public.dre_analises_diarias enable row level security;
revoke all on public.dre_analises_diarias from public,anon,authenticated,service_role;
grant select on public.dre_analises_diarias to service_role;
grant update(corte,atualizado_em,pacote) on public.dre_analises_diarias to service_role;

create function public.dre_analises_permitido(p_usuario text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists(
    select 1 from public.dre_analises_diarias d
    join public.acesso_conta a on a.usuario=d.titular
    join public.dre_config_global g on g.id
    where d.id and d.titular=p_usuario and a.ativo
      and (a.valido_ate is null or a.valido_ate>=(now() at time zone 'America/Sao_Paulo')::date)
      and g.config->'permissoes'->>p_usuario='admin'
      and exists(select 1 from public.acesso_papel p where p.conta_id=a.id and p.sistema='dre' and p.ativo)
      and exists(select 1 from public.acesso_papel p where p.conta_id=a.id and p.sistema='rh' and p.ativo and p.papel='ADMIN_RH')
  );
$$;

-- Fontes do painel em lotes determinísticos. Nenhum texto é executado como SQL.
create function public.dre_analises_lote(p_fonte text,p_corte date,p_offset integer,p_sal text)
returns jsonb language plpgsql stable security invoker set search_path = '' as $fn$
declare lote jsonb;
begin
  if p_corte is null or p_corte <> (now() at time zone 'America/Sao_Paulo')::date
     or p_offset is null or p_offset not between 0 and 500000
     or p_sal is null or p_sal !~ '^[a-f0-9]{64}$'
  then raise exception 'Intervalo inválido'; end if;
  case p_fonte
    when 'os' then
      select coalesce(jsonb_agg(to_jsonb(reg)),'[]'::jsonb) into lote from (

        select id,numero,cliente,vendedor,data,bruto,desconto,valor,itens,
               comercial->>'clienteId' as cid, comercial->>'tipo' as tipo,
               comercial->>'dataAprovacao' as aprovacao,comercial->>'empresaNome' as empresa,
               comercial->>'unidadesConfirmadas' as unidades,atualizado_em as atualizacao
        from public.painel_ordens
        where left(comercial->>'dataAprovacao',10) between '2026-01-01' and to_char(p_corte,'YYYY-MM-DD')
          and comercial->>'tipo' in ('Normal','Parcial')
          and comercial->>'valorConfirmado'='true'
          and comercial->>'cancelada'='false'
        order by id
        limit 400 offset p_offset
      ) reg;
    when 'orc' then
      select coalesce(jsonb_agg(to_jsonb(reg)),'[]'::jsonb) into lote from (
        select j->>'id' id,j->>'numero' numero,j->>'clienteId' cid,j->>'vendedorNome' vendedor,
               j->>'dataCadastro' data,j->>'dataFechamento' fim,j->>'situacao' situacao,
               j->>'valor' valor,j->>'custo' custo,j->>'desconto' desconto,
               j->>'valorBruto' bruto,j->>'empresaNome' empresa,atualizado_em as atualizacao
        from public.painel_cache cross join lateral jsonb_array_elements(valor) j
        where chave='orcamentos' and left(j->>'dataCadastro',10) between '2026-01-01' and to_char(p_corte,'YYYY-MM-DD')
        order by j->>'id'
        limit 400 offset p_offset
      ) reg;
    when 'pessoas' then
      select coalesce(jsonb_agg(to_jsonb(reg)),'[]'::jsonb) into lote from (
        with registros_rh as (
          select id,colecao,registro as r,atualizado_em from public.registros where not apagado
        )
        select c.id, c.r->>'nome' as nome, nullif(trim(c.r->>'matriculaEsocial'),'') as matricula,
          coalesce(j.r->>'nome',nullif(c.r->>'cargoLivre',''),nullif(c.r->>'funcao','')) as cargo,
          coalesce(a.r->>'nome',nullif(c.r->>'setor','')) as setor, g.r->>'nome' as gestor,
          s.r->>'nome' as situacao, c.r->>'empresa' as empresa,
          c.r->>'dataAdmissao' as admissao, c.r->>'dataDesligamento' as desligamento,
          case when length(regexp_replace(c.r->>'cpf','[^0-9]','','g'))=11 then
           encode(sha256(convert_to(p_sal||regexp_replace(c.r->>'cpf','[^0-9]','','g'),'utf8')),'hex') end as chave,
          case when c.r->>'idPessoa' ~ '^[0-9]{6}$' then
           encode(sha256(convert_to(p_sal||(c.r->>'idPessoa'),'utf8')),'hex') end as referencia,
          c.atualizado_em::date as atualizado
        from registros_rh c
        left join registros_rh a on a.colecao='areas' and a.id=c.r->>'areaId'
        left join registros_rh j on j.colecao='cargos' and j.id=c.r->>'cargoId'
        left join registros_rh s on s.colecao='status' and s.id=c.r->>'statusId'
        left join registros_rh g on g.colecao='colaboradores' and g.id=c.r->>'gestorId'
        where c.colecao='colaboradores' and coalesce(c.r->>'empresa','') in ('Impresilk', 'Universo', '')
        order by c.id
        limit 400 offset p_offset
      ) reg;
    when 'vinculos' then
      select coalesce(jsonb_agg(to_jsonb(reg)),'[]'::jsonb) into lote from (
        select t.key as titulo, c.id as pessoa
        from public.config_global g
        cross join lateral jsonb_each_text(g.config->'vinculosMubiTitulo') t
        join public.registros c on c.colecao='colaboradores' and c.id=t.value and not c.apagado
        where coalesce(c.registro->>'empresa','') in ('Impresilk','Universo','') and t.key ~ '^[0-9]+$'
        order by t.key
        limit 400 offset p_offset
      ) reg;
    when 'eventos' then
      select coalesce(jsonb_agg(to_jsonb(reg)),'[]'::jsonb) into lote from (
        select jsonb_build_array(
          id, registro->>'colaboradorId', registro->>'idMubi', registro->>'competencia',
          registro->>'dataPagamento', registro->>'pagoEm', registro->>'tipo', registro->'valor',
          registro->>'statusErp', registro->>'casadoPor', atualizado_em::date
        ) as e
        from public.registros where not apagado and colecao='pagamentos'
        and exists(select 1 from public.registros c where c.colecao='colaboradores' and not c.apagado
         and c.id=registros.registro->>'colaboradorId' and coalesce(c.registro->>'empresa','') in ('Impresilk','Universo',''))
        order by id
        limit 400 offset p_offset
      ) reg;
    when 'entregas' then
      select coalesce(jsonb_agg(to_jsonb(reg)),'[]'::jsonb) into lote from (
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
        where o.fim between '2026-01-01' and p_corte group by o.id,o.r,o.fim order by o.id
        limit 400 offset p_offset
      ) reg;
    else raise exception 'Fonte inválida';
  end case;
  return lote;
end;
$fn$;
revoke all on function public.dre_analises_permitido(text),public.dre_analises_lote(text,date,integer,text) from public,anon,authenticated;
grant execute on function public.dre_analises_permitido(text),public.dre_analises_lote(text,date,integer,text) to service_role;
notify pgrst,'reload schema';
