-- 29.12.: Kind meldet, Elternteil hakt vor der Bestätigung selbst ab: nicht doppelt zählen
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

insert into auth.users (id, email) values ('f1000000-0000-0000-0000-00000000000a', 'mami-kg@test');
select pg_temp.als('f1000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie KG', 'Mami')::text;
insert into ctx select 'mami', public.my_member_id(pg_temp.c('hh'))::text;
with k as (insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Jaden') returning id)
insert into ctx select 'kind', id::text from k;
with t as (insert into tasks (household_id, title, effort, assignment, assignee_id, repeat_unit, due_on)
  values (pg_temp.c('hh'), 'Tisch decken', 'm', 'person', pg_temp.c('kind'), 'day', current_date) returning id)
insert into ctx select 'task', id::text from t;

-- Fall 1: Kind meldet, Mami hakt selbst ab, dann bestätigt sie die Meldung
insert into ctx select 'claim', public.kid_claim(pg_temp.c('task'), pg_temp.c('kind'))::text;
select public.complete_task(pg_temp.c('task'), pg_temp.c('mami'));
select public.confirm_kid_claim(pg_temp.c('claim'));
select pg_temp.erwarte((select count(*) = 1 from completions where task_id = pg_temp.c('task') and together_of is null), 'nur eine Erledigung');
select pg_temp.erwarte((select due_on = current_date + 1 from tasks where id = pg_temp.c('task')), 'Ämtli rückt nur einen Tag vor');
select pg_temp.erwarte((select count(*) = 1 from completions where task_id = pg_temp.c('task') and member_id = pg_temp.c('kind') and together_of is not null), 'Kind als «zusammen gemacht» eingetragen');
select pg_temp.erwarte((select confirmed_at is not null and completion_id is not null from kid_claims where id = pg_temp.c('claim')), 'Meldung bestätigt');
select pg_temp.erwarte((select earned = 2 from public.kid_stars(pg_temp.c('hh')) where member_id = pg_temp.c('kind')), 'Kind bekommt seine Sterne');

-- Fall 2: wie bisher, niemand hat abgehakt: Bestätigen erledigt das Ämtli
insert into ctx select 'claim2', public.kid_claim(pg_temp.c('task'), pg_temp.c('kind'))::text;
select public.confirm_kid_claim(pg_temp.c('claim2'));
select pg_temp.erwarte((select count(*) = 2 from completions where task_id = pg_temp.c('task') and together_of is null), 'ohne Abhaken: Bestätigen erledigt');
select pg_temp.erwarte((select due_on = current_date + 2 from tasks where id = pg_temp.c('task')), 'und rückt einmal vor');
reset role;
