-- Contenção pós-v2. Aplicar somente com aprovação. Bloqueia também a integração.
begin;
set local lock_timeout = '5s';
create function painel_privado.pausar_gravacoes() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Gravações pausadas para manutenção.' using errcode = '55000';
end $$;
revoke all on function painel_privado.pausar_gravacoes() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['tarefas','campanhas','metricas_diarias','decisoes'] loop
    execute format('create trigger painel_pausa before insert or update or delete or truncate on public.%I
                    for each statement execute function painel_privado.pausar_gravacoes()', t);
  end loop;
end $$;
commit;
