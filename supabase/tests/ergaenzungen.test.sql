-- Tests für Auftrag 13 (E-A Raum, E-B Team-Ziel, E-C Woche verteilen)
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
  ('c2000000-0000-0000-0000-00000000000a', 'ria13@test'),
  ('c2000000-0000-0000-0000-00000000000b', 'tim13@test'),
  ('c2000000-0000-0000-0000-00000000000c', 'fremd13@test');

select pg_temp.als('c2000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh_f', public.create_household('Fremd', 'Fremd')::text;
select pg_temp.als('c2000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('WG R', 'Ria')::text;
reset role;
insert into ctx select 'ria', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Ria';
with m as (insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'c2000000-0000-0000-0000-00000000000b', 'Tim') returning id)
insert into ctx select 'tim', id::text from m;
select pg_temp.als('c2000000-0000-0000-0000-00000000000a');

-- E-A: Raum
with t as (insert into tasks (household_id, title, effort, assignment, repeat_unit, repeat_every, due_on, room)
           values (pg_temp.c('hh'), 'Spiegel putzen', 's', 'open', 'week', 1, current_date, 'bath') returning id)
insert into ctx select 'open', id::text from t;
select pg_temp.erwarte((select room = 'bath' from tasks where id = pg_temp.c('open')), 'Raum am Ämtli gespeichert');
do $$ begin
  update tasks set room = 'keller' where id = pg_temp.c('open');
  raise exception 'FEHLGESCHLAGEN: unbekannter Raum';
exception when check_violation then raise notice 'ok: Unbekannter Raum abgelehnt';
end $$;

-- E-B: Team-Ziel
insert into team_goals (household_id, weekly_points, reward) values (pg_temp.c('hh'), 30, 'Pizza-Abend');
select pg_temp.erwarte((select reward = 'Pizza-Abend' from team_goals where household_id = pg_temp.c('hh')), 'Team-Ziel mit Belohnung gespeichert');
select pg_temp.als('c2000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from team_goals where household_id = pg_temp.c('hh')), 'Fremde sehen das Team-Ziel nicht');
do $$ begin
  insert into team_goals (household_id, weekly_points) values (pg_temp.c('hh'), 5);
  raise exception 'FEHLGESCHLAGEN: fremdes Team-Ziel';
exception when insufficient_privilege or unique_violation then raise notice 'ok: Fremde setzen kein Team-Ziel';
end $$;

-- E-C: offenes Ämtli übernehmen, nach dem Erledigen wieder offen
select pg_temp.als('c2000000-0000-0000-0000-00000000000a');
select public.plan_task(pg_temp.c('open'), pg_temp.c('ria'));
select pg_temp.erwarte((select assignee_id = pg_temp.c('ria') and assignment = 'open' from tasks where id = pg_temp.c('open')), 'Ich mach''s: offenes Ämtli übernommen');
select public.complete_task(pg_temp.c('open'));
select pg_temp.erwarte((select assignee_id is null and due_on > current_date from tasks where id = pg_temp.c('open')), 'Nach dem Erledigen wieder offen');

-- E-C: festes Ämtli an Tim übergeben, nur für dieses Mal
with t as (insert into tasks (household_id, title, effort, assignment, assignee_id, repeat_unit, repeat_every, due_on)
           values (pg_temp.c('hh'), 'Bad putzen', 'm', 'person', pg_temp.c('ria'), 'week', 1, current_date) returning id)
insert into ctx select 'fix', id::text from t;
select public.plan_task(pg_temp.c('fix'), pg_temp.c('tim'));
select pg_temp.erwarte((select assignee_id = pg_temp.c('tim') and stand_in_for = pg_temp.c('ria') and assignment = 'person' from tasks where id = pg_temp.c('fix')), 'Du: Tim übernimmt dieses Mal für Ria');
select public.plan_task(pg_temp.c('fix'), pg_temp.c('ria'));
select pg_temp.erwarte((select assignee_id = pg_temp.c('ria') and stand_in_for is null from tasks where id = pg_temp.c('fix')), 'Zurück an Ria ohne Vertretung');
select public.plan_task(pg_temp.c('fix'), pg_temp.c('tim'));
select public.complete_task(pg_temp.c('fix'), pg_temp.c('tim'));
select pg_temp.erwarte((select assignee_id = pg_temp.c('ria') and stand_in_for is null from tasks where id = pg_temp.c('fix')), 'Nächstes Mal wieder Ria');

-- E-C: Später schiebt eine Woche
select public.plan_task(pg_temp.c('fix'), null, true);
select pg_temp.erwarte((select due_on >= current_date + 14 from tasks where id = pg_temp.c('fix')), 'Später: eine Woche geschoben');

-- Fremde planen nicht
select pg_temp.als('c2000000-0000-0000-0000-00000000000c');
do $$ begin
  perform public.plan_task(pg_temp.c('fix'), null, true);
  raise exception 'FEHLGESCHLAGEN: fremdes Planen';
exception when sqlstate 'P0002' then raise notice 'ok: Fremde können nicht planen';
end $$;
do $$ begin
  perform public.plan_task(pg_temp.c('hh_f'), null, true);
  raise exception 'FEHLGESCHLAGEN: unbekannte Aufgabe';
exception when sqlstate 'P0002' then raise notice 'ok: Unbekannte Aufgabe';
end $$;
select pg_temp.als('c2000000-0000-0000-0000-00000000000a');
do $$ begin
  perform public.plan_task(pg_temp.c('fix'), pg_temp.c('hh_f'));
  raise exception 'FEHLGESCHLAGEN: fremde Person';
exception when sqlstate 'P0001' then raise notice 'ok: Nur Personen aus dem Haushalt';
end $$;

\echo 'ALLE TESTS BESTANDEN'
