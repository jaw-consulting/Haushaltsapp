-- Tests für Auftrag 12, H3 ("Erledigt eintragen")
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
create or replace function pg_temp.fehler(p_sql text, p_text text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then raise notice 'ok: %', p_text; return; end;
  raise exception 'FEHLGESCHLAGEN: % (kein Fehler)', p_text;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('c1000000-0000-0000-0000-0000000000a1', 'ada@log.test'),
  ('c1000000-0000-0000-0000-0000000000b2', 'bea@log.test');

select pg_temp.als('c1000000-0000-0000-0000-0000000000a1');
insert into ctx select 'hh', public.create_household('Log', 'Ada')::text;
insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Kind');
reset role;
insert into ctx select 'kind', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Kind';

select pg_temp.als('c1000000-0000-0000-0000-0000000000a1');
insert into ctx select 'c1', public.log_done(pg_temp.c('hh'), 'Windeln und Feuchttücher kaufen', 'shopping', 's')::text;
insert into ctx select 'c2', public.log_done(pg_temp.c('hh'), 'Zimmer aufgeräumt', 'tidying', 'm', pg_temp.c('kind'))::text;
reset role;
select pg_temp.erwarte((select points = 1 from completions where id = pg_temp.c('c1')), 'Eintrag zählt mit Aufwand (klein = 1)');
select pg_temp.erwarte((select t.done_at is not null and t.logged and t.repeat_unit = 'none' from completions c join tasks t on t.id = c.task_id where c.id = pg_temp.c('c1')), 'als erledigtes einmaliges Ämtli gespeichert');
select pg_temp.erwarte((select member_id = pg_temp.c('kind') from completions where id = pg_temp.c('c2')), 'für ein Kind eintragbar');

-- Rückgängig löscht den Eintrag ganz
select pg_temp.als('c1000000-0000-0000-0000-0000000000a1');
select public.undo_completion(pg_temp.c('c1'));
reset role;
select pg_temp.erwarte(not exists (select 1 from tasks where title = 'Windeln und Feuchttücher kaufen'), 'Rückgängig entfernt den Eintrag');

-- Fremde können nicht eintragen
select pg_temp.als('c1000000-0000-0000-0000-0000000000b2');
select pg_temp.fehler(format('select public.log_done(%L, %L)', pg_temp.c('hh'), 'X'), 'Fremde können nicht eintragen');
reset role;
select pg_temp.als(null);
select pg_temp.fehler(format('select public.log_done(%L, %L)', pg_temp.c('hh'), 'X'), 'ohne Anmeldung nicht');
reset role;
select pg_temp.als('c1000000-0000-0000-0000-0000000000a1');
select pg_temp.fehler(format('select public.log_done(%L, %L)', pg_temp.c('hh'), '   '), 'leerer Titel abgelehnt');
reset role;

-- H4: Beitrag nach Bereichen
select pg_temp.als('c1000000-0000-0000-0000-0000000000a1');
select pg_temp.erwarte((select count(*) = 1 from public.contribution_by_category(pg_temp.c('hh'), current_date - 7, current_date) where category = 'tidying' and points = 2),
  'Beitrag nach Bereichen: Aufräumen 2 Punkte');
reset role;
select pg_temp.als('c1000000-0000-0000-0000-0000000000b2');
select pg_temp.erwarte((select count(*) = 0 from public.contribution_by_category(pg_temp.c('hh'), current_date - 7, current_date)), 'Fremde sehen keinen Beitrag');
reset role;
