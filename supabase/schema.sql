-- Painel do Grupo de Ofertas: esquema do banco (Supabase / Postgres)
-- Esquema histórico v1. Apenas para uma instalação vazia de teste. Em produção use a migração v2.

-- 1) Lista de pessoas autorizadas (allowlist)
create table if not exists public.membros (
  email text primary key,
  nome  text
);

-- 2) Funcao auxiliar: o usuario logado esta na lista?
create or replace function public.is_membro()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.membros m
    where lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.is_membro() from public;
revoke all on function public.is_membro() from anon;
grant execute on function public.is_membro() to authenticated;

-- 3) Tabelas
create table if not exists public.tarefas (
  id            bigint generated always as identity primary key,
  titulo        text not null,
  descricao     text,
  status        text not null default 'a_fazer' check (status in ('a_fazer','fazendo','esperando','feito')),
  prioridade    text not null default 'media'   check (prioridade in ('alta','media','baixa')),
  responsavel   text,
  prazo         date,
  fase          text,
  plataforma    text,
  ordem         int  not null default 0,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.metricas_diarias (
  data            date primary key,
  membros_wpp     int,
  membros_tg      int,
  entradas        int,
  saidas          int,
  posts_wpp       int,
  posts_tg        int,
  cliques         int,
  pedidos         int,
  comissao_shopee numeric(12,2),
  comissao_amazon numeric(12,2),
  comissao_ml     numeric(12,2),
  tempo_min       int,
  nota            text
);

create table if not exists public.campanhas (
  id           bigint generated always as identity primary key,
  nome         text not null,
  data         date not null,
  plataformas  text[] not null default '{}',
  preparo_dias int  not null default 7,
  status       text not null default 'planejar' check (status in ('planejar','preparar','executar','concluida')),
  comissao     numeric(12,2),
  aprendizados text
);

create table if not exists public.decisoes (
  id          bigint generated always as identity primary key,
  data        date not null default current_date,
  decisao     text not null,
  motivo      text,
  responsavel text
);

-- 4) Trigger: atualiza atualizado_em nas tarefas
create or replace function public.tg_atualizado_em()
returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists tarefas_atualizado_em on public.tarefas;
create trigger tarefas_atualizado_em
before update on public.tarefas
for each row execute function public.tg_atualizado_em();

-- 5) Seguranca: RLS ligado e politicas somente para membros
alter table public.membros          enable row level security;
alter table public.tarefas          enable row level security;
alter table public.metricas_diarias enable row level security;
alter table public.campanhas        enable row level security;
alter table public.decisoes         enable row level security;

-- membros: cada membro pode apenas LER a lista (sem editar pelo app)
drop policy if exists membros_select on public.membros;
create policy membros_select on public.membros
  for select to authenticated using (public.is_membro());

do $$
declare t text;
begin
  foreach t in array array['tarefas','metricas_diarias','campanhas','decisoes'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_membro())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_membro())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_membro()) with check (public.is_membro())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_membro())', t || '_delete', t);
  end loop;
end $$;

-- 6) Privilegios: anon nao recebe nada
revoke all on public.membros, public.tarefas, public.metricas_diarias, public.campanhas, public.decisoes from anon;
grant select on public.membros to authenticated;
grant select, insert, update, delete on public.tarefas, public.metricas_diarias, public.campanhas, public.decisoes to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on all sequences in schema public from anon;

-- 7) Realtime (opcional): permite ver mudancas das tarefas ao vivo
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tarefas') then
    alter publication supabase_realtime add table public.tarefas;
  end if;
end $$;
