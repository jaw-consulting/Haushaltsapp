-- Tests für Auftrag 2 (Ämtli, Rotation, Vertretung, Tausch, Danke, Kommentare, Einkauf, Wochenrückblick)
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
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('10000000-0000-0000-0000-00000000000a', 'eva@test'),
  ('10000000-0000-0000-0000-00000000000b', 'finn@test'),
  ('10000000-0000-0000-0000-00000000000c', 'gina@test');

-- Eva erstellt Haushalt, Finn tritt bei, Kind Mia ohne Login; Gina hat eigenen Haushalt
select pg_temp.als('10000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie E', 'Eva')::text;
insert into ctx select 'tok', token from public.create_invitation(pg_temp.c('hh'));
insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Mia');
select pg_temp.als('10000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'tok'), 'Finn');
reset role;
insert into ctx select 'eva', id::text from members where display_name = 'Eva';
insert into ctx select 'finn', id::text from members where display_name = 'Finn';
insert into ctx select 'mia', id::text from members where display_name = 'Mia';
select pg_temp.erwarte((select share_weight = 0 from members where display_name = 'Mia'), 'Person ohne Login hat Gewicht 0 (zählt nicht ins 50/50)');
select pg_temp.als('10000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh_g', public.create_household('Gina allein', 'Gina')::text;
reset role;
insert into ctx select 'gina', id::text from members where display_name = 'Gina';

-- 1. Ämtli anlegen, Rotation
select pg_temp.als('10000000-0000-0000-0000-00000000000b');
with t as (
  insert into tasks (household_id, title, category, effort, assignment, rotation_ids, repeat_unit, due_on)
  values (pg_temp.c('hh'), 'Abfall', 'waste', 's', 'rotate', array[pg_temp.c('eva'), pg_temp.c('finn')], 'week', current_date)
  returning id)
insert into ctx select 'abfall', id::text from t;
select pg_temp.erwarte((select assignee_id = pg_temp.c('eva') and created_by = pg_temp.c('finn') from tasks where id = pg_temp.c('abfall')),
  'Abwechselnd startet bei der ersten Person, Ersteller wird gesetzt');

insert into ctx select 'c1', public.complete_task(pg_temp.c('abfall'))::text;  -- Finn erledigt es für Eva
select pg_temp.erwarte((select assignee_id = pg_temp.c('finn') and due_on = current_date + 7 from tasks where id = pg_temp.c('abfall')),
  'Abhaken: nächste Woche fällig, nächste Person dran');
select pg_temp.erwarte((select member_id = pg_temp.c('finn') and points = 1 from completions where id = pg_temp.c('c1')),
  'Erledigt zählt für die Person, die es getan hat (Aufwand klein = 1 Punkt)');
select public.complete_task(pg_temp.c('abfall'));
select pg_temp.erwarte((select assignee_id = pg_temp.c('eva') from tasks where id = pg_temp.c('abfall')), 'Rotation beginnt wieder vorne');

-- Rückgängig
insert into ctx select 'c3', public.complete_task(pg_temp.c('abfall'))::text;
select public.undo_completion(pg_temp.c('c3'));
select pg_temp.erwarte((select assignee_id = pg_temp.c('eva') and due_on = current_date + 14 from tasks where id = pg_temp.c('abfall')),
  'Rückgängig stellt Fälligkeit und Person exakt wieder her');
do $$ begin
  perform public.undo_completion(pg_temp.c('c1'));
  raise exception 'FEHLGESCHLAGEN: älterer Eintrag rückgängig gemacht';
exception when raise_exception then raise notice 'ok: nur der letzte Eintrag ist rückgängig machbar';
end $$;

-- Überfällige Wiederholung springt nicht in die Vergangenheit
with t as (
  insert into tasks (household_id, title, effort, assignment, assignee_id, repeat_unit, repeat_every, due_on)
  values (pg_temp.c('hh'), 'Pflanzen giessen', 's', 'person', pg_temp.c('finn'), 'day', 3, current_date - 10)
  returning id)
insert into ctx select 'pflanzen', id::text from t;
select public.complete_task(pg_temp.c('pflanzen'));
select pg_temp.erwarte((select due_on >= current_date and due_on < current_date + 3 from tasks where id = pg_temp.c('pflanzen')),
  'Überfälliges rückt bis heute oder später vor');

-- Einmalige Aufgabe
with t as (insert into tasks (household_id, title) values (pg_temp.c('hh'), 'Lampe kaufen') returning id)
insert into ctx select 'lampe', id::text from t;
select public.complete_task(pg_temp.c('lampe'), pg_temp.c('mia'));
select pg_temp.erwarte((select done_at is not null from tasks where id = pg_temp.c('lampe')), 'Einmalige Aufgabe ist danach erledigt');
select pg_temp.erwarte((select member_id = pg_temp.c('mia') and recorded_by = pg_temp.c('finn') from completions where task_id = pg_temp.c('lampe')),
  'Abhaken für Kind ohne Login, Erfasser wird festgehalten');

-- 2. Ressorts
with a as (insert into areas (household_id, name, member_id) values (pg_temp.c('hh'), 'Wäsche', pg_temp.c('eva')) returning id)
insert into ctx select 'waesche', id::text from a;
with t as (
  insert into tasks (household_id, title, category, assignment, area_id, repeat_unit, due_on)
  values (pg_temp.c('hh'), 'Wäsche waschen', 'laundry', 'area', pg_temp.c('waesche'), 'week', current_date) returning id)
insert into ctx select 'wasch', id::text from t;
select pg_temp.erwarte((select assignee_id = pg_temp.c('eva') from tasks where id = pg_temp.c('wasch')), 'Neues Ämtli im Ressort geht an die Ressort-Person');
update areas set member_id = pg_temp.c('finn') where id = pg_temp.c('waesche');
select pg_temp.erwarte((select assignee_id = pg_temp.c('finn') from tasks where id = pg_temp.c('wasch')), 'Ressort-Wechsel nimmt die Ämtli mit');

-- 3. Trennung
do $$ begin
  insert into tasks (household_id, title, assignment, assignee_id)
  values (pg_temp.c('hh'), 'falsch', 'person', pg_temp.c('gina'));
  raise exception 'FEHLGESCHLAGEN: fremde Person zugewiesen';
exception
  when raise_exception then raise notice 'ok: Personen aus anderen Haushalten nicht zuweisbar';
end $$;
select pg_temp.als('10000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from tasks), 'Gina sieht keine Ämtli von Familie E');
select pg_temp.erwarte((select count(*) = 0 from completions), 'Gina sieht keinen Verlauf von Familie E');
update tasks set title = 'gehackt';
do $$ begin
  begin
    perform public.complete_task(pg_temp.c('abfall'));
    raise exception 'FEHLGESCHLAGEN: Gina konnte fremdes Ämtli abhaken';
  exception when no_data_found then raise notice 'ok: fremde Ämtli nicht abhakbar';
  end;
  begin
    insert into tasks (household_id, title) values (pg_temp.c('hh'), 'Eindringling');
    raise exception 'FEHLGESCHLAGEN: Gina konnte Ämtli in Familie E anlegen';
  exception when insufficient_privilege then raise notice 'ok: keine Ämtli in fremdem Haushalt anlegbar';
  end;
  begin
    insert into shopping_items (household_id, title) values (pg_temp.c('hh'), 'Bier');
    raise exception 'FEHLGESCHLAGEN: fremde Einkaufsliste beschreibbar';
  exception when insufficient_privilege then raise notice 'ok: fremde Einkaufsliste nicht beschreibbar';
  end;
  begin
    insert into completions (household_id, task_id, member_id, points) values (pg_temp.c('hh_g'), pg_temp.c('abfall'), null, 99);
    raise exception 'FEHLGESCHLAGEN: Erledigt-Eintrag direkt erstellt';
  exception when insufficient_privilege then raise notice 'ok: Erledigt-Einträge nur über Abhaken';
  end;
end $$;
reset role;
select pg_temp.erwarte((select count(*) = 0 from tasks where title = 'gehackt'), 'Fremdes Update auf Ämtli wirkungslos');

-- 4. Danke und Kommentare
select pg_temp.als('10000000-0000-0000-0000-00000000000a');
-- seit Auftrag 18 nur noch über send_thanks (Limits in der Datenbank)
select public.send_thanks(pg_temp.c('hh'), pg_temp.c('finn'), null, 'other', 's', null, pg_temp.c('c1'));
do $$ begin
  perform public.send_thanks(pg_temp.c('hh'), pg_temp.c('finn'), null, 'other', 's', null, pg_temp.c('c1'));
  raise exception 'FEHLGESCHLAGEN: doppeltes Danke';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: Danke nur einmal pro Person';
end $$;
do $$ begin
  insert into thanks (household_id, completion_id, member_id, to_member_id) values (pg_temp.c('hh'), pg_temp.c('c1'), pg_temp.c('finn'), pg_temp.c('eva'));
  raise exception 'FEHLGESCHLAGEN: Danke im Namen anderer';
exception when insufficient_privilege then raise notice 'ok: Danke nur im eigenen Namen';
end $$;
insert into comments (household_id, task_id, member_id, body) values (pg_temp.c('hh'), pg_temp.c('abfall'), pg_temp.c('eva'), 'Kartonsammlung ist am Mittwoch');
select pg_temp.als('10000000-0000-0000-0000-00000000000b');
update comments set body = 'geändert';
select pg_temp.erwarte((select body = 'Kartonsammlung ist am Mittwoch' from comments), 'Kommentare anderer nicht änderbar');

-- 5. Anstupsen
select public.nudge_task(pg_temp.c('abfall'));
do $$ begin
  perform public.nudge_task(pg_temp.c('abfall'));
  raise exception 'FEHLGESCHLAGEN: zweimal am selben Tag angestupst';
exception when raise_exception then raise notice 'ok: Anstupsen max. einmal pro Tag und Ämtli';
end $$;

-- 6. Tauschen: Eva ist bei Abfall dran, bietet an, Finn übernimmt; danach geht die Rotation normal weiter
select pg_temp.als('10000000-0000-0000-0000-00000000000b');
do $$ begin
  perform public.offer_swap(pg_temp.c('abfall'));
  raise exception 'FEHLGESCHLAGEN: Nicht-Zuständiger bietet Tausch an';
exception when raise_exception then raise notice 'ok: nur die zuständige Person bietet Tausch an';
end $$;
select pg_temp.als('10000000-0000-0000-0000-00000000000a');
select public.offer_swap(pg_temp.c('abfall'));
select pg_temp.als('10000000-0000-0000-0000-00000000000b');
select public.take_swap(pg_temp.c('abfall'));
select pg_temp.erwarte((select assignee_id = pg_temp.c('finn') and stand_in_for = pg_temp.c('eva') and swap_offered_by is null from tasks where id = pg_temp.c('abfall')),
  'Tausch: Finn übernimmt Evas Turn');
select public.complete_task(pg_temp.c('abfall'));
select pg_temp.erwarte((select assignee_id = pg_temp.c('finn') and stand_in_for is null from tasks where id = pg_temp.c('abfall')),
  'Nach dem Tausch ist regulär die nächste Person nach Eva dran');

-- 7. Abwesenheit: Finn hat Ferien, seine Ämtli gehen an Eva; danach zurück
select public.set_absence(pg_temp.c('hh'), current_date, current_date + 30, 'vacation');
select pg_temp.erwarte((select assignee_id = pg_temp.c('eva') and stand_in_for = pg_temp.c('finn') from tasks where id = pg_temp.c('abfall')),
  'Abwesenheit: Ämtli gehen an anwesende Person');
select pg_temp.als('10000000-0000-0000-0000-00000000000a');
select public.complete_task(pg_temp.c('abfall'));
select pg_temp.erwarte((select assignee_id = pg_temp.c('eva') and stand_in_for is null from tasks where id = pg_temp.c('abfall')),
  'Nach Vertretung ist die nächste in der Rotation dran (Eva)');
select pg_temp.erwarte((select assignee_id = pg_temp.c('eva') and stand_in_for = pg_temp.c('finn') from tasks where id = pg_temp.c('wasch')),
  'Ressort-Ämtli werden während der Abwesenheit vertreten');
do $$ begin
  perform public.set_absence(pg_temp.c('hh'), current_date, current_date + 1, 'sick', pg_temp.c('finn'));
  raise exception 'FEHLGESCHLAGEN: Abwesenheit für andere Erwachsene gesetzt';
exception when insufficient_privilege then raise notice 'ok: Abwesenheit nur für sich oder Personen ohne Login';
end $$;
select pg_temp.als('10000000-0000-0000-0000-00000000000b');
select public.end_absence((select id from absences where member_id = pg_temp.c('finn')));
select pg_temp.erwarte((select assignee_id = pg_temp.c('finn') and stand_in_for is null from tasks where id = pg_temp.c('wasch')),
  'Früher zurück: Ämtli gehen zurück');

-- 8. Wochenrückblick
select pg_temp.erwarte(
  (select sum(expected_share) = 1 and bool_and(expected_share is null) filter (where member_id = pg_temp.c('mia'))
   from public.weekly_review(pg_temp.c('hh'), date_trunc('week', current_date)::date)),
  'Zielanteile ergeben zusammen 100 %, Kind ohne Gewicht ausgenommen');
select pg_temp.erwarte(
  (select points > 0 from public.weekly_review(pg_temp.c('hh'), date_trunc('week', current_date)::date) where member_id = pg_temp.c('finn')),
  'Beitrag dieser Woche wird gezählt');
reset role;
insert into absences (household_id, member_id, starts_on, ends_on)
values (pg_temp.c('hh'), pg_temp.c('finn'), date_trunc('week', current_date)::date, date_trunc('week', current_date)::date + 6);
select pg_temp.als('10000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(
  (select expected_share = 0 from public.weekly_review(pg_temp.c('hh'), date_trunc('week', current_date)::date) where member_id = pg_temp.c('finn')),
  'Ganze Woche abwesend: kein erwarteter Anteil');
select pg_temp.erwarte(public.balance_alert(pg_temp.c('hh'), date_trunc('week', current_date)::date) = false,
  'Kein Ausgleichsvorschlag ohne drei schiefe Wochen');
select pg_temp.als('10000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from public.weekly_review(pg_temp.c('hh'), date_trunc('week', current_date)::date)),
  'Fremder Wochenrückblick ist leer');

-- 9. Person entfernen: fällt aus Rotation
select pg_temp.als('10000000-0000-0000-0000-00000000000a');
delete from members where id = pg_temp.c('finn');
select pg_temp.erwarte((select rotation_ids = array[pg_temp.c('eva')] from tasks where id = pg_temp.c('abfall')), 'Entfernte Person fällt aus der Rotation');
select pg_temp.erwarte((select assignment = 'person' and assignee_id = pg_temp.c('eva') from tasks where id = pg_temp.c('pflanzen')),
  'Feste Ämtli einer entfernten Person gehen an die Admin-Person');

\echo 'ALLE TESTS BESTANDEN'
