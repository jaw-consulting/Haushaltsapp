-- Tests für Auftrag 8 (Erfolgsmessung, Feedback)
\set ON_ERROR_STOP 1
set timezone = 'Europe/Zurich'; -- wie die App: "heute" ist Zürcher Datum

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
  ('80000000-0000-0000-0000-00000000000a', 'pia@a8.test'),
  ('80000000-0000-0000-0000-00000000000b', 'quin@a8.test'),
  ('80000000-0000-0000-0000-00000000000c', 'rea@a8.test');

-- Pia willigt ein, Quin nicht; Rea (ohne Einwilligung) hat eigenen Haushalt
select pg_temp.als('80000000-0000-0000-0000-00000000000a');
insert into profiles (user_id, analytics_consent) values (auth.uid(), true);
insert into ctx select 'hh', public.create_household('Familie P', 'Pia')::text;
insert into ctx select 'tok', token from public.create_invitation(pg_temp.c('hh'));
select pg_temp.als('80000000-0000-0000-0000-00000000000b');
insert into profiles (user_id, analytics_consent) values (auth.uid(), false);
select public.accept_invitation((select v from ctx where k = 'tok'), 'Quin');
select pg_temp.als('80000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh_r', public.create_household('Rea', 'Rea')::text;
insert into tasks (household_id, title) values (pg_temp.c('hh_r'), 'Staubsaugen');

select pg_temp.als('80000000-0000-0000-0000-00000000000a');
do $$ begin
  perform count(*) from analytics.events;
  raise exception 'FEHLGESCHLAGEN: App sieht Statistik';
exception when insufficient_privilege then raise notice 'ok: Statistik ist für die App nicht lesbar';
end $$;
with t as (insert into tasks (household_id, title, repeat_unit, due_on) values (pg_temp.c('hh'), 'Abwaschen', 'day', current_date) returning id)
insert into ctx select 'abwasch', id::text from t;
insert into tasks (household_id, title) values (pg_temp.c('hh'), 'Zweites Ämtli');
select public.complete_task(pg_temp.c('abwasch'));
select pg_temp.als('80000000-0000-0000-0000-00000000000b');
select public.complete_task(pg_temp.c('abwasch'));  -- Quin hat nicht eingewilligt: zählt nicht
reset role;

select pg_temp.erwarte((select array_agg(event order by event) = array['first_task', 'household_created', 'plus_trial_started']
  from analytics.events e join analytics.household_ids h on h.aid = e.household_aid where h.household_id = pg_temp.c('hh')),
  'Ereignisse nur mit Einwilligung, erstes Ämtli nur einmal (Quin beigetreten ohne Einwilligung)');
select pg_temp.erwarte((select count(*) = 0 from analytics.events e join analytics.household_ids h on h.aid = e.household_aid where h.household_id = pg_temp.c('hh_r')),
  'Ohne Einwilligung keine Ereignisse');
select pg_temp.erwarte((select sum(completions) = 1 from analytics.weekly_completions), 'Abhaken zählt nur mit Einwilligung');
select pg_temp.erwarte((select count(*) = 0 from information_schema.columns where table_schema = 'analytics' and table_name not in ('household_ids', 'member_ids') and column_name in ('title', 'user_id', 'household_id', 'member_id', 'body', 'amount')),
  'Statistik speichert keine Inhalte und keine App-IDs');

-- Nordstern: zwei Erwachsene haken ab
update profiles set analytics_consent = true where user_id = '80000000-0000-0000-0000-00000000000b';
select pg_temp.als('80000000-0000-0000-0000-00000000000b');
select public.complete_task(pg_temp.c('abwasch'));
reset role;
select pg_temp.erwarte((select active_households = 1 from analytics.north_star), 'Nordstern zählt den Haushalt mit zwei aktiven Erwachsenen');

-- Umfrage nach 4 Wochen
select pg_temp.als('80000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(not public.survey_due(), 'Frage erst nach 4 Wochen');
reset role;
update members set created_at = now() - interval '30 days' where user_id = '80000000-0000-0000-0000-00000000000a';
select pg_temp.als('80000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(public.survey_due(), 'Nach 4 Wochen wird gefragt');
select public.answer_survey(4);
select pg_temp.erwarte(not public.survey_due(), 'Nur einmal gefragt');
reset role;
select pg_temp.erwarte((select score = 4 from analytics.survey_answers), 'Antwort ohne Personenbezug gespeichert');

-- Feedback
select pg_temp.als('80000000-0000-0000-0000-00000000000b');
insert into feedback (message, platform) values ('Toll, aber der Knopf ist klein', 'ios');
do $$ begin
  perform count(*) from feedback;
  raise exception 'FEHLGESCHLAGEN: Feedback lesbar';
exception when insufficient_privilege then raise notice 'ok: Feedback können nur Team-Mitglieder lesen';
end $$;
reset role;
select pg_temp.erwarte((select user_id = '80000000-0000-0000-0000-00000000000b' from feedback), 'Feedback ist mit dem Konto verknüpft');

\echo 'ALLE TESTS BESTANDEN'
