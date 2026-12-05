-- Tests für Auftrag 12 H6 (Kinder-Modus)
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
  ('b6000000-0000-0000-0000-00000000000a', 'mia@test'),
  ('b6000000-0000-0000-0000-00000000000b', 'noe@test'),
  ('b6000000-0000-0000-0000-00000000000c', 'fremd@test');

select pg_temp.als('b6000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh_f', public.create_household('Fremd', 'Fremd')::text;

select pg_temp.als('b6000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie M', 'Mia')::text;
with k as (insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Lou') returning id)
insert into ctx select 'lou', id::text from k;
reset role;
insert into ctx select 'mia', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Mia';
-- Noé tritt bei (direkt, ohne Einladungsablauf)
insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'b6000000-0000-0000-0000-00000000000b', 'Noé');
select pg_temp.als('b6000000-0000-0000-0000-00000000000a');

select public.set_member_avatar(pg_temp.c('lou'), '🦊');
select pg_temp.erwarte((select avatar = '🦊' from members where id = pg_temp.c('lou')), 'Bild für das Kind gesetzt');
select pg_temp.als('b6000000-0000-0000-0000-00000000000b');
do $$ begin
  perform public.set_member_avatar(pg_temp.c('mia'), '🐸');
  raise exception 'FEHLGESCHLAGEN: fremdes Erwachsenen-Bild geändert';
exception when raise_exception then raise notice 'ok: Bild nur für sich selbst oder Kinder';
end $$;
select pg_temp.als('b6000000-0000-0000-0000-00000000000a');

with t as (insert into tasks (household_id, title, effort, assignment, assignee_id, repeat_unit, due_on)
  values (pg_temp.c('hh'), 'Tisch decken', 'm', 'person', pg_temp.c('lou'), 'day', current_date) returning id)
insert into ctx select 'task', id::text from t;

-- Kind meldet fertig
insert into ctx select 'claim', public.kid_claim(pg_temp.c('task'), pg_temp.c('lou'))::text;
select pg_temp.erwarte(public.kid_claim(pg_temp.c('task'), pg_temp.c('lou')) = pg_temp.c('claim'), 'Doppelt melden ergibt dieselbe Meldung');
select pg_temp.erwarte((select stars = 2 from kid_claims where id = pg_temp.c('claim')), 'Sterne = Aufwand (mittel = 2)');
select pg_temp.erwarte((select pending = 2 and earned = 0 from public.kid_stars(pg_temp.c('hh')) where member_id = pg_temp.c('lou')), 'Sterne warten auf Bestätigung');
select pg_temp.erwarte((select due_on = current_date from tasks where id = pg_temp.c('task')), 'Ämtli bleibt bis zur Bestätigung offen');
do $$ begin
  perform public.kid_claim(pg_temp.c('task'), pg_temp.c('mia'));
  raise exception 'FEHLGESCHLAGEN: Erwachsene als Kind gemeldet';
exception when raise_exception then raise notice 'ok: Kinder-Meldung nur für Personen ohne Login';
end $$;
do $$ begin
  insert into kid_claims (household_id, task_id, member_id, stars, confirmed_at) values (pg_temp.c('hh'), pg_temp.c('task'), pg_temp.c('lou'), 3, now());
  raise exception 'FEHLGESCHLAGEN: Meldung direkt eingefügt';
exception when insufficient_privilege then raise notice 'ok: Sterne nur über die Funktionen';
end $$;

-- Elternteil bestätigt
select pg_temp.als('b6000000-0000-0000-0000-00000000000b');
select public.confirm_kid_claim(pg_temp.c('claim'));
select public.confirm_kid_claim(pg_temp.c('claim')); -- zweites Mal ohne Wirkung
select pg_temp.erwarte((select confirmed_by is not null and completion_id is not null from kid_claims where id = pg_temp.c('claim')), 'Bestätigt mit Erledigung');
select pg_temp.erwarte((select count(*) = 1 from completions where task_id = pg_temp.c('task') and member_id = pg_temp.c('lou')), 'Zählt einmal als erledigt für das Kind');
select pg_temp.erwarte((select due_on = current_date + 1 from tasks where id = pg_temp.c('task')), 'Ämtli rückt weiter');
select pg_temp.erwarte((select earned = 2 and pending = 0 from public.kid_stars(pg_temp.c('hh')) where member_id = pg_temp.c('lou')), 'Zwei Sterne verdient');

-- Ablehnen
insert into ctx select 'claim2', public.kid_claim(pg_temp.c('task'), pg_temp.c('lou'))::text;
select public.confirm_kid_claim(pg_temp.c('claim2'), false);
select pg_temp.erwarte((select rejected_at is not null from kid_claims where id = pg_temp.c('claim2'))
  and (select earned = 2 from public.kid_stars(pg_temp.c('hh')) where member_id = pg_temp.c('lou')), 'Abgelehnt gibt keine Sterne');

-- Belohnungen
with r as (insert into kid_rewards (household_id, title, emoji, stars) values (pg_temp.c('hh'), 'Glace', '🍦', 2) returning id)
insert into ctx select 'glace', id::text from r;
with r as (insert into kid_rewards (household_id, member_id, title, stars) values (pg_temp.c('hh'), pg_temp.c('lou'), 'Kino', 20) returning id)
insert into ctx select 'kino', id::text from r;
do $$ begin
  insert into kid_rewards (household_id, member_id, title, stars) values (pg_temp.c('hh'), pg_temp.c('mia'), 'x', 1);
  raise exception 'FEHLGESCHLAGEN: Belohnung für Erwachsene';
exception when raise_exception then raise notice 'ok: Belohnungen nur für Kinder';
end $$;
do $$ begin
  perform public.redeem_reward(pg_temp.c('kino'), pg_temp.c('lou'));
  raise exception 'FEHLGESCHLAGEN: zu wenig Sterne eingelöst';
exception when raise_exception then raise notice 'ok: Einlösen nur mit genug Sternen';
end $$;
select public.redeem_reward(pg_temp.c('glace'), pg_temp.c('lou'));
select pg_temp.erwarte((select earned - spent = 0 from public.kid_stars(pg_temp.c('hh')) where member_id = pg_temp.c('lou')), 'Glace eingelöst, Sterne abgezogen');
do $$ begin
  perform public.redeem_reward(pg_temp.c('glace'), pg_temp.c('lou'));
  raise exception 'FEHLGESCHLAGEN: doppelt eingelöst';
exception when raise_exception then raise notice 'ok: Sterne reichen nicht ein zweites Mal';
end $$;

-- Trennung
select pg_temp.als('b6000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from kid_claims) and (select count(*) = 0 from kid_rewards) and (select count(*) = 0 from reward_redemptions)
  and (select count(*) = 0 from public.kid_stars(pg_temp.c('hh'))), 'Fremde sehen keine Sterne oder Belohnungen');
do $$ begin
  perform public.kid_claim(pg_temp.c('task'), pg_temp.c('lou'));
  raise exception 'FEHLGESCHLAGEN: fremde Meldung';
exception when no_data_found or sqlstate 'P0002' then raise notice 'ok: Fremde können nicht melden';
end $$;
do $$ begin
  perform public.confirm_kid_claim(pg_temp.c('claim'));
  raise exception 'FEHLGESCHLAGEN: fremde Bestätigung';
exception when sqlstate 'P0002' then raise notice 'ok: Fremde können nicht bestätigen';
end $$;

\echo 'ALLE TESTS BESTANDEN'
