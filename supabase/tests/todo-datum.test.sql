-- Tests für To-do mit Datum und Erinnerung (spec 29)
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
create or replace function pg_temp.verboten(p_sql text, p_text text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok: % (%)', p_text, sqlerrm;
    return;
  end;
  raise exception 'FEHLGESCHLAGEN: %', p_text;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('d7000000-0000-0000-0000-00000000000a', 'mami29@test'), ('d7000000-0000-0000-0000-00000000000b', 'papi29@test');
select pg_temp.als('d7000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie D', 'Mami')::text;
reset role;
insert into ctx select 'mami', id::text from members where household_id = pg_temp.c('hh');
with m as (insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'd7000000-0000-0000-0000-00000000000b', 'Papi') returning id)
insert into ctx select 'papi', id::text from m;

select pg_temp.als('d7000000-0000-0000-0000-00000000000a');
with t as (insert into todos (household_id, member_id, title, due_on, remind_at)
           values (pg_temp.c('hh'), pg_temp.c('mami'), 'Steuererklärung', current_date + 3, now() + interval '1 day') returning id)
insert into ctx select 't', id::text from t;
select pg_temp.erwarte((select due_on = current_date + 3 and remind_at is not null from todos where id = pg_temp.c('t')), 'Datum und Erinnerung beim Eintragen');
select pg_temp.verboten(format('update todos set reminded_at = now() where id = %L', pg_temp.c('t')), 'reminded_at nicht beschreibbar');

reset role;
update todos set reminded_at = now() where id = pg_temp.c('t');
select pg_temp.als('d7000000-0000-0000-0000-00000000000a');
update todos set due_on = current_date + 4 where id = pg_temp.c('t');
select pg_temp.erwarte((select reminded_at is not null from todos where id = pg_temp.c('t')), 'Datum ändern lässt Erinnerung erledigt');
update todos set remind_at = now() + interval '2 days' where id = pg_temp.c('t');
select pg_temp.erwarte((select reminded_at is null from todos where id = pg_temp.c('t')), 'neue Erinnerungszeit: wird wieder erinnert');
update todos set due_on = null, remind_at = null where id = pg_temp.c('t');
select pg_temp.erwarte((select due_on is null and remind_at is null from todos where id = pg_temp.c('t')), 'Datum und Erinnerung entfernen');

-- Privat bleibt privat: Papi sieht und ändert nichts
select pg_temp.als('d7000000-0000-0000-0000-00000000000b');
update todos set due_on = current_date where id = pg_temp.c('t');
select pg_temp.erwarte((select count(*) = 0 from todos), 'Papi sieht Mamis To-do nicht');
reset role;
select pg_temp.erwarte((select due_on is null from todos where id = pg_temp.c('t')), 'Papi konnte das Datum nicht ändern');
