-- Tests für Auftrag 17 (Beide/Alle, Zusammen gemacht, Überspringen)
\set ON_ERROR_STOP 1
set timezone = 'Europe/Zurich';

create or replace function pg_temp.als(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), false);
  if p_user is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;
create or replace function pg_temp.erwarte(p_ok boolean, p_text text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FEHLGESCHLAGEN: %', p_text; end if;
  raise notice 'ok: %', p_text;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('c3000000-0000-0000-0000-00000000000a', 'ria17@test'),
  ('c3000000-0000-0000-0000-00000000000b', 'tim17@test'),
  ('c3000000-0000-0000-0000-00000000000c', 'fremd17@test');

select pg_temp.als('c3000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh_f', public.create_household('Fremd', 'Fremd')::text;
select pg_temp.als('c3000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('WG R', 'Ria')::text;
reset role;
insert into ctx select 'ria', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Ria';
with m as (insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'c3000000-0000-0000-0000-00000000000b', 'Tim') returning id)
insert into ctx select 'tim', id::text from m;
select pg_temp.als('c3000000-0000-0000-0000-00000000000a');

-- L2: "Alle" – ohne feste Person, wer abhakt, bekommt die Gutschrift, danach wieder für alle
with t as (insert into tasks (household_id, title, effort, assignment, assignee_id, repeat_unit, repeat_every, due_on)
           values (pg_temp.c('hh'), 'Abfall', 'm', 'all', pg_temp.c('ria'), 'week', 1, current_date) returning id)
insert into ctx select 'all', id::text from t;
select pg_temp.erwarte((select assignee_id is null and assignment = 'all' from tasks where id = pg_temp.c('all')), 'Alle: niemand fest zugeteilt');
select pg_temp.als('c3000000-0000-0000-0000-00000000000b');
insert into ctx select 'c1', public.complete_task(pg_temp.c('all'))::text;
select pg_temp.erwarte((select member_id = pg_temp.c('tim') and points = 2 from completions where id = pg_temp.c('c1')), 'Alle: Gutschrift an Tim, der abgehakt hat');
select pg_temp.erwarte((select assignee_id is null and due_on > current_date from tasks where id = pg_temp.c('all')), 'Alle: nächstes Mal wieder für alle');

-- L2: Zusammen gemacht
insert into ctx select 'c2', public.share_completion(pg_temp.c('c1'), pg_temp.c('ria'))::text;
select pg_temp.erwarte((select member_id = pg_temp.c('ria') and points = 2 and together_of = pg_temp.c('c1') from completions where id = pg_temp.c('c2')), 'Zusammen: Ria bekommt die Gutschrift auch');
select pg_temp.erwarte(public.share_completion(pg_temp.c('c1'), pg_temp.c('ria')) is null, 'Zusammen: nicht doppelt');
do $$ begin
  perform public.share_completion(pg_temp.c('c1'), pg_temp.c('tim'));
  raise exception 'FEHLGESCHLAGEN: mit sich selbst';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: Zusammen nicht mit sich selbst';
end $$;
select public.undo_completion(pg_temp.c('c1'));
select pg_temp.erwarte((select count(*) = 0 from completions where task_id = pg_temp.c('all')), 'Rückgängig nimmt beide Gutschriften zurück');
select pg_temp.erwarte((select due_on = current_date from tasks where id = pg_temp.c('all')), 'Rückgängig setzt das Datum zurück');

-- L1: Nur dieses Mal löschen = überspringen
select pg_temp.erwarte(public.skip_task(pg_temp.c('all')) = current_date, 'Überspringen gibt das alte Datum zurück');
select pg_temp.erwarte((select due_on = current_date + 7 from tasks where id = pg_temp.c('all')), 'Überspringen: nächste Woche');
select pg_temp.erwarte((select count(*) = 0 from completions where task_id = pg_temp.c('all')), 'Überspringen zählt nicht als erledigt');

-- Fremde
select pg_temp.als('c3000000-0000-0000-0000-00000000000c');
do $$ begin
  perform public.skip_task(pg_temp.c('all'));
  raise exception 'FEHLGESCHLAGEN: fremd überspringen';
exception when no_data_found or sqlstate 'P0002' then raise notice 'ok: Fremde überspringen nichts';
end $$;
reset role;
