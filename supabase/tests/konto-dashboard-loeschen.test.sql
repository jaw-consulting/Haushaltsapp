-- 29.12.: Konto im Supabase-Dashboard löschen (ON DELETE SET NULL auf members.user_id)
\set ON_ERROR_STOP 1
create or replace function pg_temp.erwarte(p_ok boolean, p_text text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FEHLGESCHLAGEN: %', p_text; end if;
  raise notice 'ok: %', p_text;
end $$;
insert into auth.users (id, email) values
  ('e1000000-0000-0000-0000-00000000000a', 'alt-a@test'),
  ('e1000000-0000-0000-0000-00000000000b', 'alt-b@test'),
  ('e1000000-0000-0000-0000-00000000000c', 'alt-c@test');
create temp table k (hh uuid);
grant all on k to authenticated;
select set_config('request.jwt.claim.sub', 'e1000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into k select public.create_household('Alt', 'Anna');
reset role;
-- Ben tritt bei (direkt, wie nach einer Einladung)
insert into public.members (household_id, user_id, display_name) select hh, 'e1000000-0000-0000-0000-00000000000b', 'Ben' from k;

-- Von Hand umhängen geht weiterhin nicht
do $$ begin
  update public.members set user_id = 'e1000000-0000-0000-0000-00000000000c' where user_id = 'e1000000-0000-0000-0000-00000000000b';
  raise exception 'FEHLGESCHLAGEN: Umhängen wurde erlaubt';
exception when sqlstate 'P0001' then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: user_id umhängen bleibt verboten';
end $$;
-- Login wegnehmen, solange das Konto existiert, geht auch nicht
do $$ begin
  update public.members set user_id = null where user_id = 'e1000000-0000-0000-0000-00000000000b';
  raise exception 'FEHLGESCHLAGEN: Login entfernen wurde erlaubt';
exception when sqlstate 'P0001' then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: Login von Hand entfernen bleibt verboten';
end $$;

-- Konto im Dashboard löschen: Ben verschwindet aus dem Haushalt, Anna bleibt
delete from auth.users where id = 'e1000000-0000-0000-0000-00000000000b';
select pg_temp.erwarte(
  not exists (select 1 from public.members m join k on m.household_id = k.hh where m.display_name = 'Ben')
  and exists (select 1 from public.households h join k on h.id = k.hh),
  'Konto gelöscht: Ben ist weg, der Haushalt bleibt');

-- Admin-Konto löschen, solange noch jemand mit Login da ist: Admin geht weiter
insert into auth.users (id, email) values ('e1000000-0000-0000-0000-00000000000d', 'alt-d@test');
insert into public.members (household_id, user_id, display_name) select hh, 'e1000000-0000-0000-0000-00000000000d', 'Dora' from k;
insert into public.members (household_id, display_name) select hh, 'Kind' from k;
delete from auth.users where id = 'e1000000-0000-0000-0000-00000000000a';
select pg_temp.erwarte(
  exists (select 1 from public.members m join k on m.household_id = k.hh where m.display_name = 'Dora' and m.role = 'admin'),
  'Admin-Konto gelöscht: Dora wird Admin');

-- Letztes Login gelöscht: Haushalt geht mit (sonst unerreichbar)
delete from auth.users where id = 'e1000000-0000-0000-0000-00000000000d';
select pg_temp.erwarte(not exists (select 1 from public.households h join k on h.id = k.hh), 'letztes Konto gelöscht: Haushalt ist weg');

-- Rückfall ohne Aufräum-Trigger: user_id darf leer werden, wenn das Login weg ist
alter table auth.users disable trigger auth_user_cleanup;
select set_config('request.jwt.claim.sub', 'e1000000-0000-0000-0000-00000000000c', false);
set role authenticated;
insert into k select public.create_household('Zwei', 'Cleo');
reset role;
insert into auth.users (id, email) values ('e1000000-0000-0000-0000-00000000000e', 'alt-e@test');
insert into public.members (household_id, user_id, display_name)
  select m.household_id, 'e1000000-0000-0000-0000-00000000000e', 'Emil' from public.members m where m.user_id = 'e1000000-0000-0000-0000-00000000000c';
delete from auth.users where id = 'e1000000-0000-0000-0000-00000000000e';
select pg_temp.erwarte(exists (select 1 from public.members where display_name = 'Emil' and user_id is null and is_adult), 'Rückfall: Emil bleibt als Erwachsene/r ohne Handy');
alter table auth.users enable trigger auth_user_cleanup;
