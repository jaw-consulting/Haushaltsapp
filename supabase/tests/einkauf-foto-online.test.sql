-- Tests für Foto, «Online» und Link beim Einkauf (spec 34)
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
  ('ef000000-0000-0000-0000-00000000000a', 'foto-a@test'),
  ('ef000000-0000-0000-0000-00000000000b', 'foto-b@test');
select pg_temp.als('ef000000-0000-0000-0000-00000000000a');
insert into ctx select public.create_household('Fotohaus', 'Fina', array['chores']);

insert into shopping_items (household_id, title, note) select hh, 'Senf', 'der scharfe' from ctx;
update shopping_items set photo_path = household_id || '/einkauf/a.jpg' where title = 'Senf';
select pg_temp.erwarte((select photo_path = hh || '/einkauf/a.jpg' from shopping_items, ctx where title = 'Senf'), 'Foto beim Eintrag gespeichert');
do $$ begin
  update shopping_items set photo_path = gen_random_uuid() || '/einkauf/a.jpg' where title = 'Senf';
  raise exception 'FEHLGESCHLAGEN: Foto aus fremdem Haushalt';
exception when check_violation then raise notice 'ok: Pfad muss im eigenen Haushalt liegen';
end $$;
do $$ begin
  update shopping_items set photo_path = household_id || '/kasse/a.jpg' where title = 'Senf';
  raise exception 'FEHLGESCHLAGEN: falscher Ordner';
exception when check_violation then raise notice 'ok: nur der Ordner einkauf';
end $$;
update shopping_items set photo_path = null where title = 'Senf';
select pg_temp.erwarte((select photo_path is null from shopping_items where title = 'Senf'), 'Foto lässt sich entfernen');

select pg_temp.erwarte((select not online and link is null from shopping_items where title = 'Senf'), 'Bisherige Einträge bleiben im Laden');
update shopping_items set online = true, link = 'https://www.digitec.ch/de/s1/product/1' where title = 'Senf';
select pg_temp.erwarte((select online and link is not null from shopping_items where title = 'Senf'), 'Online mit Link');
do $$ begin
  update shopping_items set link = 'javascript:alert(1)' where title = 'Senf';
  raise exception 'FEHLGESCHLAGEN: Link ohne http';
exception when check_violation then raise notice 'ok: nur Web-Links';
end $$;

select pg_temp.als('ef000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select count(*) = 0 from shopping_items where title = 'Senf'), 'Fremde sehen den Eintrag nicht');
\echo 'ALLE TESTS BESTANDEN'
