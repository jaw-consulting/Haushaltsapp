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


-- task_next: Wochentage, alle 2 Wochen, jährlich
select pg_temp.erwarte(public.task_next('2026-12-07', 'week', 1, '{1,4}') = '2026-12-10', 'Mo -> Do');
select pg_temp.erwarte(public.task_next('2026-12-10', 'week', 1, '{1,4}') = '2026-12-14', 'Do -> nächster Mo');
select pg_temp.erwarte(public.task_next('2026-12-10', 'week', 2, '{1,4}') = '2026-12-21', 'alle 2 Wochen: Do -> Mo übernächste Woche');
select pg_temp.erwarte(public.task_next('2026-12-07', 'week', 1, '{}') = '2026-12-14', 'ohne Wochentage: +7');
select pg_temp.erwarte(public.task_next('2026-03-01', 'year', 1, '{}') = '2027-03-01', 'jährlich');

insert into auth.users (id, email) values ('c5000000-0000-0000-0000-00000000000a', 'vera19@test'), ('c5000000-0000-0000-0000-00000000000b', 'max19@test');
select pg_temp.als('c5000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('V', 'Vera')::text;
reset role;
insert into ctx select 'vera', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Vera';
with m as (insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'c5000000-0000-0000-0000-00000000000b', 'Max') returning id)
insert into ctx select 'max', id::text from m;
select pg_temp.als('c5000000-0000-0000-0000-00000000000a');

-- Startdatum rutscht auf den ersten gewählten Wochentag
with t as (insert into tasks (household_id, title, assignment, assignee_id, repeat_unit, repeat_every, repeat_weekdays, due_on)
           values (pg_temp.c('hh'), 'Abfall', 'person', pg_temp.c('vera'), 'week', 1, '{2,5}', '2026-12-07') returning id)
insert into ctx select 'abfall', id::text from t;
select pg_temp.erwarte((select due_on = '2026-12-08' from tasks where id = pg_temp.c('abfall')), 'Start Mo rutscht auf Di');
select public.complete_task(pg_temp.c('abfall'));
select pg_temp.erwarte((select extract(isodow from due_on) in (2, 5) and due_on >= current_date from tasks where id = pg_temp.c('abfall')), 'nach Abhaken wieder Di oder Fr');

-- mehrere Personen gemeinsam
with t as (insert into tasks (household_id, title, assignment, rotation_ids, repeat_unit, repeat_every, due_on)
           values (pg_temp.c('hh'), 'Bad', 'all', array[pg_temp.c('vera'), pg_temp.c('max')], 'week', 1, current_date) returning id)
insert into ctx select 'bad', id::text from t;
select pg_temp.erwarte((select assignee_id is null and cardinality(rotation_ids) = 2 from tasks where id = pg_temp.c('bad')), 'gemeinsam: Personenliste, niemand fest');
select pg_temp.als('c5000000-0000-0000-0000-00000000000b');
insert into ctx select 'cb', public.complete_task(pg_temp.c('bad'))::text;
select pg_temp.erwarte((select member_id = pg_temp.c('max') from completions where id = pg_temp.c('cb')), 'gemeinsam: XP an wer abhakt');
select pg_temp.erwarte((select assignment = 'all' and assignee_id is null from tasks where id = pg_temp.c('bad')), 'gemeinsam bleibt gemeinsam');

-- FAQ lesbar ohne Anmeldung, nicht schreibbar
select pg_temp.als(null);
select pg_temp.erwarte((select count(*) = 225 from support_faq), 'FAQ: 75 Fragen je Sprache (de, fr, en) lesbar');
do $$ begin
  insert into support_faq (nr, question, answer) values (999, 'x', 'y');
  raise exception 'FEHLGESCHLAGEN: FAQ schreibbar';
exception when insufficient_privilege then raise notice 'ok: FAQ nicht schreibbar';
end $$;
reset role;

-- #feedback aus dem Chat mit Bildschirm und Gerät
select pg_temp.als('c5000000-0000-0000-0000-00000000000a');
insert into feedback (message, platform, app_version, screen, device, source) values ('Kalender fehlt', 'web', '1.0.0', '/support', 'Chrome', 'chat');
reset role;
select pg_temp.erwarte((select source = 'chat' and screen = '/support' and user_id = 'c5000000-0000-0000-0000-00000000000a' from feedback where message = 'Kalender fehlt'), 'Feedback aus dem Chat gespeichert');
