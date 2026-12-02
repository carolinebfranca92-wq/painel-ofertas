-- Executar uma vez, sobre o esquema existente, após aprovação.
begin;
set local lock_timeout = '5s';
lock table public.membros in share row exclusive mode;

alter table public.membros add column user_id uuid unique references auth.users(id);
update public.membros m set user_id = u.id from auth.users u
where lower(m.email) = lower(u.email) and u.email_confirmed_at is not null
  and not coalesce(u.is_anonymous, false);
do $$
begin
  if (select count(*) from public.membros) <> 2 or
     (select count(distinct case when lower(nome) in ('carol','caroline') then 'caroline'
                                 when lower(nome) = 'nathalia' then 'nathalia' end)
      from public.membros where user_id is not null) <> 2 then
    raise exception 'Confira os dois membros e suas contas confirmadas antes de migrar.';
  end if;
end $$;
alter table public.membros alter user_id set not null;

create schema painel_privado;
revoke all on schema painel_privado from public, anon, authenticated;
grant usage on schema painel_privado to authenticated;
-- O predicado de membros só consulta a própria linha, sem recursão.
drop policy membros_select on public.membros;
create policy membros_select on public.membros for select to authenticated
using (user_id = (select auth.uid()) and not coalesce((select auth.jwt()) ->> 'is_anonymous','false')::boolean);
revoke all on public.membros from public, anon, authenticated;
grant select on public.membros to authenticated;

create or replace function public.is_membro() returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists(select 1 from public.membros where user_id = (select auth.uid()))
$$;
alter function public.tg_atualizado_em() set search_path = '';
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

create table public.painel_links (
  chave text primary key check (chave in ('LINK_PLANILHA','LINK_TELEGRAM','LINK_GRUPO_WPP','LINK_GUIA')),
  url text not null check (url ~ '^https://')
);
create table public.painel_historico (
  id bigint generated always as identity primary key,
  instante timestamptz not null default clock_timestamp(),
  tabela text not null, chave text not null, operacao text not null,
  autora uuid, nome_autora text, origem text not null,
  anterior jsonb, posterior jsonb
);
alter table public.painel_links enable row level security;
alter table public.painel_historico enable row level security;
revoke all on public.painel_links, public.painel_historico from public, anon, authenticated;
grant select on public.painel_links, public.painel_historico to authenticated;
create policy links_equipe on public.painel_links for select to authenticated using ((select public.is_membro()));
create policy historico_equipe on public.painel_historico for select to authenticated using ((select public.is_membro()));

create function painel_privado.versionar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.versao <> old.versao + 1 then
    raise exception 'Conflito de versão. Recarregue o registro.' using errcode='40001';
  end if;
  if old.excluido_em is null and new.excluido_em is not null then
    new.excluido_em := clock_timestamp();
  end if;
  return new;
end $$;

create function painel_privado.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  antes jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  depois jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  autor uuid := auth.uid();
  acao text := case when tg_op='INSERT' then 'criação' when tg_op='DELETE' then 'exclusão física'
    when antes->>'excluido_em' is null and depois->>'excluido_em' is not null then 'exclusão'
    when antes->>'excluido_em' is not null and depois->>'excluido_em' is null then 'recuperação'
    else 'edição' end;
begin
  insert into public.painel_historico(tabela,chave,operacao,autora,nome_autora,origem,anterior,posterior)
  values(tg_table_name,coalesce(depois,antes)->>tg_argv[0],acao,autor,(select nome from public.membros where user_id=autor),
         case when autor is not null then 'membro' else 'integração/administração' end,antes,depois);
  return null;
end $$;
revoke all on function painel_privado.auditar(), painel_privado.versionar() from public, anon, authenticated;

do $$
declare t text; pk text; campos text; seq text;
begin
  foreach t in array array['tarefas','metricas_diarias','campanhas','decisoes'] loop
    pk := case when t='metricas_diarias' then 'data' else 'id' end;
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into campos
    from information_schema.columns where table_schema='public' and table_name=t
      and column_name not in (pk,'criado_em','atualizado_em');
    execute format('alter table public.%I add column versao bigint not null default 1,
                    add column excluido_em timestamptz, add column pedido_id uuid unique',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select, insert (%s, pedido_id %s), update (%s, versao, excluido_em)
                    on public.%I to authenticated',campos,case when pk='data' then ', data' else '' end,campos,t);
    if pk='id' then
      seq := pg_get_serial_sequence(format('public.%I',t),'id');
      execute format('revoke all on sequence %s from public, anon, authenticated',seq);
      execute format('grant usage on sequence %s to authenticated',seq);
    end if;
    execute format('alter policy %I on public.%I with check ((select public.is_membro()) and pedido_id is not null)',
                   t || '_insert', t);
    execute format('drop policy %I on public.%I', t || '_delete', t);
    execute format('create trigger painel_versao before update on public.%I for each row execute function painel_privado.versionar()',t);
    execute format('create trigger painel_historico after insert or update or delete on public.%I for each row execute function painel_privado.auditar(%L)',t,pk);
    if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I',t);
    end if;
  end loop;
end $$;
revoke all on sequence public.painel_historico_id_seq from public, anon, authenticated;
commit;
