-- Tests für «Ich hole es» und Laden beim Einkauf (spec 34)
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
  ('ed000000-0000-0000-0000-00000000000a', 'laden-a@test'),
  ('ed000000-0000-0000-0000-00000000000b', 'laden-b@test');
select pg_temp.als('ed000000-0000-0000-0000-00000000000a');
insert into ctx select public.create_household('Ladenhaus', 'Lena', array['chores']);

insert into shopping_items (household_id, title) select hh, 'Kapern' from ctx;
select pg_temp.erwarte((select claimed_by is null and store is null from shopping_items where title = 'Kapern'), 'Neue Einträge ohne Person und Laden');
update shopping_items set store = 'Migros', claimed_by = (select m.id from members m, ctx where m.household_id = hh limit 1) where title = 'Kapern';
select pg_temp.erwarte((select store = 'Migros' and claimed_by is not null from shopping_items where title = 'Kapern'), 'Laden und Person gespeichert');
do $$ begin
  update shopping_items set store = ' ' where title = 'Kapern';
  raise exception 'FEHLGESCHLAGEN: leerer Laden';
exception when check_violation then raise notice 'ok: Laden darf nicht leer sein';
end $$;
do $$ begin
  update shopping_items set store = repeat('x', 41) where title = 'Kapern';
  raise exception 'FEHLGESCHLAGEN: zu langer Laden';
exception when check_violation then raise notice 'ok: Laden höchstens 40 Zeichen';
end $$;

select pg_temp.als('ed000000-0000-0000-0000-00000000000b');
update shopping_items set store = 'Coop' where title = 'Kapern';
select pg_temp.als('ed000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte((select store = 'Migros' from shopping_items where title = 'Kapern'), 'Fremde Personen ändern nichts');

update shopping_items set store = null, claimed_by = null where title = 'Kapern';
select pg_temp.erwarte((select store is null and claimed_by is null from shopping_items where title = 'Kapern'), 'Beides lässt sich wieder entfernen');
reset role;
\echo 'ALLE TESTS BESTANDEN'
