-- Apenas em banco local descartável com as duas contas fictícias da documentação.
begin;
do $$ begin
  if (select count(*) from public.tarefas where titulo='legado' and versao=1) <> 1
     or not exists(select from public.campanhas where nome='legada' and versao=1)
     or not exists(select from public.decisoes where decisao='legada' and versao=1)
     or not exists(select from public.metricas_diarias where data='2026-01-01' and nota='legada' and versao=1)
     or (select count(*) from pg_publication_tables where pubname='supabase_realtime') <> 4 then
    raise exception 'Preservação ou publicação incompleta'; end if;
end $$;
set local role anon;
do $$ begin
  if has_table_privilege(current_user,'public.tarefas','select') then raise exception 'anon consegue ler'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000003"}',true);
do $$ begin
  if exists(select from public.tarefas) or exists(select from public.membros)
     or exists(select from public.campanhas) or exists(select from public.decisoes)
     or exists(select from public.metricas_diarias) then raise exception 'terceiro lê dados'; end if;
  begin
    insert into public.decisoes(decisao) values ('fictícia');
    raise exception 'terceiro gravou dados';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","is_anonymous":true}',true);
do $$ begin
  if public.is_membro() then raise exception 'sessão anônima aceita'; end if;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001"}',true);
insert into public.campanhas(nome,data,pedido_id) values ('compartilhada',current_date,'00000000-0000-4000-9000-000000000001');
do $$ begin
  begin
    insert into public.campanhas(nome,data) values ('sem chave de criação',current_date);
    raise exception 'cliente sem chave de criação gravou';
  exception when insufficient_privilege then null; end;
  if not public.is_membro() or (select count(*) from public.membros) <> 1 then raise exception 'acesso de Carol'; end if;
  if has_table_privilege(current_user,'public.membros','update') or
     has_table_privilege(current_user,'public.tarefas','truncate') or
     has_table_privilege(current_user,'public.campanhas','delete') or
     has_table_privilege(current_user,'public.painel_historico','insert,update,delete,truncate') then
     raise exception 'privilégio excessivo'; end if;
  begin
    insert into public.campanhas(nome,data,pedido_id) values ('repetida',current_date,'00000000-0000-4000-9000-000000000001');
    raise exception 'pedido duplicado';
  exception when unique_violation then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002"}',true);
do $$ begin
  update public.campanhas set status='preparar',versao=2 where nome='compartilhada' and versao=1;
  if not found then raise exception 'escrita compartilhada'; end if;
  update public.campanhas set status='executar',versao=2 where nome='compartilhada' and versao=1;
  if found then raise exception 'versão perdida'; end if;
  begin
    update public.campanhas set status='executar' where nome='compartilhada';
    raise exception 'cliente legado gravou';
  exception when serialization_failure then null; end;
  update public.campanhas set excluido_em=now(),versao=3 where nome='compartilhada' and versao=2;
  update public.campanhas set excluido_em=null,versao=4 where nome='compartilhada' and versao=3;
  if not exists(select from public.campanhas where nome='compartilhada' and versao=4 and excluido_em is null) then
    raise exception 'recuperação incompleta'; end if;
  if (select count(distinct operacao) from public.painel_historico where tabela='campanhas') <> 4
     or not exists(select from public.painel_historico where operacao='criação' and nome_autora='Carol')
     or not exists(select from public.painel_historico where operacao='recuperação' and nome_autora='Nathalia') then
    raise exception 'auditoria incompleta'; end if;
end $$;
rollback;
