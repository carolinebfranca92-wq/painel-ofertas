-- Após reconciliar o incidente e validar a versão que voltará a escrever.
begin;
set local lock_timeout = '5s';
do $$
declare t text;
begin
  foreach t in array array['tarefas','campanhas','metricas_diarias','decisoes'] loop
    execute format('drop trigger painel_pausa on public.%I', t);
  end loop;
end $$;
drop function painel_privado.pausar_gravacoes();
commit;
