-- spec 28: Termine in der Woche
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
  ('d1000000-0000-0000-0000-00000000000a', 'sandra-woche@test'),
  ('d1000000-0000-0000-0000-00000000000b', 'fremd-woche@test');
select pg_temp.als('d1000000-0000-0000-0000-00000000000b');
insert into ctx select 'hh_f', public.create_household('Fremd', 'Fremd')::text;
insert into ctx select 'fremd', id::text from members where household_id = pg_temp.c('hh_f');

select pg_temp.als('d1000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie', 'Sandra')::text;
insert into ctx select 'sandra', id::text from members where household_id = pg_temp.c('hh');
with k as (insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Lia') returning id)
insert into ctx select 'lia', id::text from k;

with e as (insert into events (household_id, title, starts_on, starts_at, member_ids)
  values (pg_temp.c('hh'), 'Zahnarzt', current_date, '14:00', array[pg_temp.c('lia')]) returning id, created_by)
insert into ctx select 'e1', id::text from e;
select pg_temp.erwarte((select created_by = pg_temp.c('sandra') from events where id = pg_temp.c('e1')), 'Termin eingetragen, created_by gesetzt');
update events set starts_at = '15:00' where id = pg_temp.c('e1');
select pg_temp.erwarte((select starts_at = '15:00' from events where id = pg_temp.c('e1')), 'Termin verschieben');
do $$ begin
  insert into events (household_id, title, starts_on, member_ids) values (pg_temp.c('hh'), 'x', current_date, array[pg_temp.c('fremd')]);
  raise exception 'FEHLGESCHLAGEN: fremde Person';
exception when raise_exception then raise notice 'ok: nur Personen im eigenen Haushalt';
end $$;
do $$ begin
  insert into events (household_id, title, starts_on) values (pg_temp.c('hh_f'), 'x', current_date);
  raise exception 'FEHLGESCHLAGEN: fremder Haushalt';
exception when insufficient_privilege then raise notice 'ok: kein Termin in fremdem Haushalt';
end $$;

select pg_temp.als('d1000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte(not exists (select 1 from events where household_id = pg_temp.c('hh')), 'Fremde sehen keine Termine');
update events set title = 'gehackt' where id = pg_temp.c('e1');
reset role;
select pg_temp.erwarte((select title = 'Zahnarzt' from events where id = pg_temp.c('e1')), 'Fremde ändern nichts');

-- Person entfernt: fällt aus dem Termin, Haushalt löschen geht
delete from members where id = pg_temp.c('lia');
select pg_temp.erwarte((select member_ids = '{}' from events where id = pg_temp.c('e1')), 'Entfernte Person fällt aus dem Termin');
delete from households where id = pg_temp.c('hh');
select pg_temp.erwarte(not exists (select 1 from events where household_id = pg_temp.c('hh')), 'Haushalt löschen nimmt Termine mit');

select pg_temp.als(null);
do $$ begin
  perform 1 from events;
  raise exception 'FEHLGESCHLAGEN: anon';
exception when insufficient_privilege then raise notice 'ok: anon hat keinen Zugriff';
end $$;

\echo 'ALLE TESTS BESTANDEN'
