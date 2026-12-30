-- Tests für die Erinnerungen am Morgen, Mittag und Abend (spec 36)
\set ON_ERROR_STOP 1
create or replace function pg_temp.als(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.erwarte(p_ok boolean, p_text text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FEHLGESCHLAGEN: %', p_text; end if;
  raise notice 'ok: %', p_text;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('ee000000-0000-0000-0000-00000000000a', 'erinnern-a@test'),
  ('ee000000-0000-0000-0000-00000000000b', 'erinnern-b@test');
select pg_temp.als('ee000000-0000-0000-0000-00000000000a');
insert into profiles (user_id) values ('ee000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte((select lang = 'de' and reminder_tone = 'kind' and not midday_push and evening_push and shopping_push and midday_time = '12:15' and evening_time = '17:30' from profiles), 'Standard: Lieb, Morgen und Abend (Runde 23 E69)');
update profiles set reminder_tone = 'straight', lang = 'fr', evening_time = '19:00', midday_push = true;
select pg_temp.erwarte((select reminder_tone = 'straight' and lang = 'fr' and evening_time = '19:00' and midday_push from profiles), 'Eigene Wahl gespeichert');
do $$ begin
  update profiles set evening_time = '22:30';
  raise exception 'FEHLGESCHLAGEN: nachts erinnern';
exception when check_violation then raise notice 'ok: nie nach 21 Uhr';
end $$;
do $$ begin
  update profiles set reminder_tone = 'böse';
  raise exception 'FEHLGESCHLAGEN: unbekannter Ton';
exception when check_violation then raise notice 'ok: nur bekannte Töne';
end $$;
select pg_temp.als('ee000000-0000-0000-0000-00000000000b');
update profiles set reminder_tone = 'cheeky';
select pg_temp.als('ee000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte((select reminder_tone = 'straight' from profiles), 'Fremde ändern meine Erinnerungen nicht');
reset role;
\echo 'ALLE TESTS BESTANDEN'
