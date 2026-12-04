-- RLS- und Funktionstests für Auftrag 1. Lauf: scripts/test-db.sh
-- Jeder Block bricht mit einer Fehlermeldung ab, wenn eine Erwartung nicht stimmt.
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
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'anna@test'),
  ('00000000-0000-0000-0000-00000000000b', 'ben@test'),
  ('00000000-0000-0000-0000-00000000000c', 'carla@test'),
  ('00000000-0000-0000-0000-00000000000d', 'dario@test');
-- Anna = Admin Haushalt A, Ben = tritt A bei, Carla = Admin Haushalt C, Dario = fremd

create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;

-- 1. Haushalt erstellen
select pg_temp.als('00000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh_a', public.create_household('Familie A', 'Anna', array['savings'])::text;
select pg_temp.erwarte(
  (select enabled_modules = array['chores','savings'] from households where id = (select v::uuid from ctx where k='hh_a')),
  'Ämtli wird immer ergänzt, gewählte Module übernommen');
select pg_temp.erwarte(
  (select role = 'admin' from members where household_id = (select v::uuid from ctx where k='hh_a') and user_id = auth.uid()),
  'Ersteller ist Admin');

select pg_temp.als('00000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh_c', public.create_household('WG C', 'Carla')::text;

-- 2. Strikte Trennung
select pg_temp.erwarte((select count(*) = 1 from households), 'Carla sieht nur ihren eigenen Haushalt');
select pg_temp.erwarte((select count(*) = 0 from members where household_id = (select v::uuid from ctx where k='hh_a')),
  'Carla sieht keine Mitglieder von Haushalt A');
update households set name = 'gehackt' where id = (select v::uuid from ctx where k='hh_a');
do $$ begin
  begin
    delete from households where id = (select v::uuid from ctx where k='hh_a');
    raise exception 'FEHLGESCHLAGEN: Haushalt direkt löschbar';
  exception when insufficient_privilege then raise notice 'ok: Haushalte nur über delete_household löschbar';
  end;
  begin
    perform public.delete_household((select v::uuid from ctx where k='hh_a'), 'Familie A');
    raise exception 'FEHLGESCHLAGEN: Carla konnte Haushalt A löschen';
  exception when insufficient_privilege then raise notice 'ok: Fremde können Haushalt nicht löschen';
  end;
end $$;
delete from members where household_id = (select v::uuid from ctx where k='hh_a');
do $$ begin
  begin
    insert into members (household_id, display_name) values ((select v::uuid from ctx where k='hh_a'), 'Eindringling');
    raise exception 'FEHLGESCHLAGEN: Carla konnte Person in Haushalt A anlegen';
  exception when insufficient_privilege then raise notice 'ok: Carla kann in A keine Person anlegen';
  end;
  begin
    perform public.create_invitation((select v::uuid from ctx where k='hh_a'));
    raise exception 'FEHLGESCHLAGEN: Carla konnte für A einladen';
  exception when insufficient_privilege then raise notice 'ok: Carla kann für A nicht einladen';
  end;
end $$;
reset role;
select pg_temp.erwarte((select name = 'Familie A' from households where id = (select v::uuid from ctx where k='hh_a')),
  'Fremdes Update/Delete auf Haushalt A wirkungslos');
select pg_temp.erwarte((select count(*) = 1 from members where household_id = (select v::uuid from ctx where k='hh_a')),
  'Fremdes Delete auf Mitglieder von A wirkungslos');

-- Nicht angemeldet: kein Zugriff
select pg_temp.als(null);
do $$ begin
  begin
    perform count(*) from public.households;
    raise exception 'FEHLGESCHLAGEN: anon kann households lesen';
  exception when insufficient_privilege then raise notice 'ok: anon hat keinen Zugriff auf households';
  end;
  begin
    perform public.create_household('x', 'y');
    raise exception 'FEHLGESCHLAGEN: anon kann Haushalt erstellen';
  exception when insufficient_privilege then raise notice 'ok: anon kann keinen Haushalt erstellen';
  end;
end $$;

-- 3. Module
select pg_temp.als('00000000-0000-0000-0000-00000000000a');
update households set enabled_modules = array['chores','renovation'] where id = (select v::uuid from ctx where k='hh_a');
select pg_temp.erwarte((select enabled_modules = array['chores','renovation'] from households where id = (select v::uuid from ctx where k='hh_a')),
  'Admin kann Module später ändern');
do $$ begin
  begin
    update households set enabled_modules = array['renovation'] where id = (select v::uuid from ctx where k='hh_a');
    raise exception 'FEHLGESCHLAGEN: Ämtli konnte abgewählt werden';
  exception when check_violation then raise notice 'ok: Ämtli ist nicht abwählbar';
  end;
  begin
    update households set enabled_modules = array['chores','casino'] where id = (select v::uuid from ctx where k='hh_a');
    raise exception 'FEHLGESCHLAGEN: unbekanntes Modul akzeptiert';
  exception when check_violation then raise notice 'ok: unbekannte Module werden abgelehnt';
  end;
end $$;

-- 4. Einladung
insert into ctx select 'token', token from public.create_invitation((select v::uuid from ctx where k='hh_a'), 7);
select pg_temp.erwarte((select length(v) = 64 from ctx where k='token'), 'Token hat 64 Zeichen');

select pg_temp.als('00000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select household_name = 'Familie A' and is_valid and not already_member from public.get_invitation((select v from ctx where k='token'))),
  'Vorschau zeigt Haushaltsnamen vor dem Beitritt');
select pg_temp.erwarte((select count(*) = 0 from invitations), 'Nicht-Admin sieht keine Einladungen');
select pg_temp.erwarte(public.accept_invitation((select v from ctx where k='token'), 'Ben') = (select v::uuid from ctx where k='hh_a'),
  'Ben tritt per Link bei');
select pg_temp.erwarte(public.accept_invitation((select v from ctx where k='token'), 'Ben') is not null, 'Zweiter Beitritt ist harmlos');
select pg_temp.erwarte((select count(*) = 2 from members where household_id = (select v::uuid from ctx where k='hh_a')),
  'Ben sieht die Mitgliederliste (2 Personen)');
select pg_temp.erwarte((select role = 'member' from members where user_id = auth.uid()), 'Beigetretene Person ist normales Mitglied');

-- Mitglied darf nicht Admin-Dinge tun
update households set name = 'Ben-Haus' where id = (select v::uuid from ctx where k='hh_a');
update members set role = 'admin' where user_id = auth.uid();
reset role;
select pg_temp.erwarte((select name = 'Familie A' from households where id = (select v::uuid from ctx where k='hh_a')), 'Mitglied kann Haushalt nicht umbenennen');
select pg_temp.erwarte((select role = 'member' from members where user_id = '00000000-0000-0000-0000-00000000000b'), 'Mitglied kann sich nicht selbst zum Admin machen');
select pg_temp.als('00000000-0000-0000-0000-00000000000b');
select public.set_my_display_name((select v::uuid from ctx where k='hh_a'), 'Benni');
select pg_temp.erwarte((select display_name = 'Benni' from members where user_id = auth.uid()), 'Mitglied ändert eigenen Anzeigenamen');

-- Abgelaufene und widerrufene Einladungen
reset role;
insert into invitations (household_id, token, expires_at) values ((select v::uuid from ctx where k='hh_a'), 'alt', now() - interval '1 minute');
select pg_temp.als('00000000-0000-0000-0000-00000000000d');
select pg_temp.erwarte((select not is_valid from public.get_invitation('alt')), 'Abgelaufene Einladung wird als ungültig angezeigt');
do $$ begin
  begin
    perform public.accept_invitation('alt', 'Dario');
    raise exception 'FEHLGESCHLAGEN: abgelaufene Einladung angenommen';
  exception when raise_exception then raise notice 'ok: abgelaufene Einladung wird abgelehnt';
  end;
  begin
    perform public.accept_invitation('gibtsnicht', 'Dario');
    raise exception 'FEHLGESCHLAGEN: unbekanntes Token angenommen';
  exception when no_data_found then raise notice 'ok: unbekanntes Token wird abgelehnt';
  end;
end $$;
select pg_temp.als('00000000-0000-0000-0000-00000000000a');
update invitations set revoked_at = now() where token = (select v from ctx where k='token');
select pg_temp.als('00000000-0000-0000-0000-00000000000d');
do $$ begin
  perform public.accept_invitation((select v from ctx where k='token'), 'Dario');
  raise exception 'FEHLGESCHLAGEN: widerrufene Einladung angenommen';
exception when raise_exception then raise notice 'ok: widerrufene Einladung wird abgelehnt';
end $$;
select pg_temp.erwarte((select count(*) = 0 from households), 'Dario ist nirgends Mitglied');

-- 5. Personen ohne Login
select pg_temp.als('00000000-0000-0000-0000-00000000000a');
insert into members (household_id, display_name) values ((select v::uuid from ctx where k='hh_a'), 'Lia');
select pg_temp.erwarte((select user_id is null and role = 'member' from members where display_name = 'Lia'), 'Admin legt Person ohne Login an');
do $$ begin
  update members set role = 'admin' where display_name = 'Lia';
  raise exception 'FEHLGESCHLAGEN: Person ohne Login wurde Admin';
exception when check_violation then raise notice 'ok: Person ohne Login kann nicht Admin werden';
end $$;
do $$ begin
  update members set user_id = '00000000-0000-0000-0000-00000000000d' where display_name = 'Lia';
  raise exception 'FEHLGESCHLAGEN: user_id direkt änderbar';
exception when insufficient_privilege then raise notice 'ok: Login kann nicht direkt verknüpft werden';
end $$;

-- 6. Immer mindestens eine Admin-Person
do $$ begin
  begin
    update members set role = 'member' where user_id = auth.uid();
    raise exception 'FEHLGESCHLAGEN: letzte Admin-Person herabgestuft';
  exception when raise_exception then raise notice 'ok: letzte Admin-Person kann nicht herabgestuft werden';
  end;
  begin
    perform public.leave_household((select v::uuid from ctx where k='hh_a'));
    raise exception 'FEHLGESCHLAGEN: letzte Admin-Person ausgetreten';
  exception when raise_exception then raise notice 'ok: letzte Admin-Person kann nicht austreten';
  end;
end $$;
update members set role = 'admin' where user_id = '00000000-0000-0000-0000-00000000000b';
update members set role = 'member' where user_id = auth.uid();
select pg_temp.erwarte((select role = 'member' from members where user_id = auth.uid()), 'Mit zweiter Admin-Person ist Herabstufen erlaubt');

-- Mitglied tritt aus
select pg_temp.als('00000000-0000-0000-0000-00000000000a');
delete from members where user_id = auth.uid();
select pg_temp.erwarte((select count(*) = 1 from households), 'Austritt per DELETE ist gesperrt');
select public.leave_household((select v::uuid from ctx where k='hh_a'));
select pg_temp.erwarte((select count(*) = 0 from households), 'Nach Austritt sieht Anna Haushalt A nicht mehr');

-- 7. Haushalt löschen entfernt alles
select pg_temp.als('00000000-0000-0000-0000-00000000000c');
do $$ begin
  begin
    perform public.delete_household((select v::uuid from ctx where k='hh_c'), 'WG X');
    raise exception 'FEHLGESCHLAGEN: falscher Name akzeptiert';
  exception when raise_exception then raise notice 'ok: Löschen braucht den richtigen Namen';
  end;
end $$;
select public.delete_household((select v::uuid from ctx where k='hh_c'), ' wg c ');
reset role;
select pg_temp.erwarte((select count(*) = 0 from members where household_id = (select v::uuid from ctx where k='hh_c')),
  'Haushalt löschen entfernt auch Mitglieder');

\echo 'ALLE TESTS BESTANDEN'
