-- Tests für Auftrag 5 (Sonderfälle S1, S2, S5, S9)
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
  ('50000000-0000-0000-0000-00000000000a', 'hans@s5.test'),
  ('50000000-0000-0000-0000-00000000000b', 'ida@s5.test'),
  ('50000000-0000-0000-0000-00000000000c', 'jo@s5.test'),
  ('50000000-0000-0000-0000-00000000000d', 'kim@s5.test');

-- Hans gründet, Ida tritt bei, Lou (Jugendliche) ohne Login
select pg_temp.als('50000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie H', 'Hans')::text;
insert into ctx select 'tok', token from public.create_invitation(pg_temp.c('hh'));
insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Lou');
select pg_temp.als('50000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'tok'), 'Ida');
reset role;
insert into ctx select 'hans', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Hans';
insert into ctx select 'ida', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Ida';
insert into ctx select 'lou', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Lou';

-- S1: Lou hat schon Verlauf, bekommt später ein eigenes Konto
select pg_temp.als('50000000-0000-0000-0000-00000000000a');
with t as (insert into tasks (household_id, title) values (pg_temp.c('hh'), 'Velo putzen') returning id)
insert into ctx select 'velo', id::text from t;
select public.complete_task(pg_temp.c('velo'), pg_temp.c('lou'));

select pg_temp.als('50000000-0000-0000-0000-00000000000b');
do $$ begin
  perform public.create_member_invitation(pg_temp.c('lou'));
  raise exception 'FEHLGESCHLAGEN: Mitglied konnte persönliche Einladung erstellen';
exception when insufficient_privilege then raise notice 'ok: nur Admins laden Personen ohne Login ein';
end $$;
do $$ begin
  perform public.create_member_invitation(pg_temp.c('ida'));
  raise exception 'FEHLGESCHLAGEN: Einladung für Person mit Konto';
exception when insufficient_privilege then raise notice 'ok: keine persönliche Einladung durch Nicht-Admins';
end $$;

select pg_temp.als('50000000-0000-0000-0000-00000000000a');
do $$ begin
  perform public.create_member_invitation(pg_temp.c('ida'));
  raise exception 'FEHLGESCHLAGEN: Einladung für Person mit Konto';
exception when raise_exception then raise notice 'ok: Person mit Konto braucht keine persönliche Einladung';
end $$;
insert into ctx select 'tok_lou', token from public.create_member_invitation(pg_temp.c('lou'));

select pg_temp.als('50000000-0000-0000-0000-00000000000d');
select pg_temp.erwarte((select for_member_name = 'Lou' and is_valid from public.get_invitation((select v from ctx where k = 'tok_lou'))),
  'Persönliche Einladung zeigt, wen sie übernimmt');
select public.accept_invitation((select v from ctx where k = 'tok_lou'), '');
select pg_temp.erwarte((select user_id = auth.uid() and share_weight = 1 and display_name = 'Lou' from members where id = pg_temp.c('lou')),
  'Kim übernimmt Lou: Konto verknüpft, zählt jetzt als erwachsene Person, Name bleibt');
select pg_temp.erwarte((select count(*) = 1 from completions where member_id = pg_temp.c('lou')),
  'Verlauf der Person ohne Login bleibt erhalten');
select pg_temp.erwarte((select count(*) = 3 from members), 'Übernahme legt keine zweite Person an');

select pg_temp.als('50000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select not is_valid from public.get_invitation((select v from ctx where k = 'tok_lou'))),
  'Persönliche Einladung gilt nur einmal');
do $$ begin
  perform public.accept_invitation((select v from ctx where k = 'tok_lou'), 'Jo');
  raise exception 'FEHLGESCHLAGEN: persönliche Einladung zweimal benutzt';
exception when raise_exception then raise notice 'ok: zweite Annahme wird abgelehnt';
end $$;

-- S5: Gleichzeitig abgehakt
select pg_temp.als('50000000-0000-0000-0000-00000000000a');
with t as (
  insert into tasks (household_id, title, assignment, rotation_ids, repeat_unit, due_on)
  values (pg_temp.c('hh'), 'Abwasch', 'rotate', array[pg_temp.c('hans'), pg_temp.c('ida')], 'day', current_date) returning id)
insert into ctx select 'abwasch', id::text from t;
select pg_temp.als('50000000-0000-0000-0000-00000000000b');
select public.complete_task_once(pg_temp.c('abwasch'), current_date);
select pg_temp.als('50000000-0000-0000-0000-00000000000a');
do $$ begin
  perform public.complete_task_once(pg_temp.c('abwasch'), current_date);
  raise exception 'FEHLGESCHLAGEN: doppelt abgehakt';
exception when raise_exception then
  if sqlerrm <> 'Schon erledigt von Ida.' then raise exception 'FEHLGESCHLAGEN: Meldung war "%"', sqlerrm; end if;
  raise notice 'ok: zweites Abhaken meldet "Schon erledigt von Ida."';
end $$;
select pg_temp.erwarte((select count(*) = 1 from completions where task_id = pg_temp.c('abwasch')),
  'Gleichzeitig abgehakt zählt einmal, für die Person, die zuerst abgehakt hat');

-- S2: Austritt
select pg_temp.als('50000000-0000-0000-0000-00000000000b');
with a as (insert into areas (household_id, name, member_id) values (pg_temp.c('hh'), 'Küche', pg_temp.c('ida')) returning id)
insert into ctx select 'kueche', id::text from a;
with t as (
  insert into tasks (household_id, title, assignment, assignee_id, repeat_unit, due_on)
  values (pg_temp.c('hh'), 'Pflanzen', 'person', pg_temp.c('ida'), 'week', current_date) returning id)
insert into ctx select 'pflanzen', id::text from t;
do $$ begin
  delete from members where id = pg_temp.c('hans');
  if exists (select 1 from members where id = pg_temp.c('hans')) then
    raise notice 'ok: Mitglieder können niemanden entfernen';
  else
    raise exception 'FEHLGESCHLAGEN: Mitglied hat Admin entfernt';
  end if;
end $$;

select pg_temp.als('50000000-0000-0000-0000-00000000000a');
do $$ begin
  perform public.leave_household(pg_temp.c('hh'), pg_temp.c('lou'));
  -- Lou hat jetzt ein Konto, darf also Admin werden: Test unten prüft das Ergebnis
end $$;
reset role;
select pg_temp.erwarte((select role = 'admin' from members where id = pg_temp.c('lou')), 'Letzte Admin-Person übergibt beim Austritt');
select pg_temp.erwarte((select count(*) = 0 from members where id = pg_temp.c('hans')), 'Hans ist ausgetreten');
select pg_temp.erwarte((select member_id = pg_temp.c('lou') and recorded_by is null from completions where task_id = pg_temp.c('velo')),
  'Verlauf bleibt nach Austritt, Erfasser wird ehemaliges Mitglied');

-- Ida tritt aus: Ressort und feste Ämtli gehen an Admin Lou, Rotation läuft ohne sie
select pg_temp.als('50000000-0000-0000-0000-00000000000b');
select public.leave_household(pg_temp.c('hh'));
reset role;
select pg_temp.erwarte((select member_id = pg_temp.c('lou') from areas where id = pg_temp.c('kueche')), 'Ressort geht an Admin');
select pg_temp.erwarte((select assignee_id = pg_temp.c('lou') from tasks where id = pg_temp.c('pflanzen')), 'Festes Ämtli geht an Admin');
select pg_temp.erwarte((select assignment = 'open' and cardinality(rotation_ids) = 0 from tasks where id = pg_temp.c('abwasch')),
  'Rotation ohne verbleibende Personen wird offen');

-- Lou ist letzte Person mit Konto
select pg_temp.als('50000000-0000-0000-0000-00000000000d');
do $$ begin
  perform public.leave_household(pg_temp.c('hh'));
  raise exception 'FEHLGESCHLAGEN: letzte Person mit Konto ausgetreten';
exception when raise_exception then raise notice 'ok: letzte Person mit Konto muss den Haushalt löschen';
end $$;

-- S9: Konto löschen
select pg_temp.als('50000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh_j', public.create_household('WG J', 'Jo')::text;
insert into ctx select 'tok_j', token from public.create_invitation(pg_temp.c('hh_j'));
select pg_temp.als('50000000-0000-0000-0000-00000000000d');
select public.accept_invitation((select v from ctx where k = 'tok_j'), 'Kim');
insert into push_tokens (user_id, token, platform) values (auth.uid(), 'ExponentPushToken[kim]', 'ios');
insert into ctx select 'geloescht', array_to_string(public.prepare_account_deletion(), ',');
reset role;
select pg_temp.erwarte((select v = pg_temp.c('hh')::text from ctx where k = 'geloescht'),
  'Konto löschen: Haushalt ohne weitere Konten wird gelöscht und gemeldet');
select pg_temp.erwarte((select count(*) = 0 from households where id = pg_temp.c('hh')), 'Familie H ist weg');
select pg_temp.erwarte((select count(*) = 1 from members where household_id = pg_temp.c('hh_j')), 'In WG J bleibt nur Jo');
select pg_temp.erwarte((select count(*) = 0 from members where user_id = '50000000-0000-0000-0000-00000000000d'), 'Kim ist überall entfernt');
select pg_temp.erwarte((select count(*) = 0 from push_tokens where user_id = '50000000-0000-0000-0000-00000000000d'), 'Push-Tokens sind gelöscht');

\echo 'ALLE TESTS BESTANDEN'
