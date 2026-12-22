-- Tests für Ämtli-Priorität (spec 24)
\set ON_ERROR_STOP 1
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
  begin execute p_sql; exception when check_violation then raise notice 'ok: %', p_text; return; end;
  raise exception 'FEHLGESCHLAGEN: % (kein Fehler)', p_text;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('c2400000-0000-0000-0000-0000000000a1', 'ada@prio.test'),
  ('c2400000-0000-0000-0000-0000000000b2', 'bea@prio.test');

select pg_temp.als('c2400000-0000-0000-0000-0000000000a1');
insert into ctx select 'hh', public.create_household('Prio', 'Ada')::text;
insert into tasks (household_id, title, repeat_unit, due_on) values (pg_temp.c('hh'), 'Ohne Angabe', 'week', current_date);
insert into tasks (household_id, title, repeat_unit, due_on, priority) values (pg_temp.c('hh'), 'Wichtig', 'week', current_date, 1);
insert into ctx select 't', id::text from tasks where household_id = pg_temp.c('hh') and title = 'Wichtig';

select pg_temp.erwarte((select priority is null from tasks where household_id = pg_temp.c('hh') and title = 'Ohne Angabe'), 'ohne Angabe bleibt leer (App schlägt vor)');
select pg_temp.erwarte((select priority = 1 from tasks where id = pg_temp.c('t')), 'Priorität gespeichert');
select public.complete_task(pg_temp.c('t'));
select pg_temp.erwarte((select priority = 1 and due_on > current_date from tasks where id = pg_temp.c('t')), 'bleibt nach dem Abhaken erhalten');
update tasks set priority = 3 where id = pg_temp.c('t');
select pg_temp.erwarte((select priority = 3 from tasks where id = pg_temp.c('t')), 'lässt sich ändern');
select pg_temp.fehler(format('update tasks set priority = 4 where id = %L', pg_temp.c('t')), 'nur 1 bis 3');
select pg_temp.fehler(format('update tasks set priority = 0 where id = %L', pg_temp.c('t')), 'nicht 0');

select pg_temp.als('c2400000-0000-0000-0000-0000000000b2');
update tasks set priority = 1 where id = pg_temp.c('t');
reset role;
select pg_temp.erwarte((select priority = 3 from tasks where id = pg_temp.c('t')), 'fremder Haushalt kann nichts ändern');
