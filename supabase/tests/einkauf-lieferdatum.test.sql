-- Tests für den Liefertag bei Online-Einkäufen (offene-punkte W1)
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
create temp table ctx (hh uuid);
grant all on ctx to authenticated;

insert into auth.users (id, email) values
  ('ef100000-0000-0000-0000-00000000000a', 'liefer-a@test'),
  ('ef100000-0000-0000-0000-00000000000b', 'liefer-b@test');
select pg_temp.als('ef100000-0000-0000-0000-00000000000a');
insert into ctx select public.create_household('Lieferhaus', 'Lena', array['chores']);

insert into shopping_items (household_id, title, online) select hh, 'Kopfhörer', true from ctx;
select pg_temp.erwarte((select delivery_on is null from shopping_items where title = 'Kopfhörer'), 'Neue Einträge ohne Liefertag');
update shopping_items set delivery_on = current_date + 3 where title = 'Kopfhörer';
select pg_temp.erwarte((select delivery_on = current_date + 3 from shopping_items where title = 'Kopfhörer'), 'Liefertag gespeichert');

select pg_temp.als('ef100000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select count(*) = 0 from shopping_items where title = 'Kopfhörer'), 'Fremde sehen den Eintrag nicht');
update shopping_items set delivery_on = current_date where title = 'Kopfhörer';
select pg_temp.als('ef100000-0000-0000-0000-00000000000a');
select pg_temp.erwarte((select delivery_on = current_date + 3 from shopping_items where title = 'Kopfhörer'), 'Fremde ändern nichts');

update shopping_items set delivery_on = null where title = 'Kopfhörer';
select pg_temp.erwarte((select delivery_on is null from shopping_items where title = 'Kopfhörer'), 'Liefertag lässt sich entfernen');
reset role;
\echo 'ALLE TESTS BESTANDEN'
