-- Auftrag 19 (spec 17): Vereinfachung, Support-Chat.
-- V3: "Wie oft?" mit Wochentagen und jährlich. V4: Abwechselnd und Ressorts entfallen -> mehrere Personen gemeinsam.
-- V10/V11: FAQ als Tabelle (ohne App-Update erweiterbar), #feedback aus dem Chat.

-- ---------------------------------------------------------------------------
-- V3: Wochentage (ISO: 1 = Montag ... 7 = Sonntag) und jährlich
-- ---------------------------------------------------------------------------
alter table public.tasks add column repeat_weekdays smallint[] not null default '{}'
  check (repeat_weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]);
alter table public.tasks drop constraint if exists tasks_repeat_unit_check;
alter table public.tasks add constraint tasks_repeat_unit_check check (repeat_unit in ('none', 'day', 'week', 'month', 'year'));

create or replace function public.next_due(p_due date, p_unit text, p_every int) returns date
language sql immutable set search_path = '' as $$
  select case p_unit
    when 'day' then p_due + p_every
    when 'week' then p_due + 7 * p_every
    when 'month' then (p_due + make_interval(months => p_every))::date
    when 'year' then (p_due + make_interval(years => p_every))::date
  end
$$;

-- Nächster Termin mit Wochentagen: der nächste gewählte Tag; bei "alle 2 Wochen" springt der Wechsel in die neue Woche entsprechend
create function public.task_next(p_due date, p_unit text, p_every int, p_weekdays smallint[]) returns date
language plpgsql immutable set search_path = '' as $$
declare
  v_d date := p_due;
begin
  if p_unit <> 'week' or coalesce(cardinality(p_weekdays), 0) = 0 then
    return public.next_due(p_due, p_unit, p_every);
  end if;
  for i in 1..7 loop
    v_d := v_d + 1;
    if extract(isodow from v_d)::int = 1 and p_every > 1 then
      v_d := v_d + 7 * (p_every - 1); -- neue Woche: Wochen dazwischen überspringen
    end if;
    if extract(isodow from v_d)::smallint = any (p_weekdays) then
      return v_d;
    end if;
  end loop;
  return public.next_due(p_due, p_unit, p_every);
end $$;

-- erster Termin: auf den ersten gewählten Wochentag ab dem Startdatum schieben
create function public.tasks_snap_weekday() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.repeat_unit = 'week' and cardinality(new.repeat_weekdays) > 0 and new.due_on is not null
     and not (extract(isodow from new.due_on)::smallint = any (new.repeat_weekdays))
     and (tg_op = 'INSERT' or new.repeat_weekdays is distinct from old.repeat_weekdays or new.due_on is distinct from old.due_on) then
    new.due_on := public.task_next(new.due_on - 1, 'week', 1, new.repeat_weekdays);
  end if;
  return new;
end $$;
create trigger tasks_snap_weekday before insert or update on public.tasks
  for each row execute function public.tasks_snap_weekday();

create or replace function public.complete_task(p_task_id uuid, p_member_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
  v_me uuid;
  v_doer uuid;
  v_next date;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_turn uuid;
  v_natural uuid;
  v_pos int;
  v_res record;
  v_id uuid;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_task.done_at is not null then
    raise exception 'Aufgabe ist schon erledigt.' using errcode = 'P0001';
  end if;
  v_me := public.my_member_id(v_task.household_id);
  v_doer := coalesce(p_member_id, v_me);
  if not exists (select 1 from public.members m where m.id = v_doer and m.household_id = v_task.household_id) then
    raise exception 'Person gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
  end if;

  insert into public.completions (household_id, task_id, member_id, recorded_by, points, prev_due_on, prev_assignee_id, prev_stand_in_for)
  values (v_task.household_id, v_task.id, v_doer, v_me, public.effort_points(v_task.effort),
          v_task.due_on, v_task.assignee_id, v_task.stand_in_for)
  returning id into v_id;

  if v_task.repeat_unit = 'none' then
    update public.tasks set done_at = now(), swap_offered_by = null where id = v_task.id;
    return v_id;
  end if;

  -- nächste Fälligkeit ab der bisherigen; liegt sie in der Vergangenheit, bis heute oder später vorrücken
  v_next := public.task_next(v_task.due_on, v_task.repeat_unit, v_task.repeat_every, v_task.repeat_weekdays);
  while v_next < v_today loop
    v_next := public.task_next(v_next, v_task.repeat_unit, v_task.repeat_every, v_task.repeat_weekdays);
  end loop;
  -- H1: saisonale Ämtli (z. B. Rasen mähen April bis Oktober) springen in den nächsten Saisonmonat
  v_next := public.season_due(v_next, v_task.season_months);

  -- wessen Turn war es eigentlich? (bei Tausch oder Vertretung die vertretene Person)
  v_turn := coalesce(v_task.stand_in_for, v_task.assignee_id);
  v_natural := v_turn;
  if v_task.assignment = 'rotate' then
    v_pos := coalesce(array_position(v_task.rotation_ids, v_turn), 0);
    v_natural := v_task.rotation_ids[(v_pos % cardinality(v_task.rotation_ids)) + 1];
  elsif v_task.assignment = 'area' then
    select a.member_id into v_natural from public.areas a where a.id = v_task.area_id;
  end if;
  -- E-C: offene Ämtli sind nach dem Erledigen wieder für alle offen
  if v_task.assignment in ('open', 'all') then
    v_natural := null;
  end if;
  select * into v_res from public.resolve_assignee(v_task.household_id, v_natural, v_next);

  update public.tasks
  set due_on = v_next, assignee_id = v_res.assignee_id, stand_in_for = v_res.stand_in_for,
      swap_offered_by = null, overdue_reminded_on = null
  where id = v_task.id;
  return v_id;
end $$;

create or replace function public.skip_task(p_task_id uuid) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
  v_next date;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_task.repeat_unit = 'none' or v_task.due_on is null then
    raise exception 'Nur wiederkehrende Ämtli können übersprungen werden.' using errcode = 'P0001';
  end if;
  v_next := public.task_next(v_task.due_on, v_task.repeat_unit, v_task.repeat_every, v_task.repeat_weekdays);
  while v_next <= v_today loop
    v_next := public.task_next(v_next, v_task.repeat_unit, v_task.repeat_every, v_task.repeat_weekdays);
  end loop;
  v_next := public.season_due(v_next, v_task.season_months);
  update public.tasks set due_on = v_next, swap_offered_by = null, overdue_reminded_on = null where id = v_task.id;
  return v_task.due_on;
end $$;

-- ---------------------------------------------------------------------------
-- V4: Abwechselnd -> mehrere Personen gemeinsam ("all" mit Personenliste), Ressort -> feste Person.
-- Die Personenliste steht weiter in rotation_ids (leer = alle).
-- ---------------------------------------------------------------------------
update public.tasks set assignment = 'all', assignee_id = null, stand_in_for = null
where assignment = 'rotate';
update public.tasks t set assignment = case when a.member_id is null then 'open' else 'person' end,
  assignee_id = a.member_id, area_id = null
from public.areas a where a.id = t.area_id and t.assignment = 'area';
update public.tasks set assignment = 'open', area_id = null where assignment = 'area';

-- ---------------------------------------------------------------------------
-- V11: Feedback aus dem Support-Chat (Text, Gerät, App-Version, Bildschirm)
-- ---------------------------------------------------------------------------
alter table public.feedback
  add column screen text check (char_length(screen) <= 120),
  add column device text check (char_length(device) <= 200),
  add column source text not null default 'form' check (source in ('form', 'chat'));
grant insert (screen, device, source) on public.feedback to authenticated;

-- ---------------------------------------------------------------------------
-- V10: FAQ für den Support-Chat. Lesen dürfen alle (auch vor der Anmeldung), schreiben nur im SQL Editor.
-- ---------------------------------------------------------------------------
create table public.support_faq (
  id bigint generated always as identity primary key,
  lang text not null default 'de' check (lang in ('de', 'fr', 'en')),
  nr int not null,
  section text,
  question text not null check (char_length(question) <= 200),
  keywords text not null default '',
  answer text not null check (char_length(answer) <= 2000),
  button text check (char_length(button) <= 60),
  constraint support_faq_nr unique (lang, nr)
);
alter table public.support_faq enable row level security;
create policy support_faq_read on public.support_faq for select to anon, authenticated using (true);
revoke all on public.support_faq from anon, authenticated;
grant select on public.support_faq to anon, authenticated;

-- Erzeugt aus claude/support/faq*.md mit scripts/faq-to-sql.js
insert into public.support_faq (lang, nr, section, question, keywords, answer, button) values
('de', 1, 'Erste Schritte', 'Wie funktioniert die App?', 'start, anfang, erklärung, tutorial, hilfe, wie geht', 'Auf dem Dashboard siehst du, was heute und diese Woche ansteht. Ämtli erstellst du mit dem Plus-Knopf, teilst sie einer oder mehreren Personen zu und stellst ein, wie oft sie anfallen. Erledigt? Antippen, fertig.', 'Tutorial starten'),
('de', 2, 'Erste Schritte', 'Kann ich das Tutorial nochmals ansehen?', 'tutorial, einführung, nochmals, wiederholen, rundgang', 'Klar. Tippe hier, und ich führe dich in einer Minute durch die App.', 'Tutorial starten'),
('de', 3, 'Erste Schritte', 'Wie lade ich meinen Partner / meine Familie ein?', 'einladen, partner, frau, mann, familie, mitglied, link, whatsapp, beitreten', 'Mehr > Mitglieder > Einladen. Teile den Link per WhatsApp, SMS oder E-Mail. Wer ihn öffnet und sich anmeldet, ist sofort in eurem Haushalt.', 'Einladen'),
('de', 4, 'Erste Schritte', 'Mein Partner hat den Link geöffnet, ist aber nicht im Haushalt.', 'link geht nicht, einladung funktioniert nicht, beitreten fehler, abgelaufen', 'Der Link gilt 7 Tage. Erstelle unter Mehr > Mitglieder > Einladen einen neuen Link. Wichtig: Dein Partner muss sich nach dem Öffnen des Links anmelden oder registrieren.', 'Einladen'),
('de', 5, 'Erste Schritte', 'Muss jeder die App haben?', 'ohne app, kein handy, partner will nicht, ohne konto', 'Nein. Du kannst Personen ohne Konto hinzufügen (z. B. Kinder) und ihnen Ämtli zuteilen. Lädt jemand die App später herunter, übernimmt er sein Profil mit allem Verlauf.', 'Person hinzufügen'),
('de', 6, 'Erste Schritte', 'Kann ich die App auf mehreren Geräten nutzen?', 'tablet, computer, zweites gerät, pc, web, browser', 'Ja. Melde dich mit derselben E-Mail an, alles ist sofort synchron. Im Browser kannst du die App auch auf dem Startbildschirm installieren.', 'App installieren'),
('de', 7, 'Erste Schritte', 'Was kostet die App?', 'preis, kosten, gratis, kostenlos, abo, bezahlen', 'Ämtli, Einkauf, Danke und die Haushaltskasse sind gratis. "Haushalt Plus" (CHF 3.50/Monat oder CHF 29/Jahr pro Haushalt) bringt Bauplaner, Sparziele, Belegscan und Fixkosten. Die ersten 30 Tage sind gratis.', 'Haushalt Plus'),
('de', 8, 'Ämtli erstellen und zuteilen', 'Wie erstelle ich ein neues Ämtli?', 'neu, erstellen, hinzufügen, aufgabe anlegen, plus', 'Tippe auf den Plus-Knopf unten rechts. Name eingeben, Person(en) wählen, Regelmässigkeit wählen, speichern. Mehr braucht es nicht.', 'Neues Ämtli'),
('de', 9, 'Ämtli erstellen und zuteilen', 'Wie teile ich ein Ämtli zu?', 'zuteilen, zuweisen, verantwortlich, wer macht, person', 'Beim Erstellen oder Bearbeiten unter "Wer?" eine oder mehrere Personen antippen.', 'Neues Ämtli'),
('de', 10, 'Ämtli erstellen und zuteilen', 'Können zwei Personen für dasselbe Ämtli verantwortlich sein?', 'beide, mehrere, zusammen, gemeinsam, alle, zwei personen', 'Ja. Wähle einfach beide (oder alle) Personen aus. Das Ämtli erscheint bei allen; wer es erledigt, bekommt die XP. Habt ihr es zusammen gemacht, tippe "Zusammen gemacht", dann bekommen alle die vollen XP.', null),
('de', 11, 'Ämtli erstellen und zuteilen', 'Kann ich ein Ämtli niemandem zuteilen?', 'niemand, später, offen, unbekannt, noch nicht', 'Ja, lass "Wer?" leer. Es erscheint dann bei allen mit dem Vermerk "offen", und wer Zeit hat, übernimmt es.', null),
('de', 12, 'Ämtli erstellen und zuteilen', 'Wie stelle ich ein, wie oft ein Ämtli anfällt?', 'regelmässig, wiederholen, täglich, wöchentlich, monatlich, jährlich, intervall, wie oft', 'Beim Erstellen oder Bearbeiten unter "Wie oft?": einmalig, täglich, wöchentlich (mit Wochentag), alle 2 Wochen, monatlich, jährlich oder eigene Angabe (z. B. alle 10 Tage).', null),
('de', 13, 'Ämtli erstellen und zuteilen', 'Kann ich ein Ämtli nur an bestimmten Wochentagen machen?', 'wochentag, montag, nur am, bestimmter tag, wochenende', 'Ja. Wähle "Wöchentlich" und tippe die Tage an, z. B. Montag und Donnerstag.', null),
('de', 14, 'Ämtli erstellen und zuteilen', 'Wie ändere ich ein Ämtli?', 'ändern, bearbeiten, umbenennen, editieren, anpassen', 'Ämtli antippen > Bearbeiten. Du kannst Name, Personen, Regelmässigkeit und Aufwand ändern.', null),
('de', 15, 'Ämtli erstellen und zuteilen', 'Wie lösche ich ein Ämtli?', 'löschen, entfernen, weg, wegmachen, delete', 'In der Liste nach links wischen > Löschen, oder Ämtli antippen > Löschen. Bei wiederkehrenden Ämtli wählst du "Nur dieses Mal" oder "Ganz löschen". 5 Sekunden lang kannst du es rückgängig machen.', null),
('de', 16, 'Ämtli erstellen und zuteilen', 'Wie lösche ich mehrere Ämtli auf einmal?', 'mehrere löschen, alle löschen, aufräumen, viele', 'In "Ämtli" ein Ämtli lange drücken, weitere antippen, dann "Löschen".', null),
('de', 17, 'Ämtli erstellen und zuteilen', 'Gibt es fertige Vorlagen?', 'vorlagen, vorschläge, ideen, liste, beispiele, katalog', 'Ja, über 190 Ämtli aus dem echten Alltag, von Abwaschen bis Reifenwechsel. Tab "Ämtli" > "Aus Vorlagen".', 'Vorlagen'),
('de', 18, 'Ämtli erstellen und zuteilen', 'Was bedeutet der Aufwand (klein, mittel, gross)?', 'aufwand, klein, mittel, gross, punkte, schwierigkeit', 'Er sagt, wie viel Arbeit ein Ämtli ist: klein unter 10 Minuten (10 XP), mittel bis 45 Minuten (20 XP), gross länger (30 XP). So zählt Bad putzen mehr als Geschirrspüler ausräumen.', null),
('de', 19, 'Ämtli erstellen und zuteilen', 'Ich will ein Ämtli verschieben.', 'verschieben, später, morgen, keine zeit, aufschieben', 'Ämtli antippen > Bearbeiten > "Ab wann?" und ein neues Datum wählen. Ist es überfällig, bietet das Ämtli auch "Auf morgen" und "In einer Woche" an.', null),
('de', 20, 'Ämtli erstellen und zuteilen', 'Wie gebe ich ein Ämtli ab oder tausche es?', 'tauschen, abgeben, übernehmen, keine lust, krank', 'Ämtli antippen > Bearbeiten > andere Person wählen. Oder sprich es kurz ab und lass die andere Person es übernehmen.', null),
('de', 21, 'Ämtli erstellen und zuteilen', 'Ich bin in den Ferien / krank.', 'ferien, urlaub, krank, abwesend, weg, nicht da', 'Mehr > Abwesenheit. Solange du weg bist, gehen deine Ämtli an die anderen und zählen nicht gegen dich.', 'Abwesenheit'),
('de', 22, 'Dashboard und Erledigen', 'Was sehe ich auf dem Dashboard?', 'dashboard, startseite, übersicht, heute, woche', 'Oben deine Ämtli für heute, darunter die für diese Woche. Überfälliges ist orange markiert.', null),
('de', 23, 'Dashboard und Erledigen', 'Wie hake ich ein Ämtli ab?', 'abhaken, erledigt, fertig, gemacht, check', 'Auf den Kreis tippen oder nach rechts wischen. 5 Sekunden lang kannst du es rückgängig machen.', null),
('de', 24, 'Dashboard und Erledigen', 'Ich habe aus Versehen abgehakt.', 'versehen, falsch abgehakt, rückgängig, zurück, undo', 'Tippe sofort auf "Rückgängig". Später: Mehr > Statistik > Verlauf > Eintrag antippen > Rückgängig.', null),
('de', 25, 'Dashboard und Erledigen', 'Ich habe etwas erledigt, das nicht in der Liste steht.', 'erledigt eintragen, ungeplant, spontan, nicht geplant, zusätzlich', 'Plus-Knopf > "Erledigt eintragen". Zwei Tipps, und es zählt mit.', 'Erledigt eintragen'),
('de', 26, 'Dashboard und Erledigen', 'Warum ist ein Ämtli orange/rot?', 'orange, rot, überfällig, farbe, warnung', 'Es ist überfällig. Erledige es, verschiebe es oder passe an, wie oft es anfällt.', null),
('de', 27, 'Dashboard und Erledigen', 'Kann ich auch die Ämtli der anderen sehen?', 'andere, partner ämtli, alle sehen, wer macht was', 'Ja. Auf dem Dashboard oben "Alle" statt "Ich" antippen.', null),
('de', 28, 'Dashboard und Erledigen', 'Kann ich ein Ämtli meines Partners erledigen?', 'für partner, statt ihm, übernommen, ihr ämtli', 'Ja, einfach abhaken. Die XP bekommt, wer es gemacht hat.', null),
('de', 29, 'Danke, XP, Levels, Sterne', 'Wie sage ich Danke?', 'danke, merci, dankeschön, loben, wertschätzung', 'Plus-Knopf > "Danke sagen", oder unter Mehr > Statistik > Verlauf aufs Herz tippen, Person und Sache wählen. Sie bekommt eine Nachricht und XP.', 'Danke sagen'),
('de', 30, 'Danke, XP, Levels, Sterne', 'Warum bekomme ich XP fürs Danke sagen?', 'xp danke, belohnung danke', 'Weil Hinschauen auch Arbeit ist. Du bekommst 5 XP, höchstens dreimal pro Tag.', null),
('de', 31, 'Danke, XP, Levels, Sterne', 'Jemand hat mir für etwas gedankt, das ich nicht gemacht habe.', 'nicht ich, falsch gedankt, war nicht ich', 'Tippe in der Nachricht auf "Das war nicht ich". Dann wird es zurückgenommen.', null),
('de', 32, 'Danke, XP, Levels, Sterne', 'Was sind XP und Levels?', 'xp, level, punkte, aufsteigen, stufe', 'Für jedes erledigte Ämtli bekommst du XP (10, 20 oder 30 je nach Aufwand). Mit genug XP steigst du ein Level auf. Das ist dein persönlicher Fortschritt, keine Rangliste.', null),
('de', 33, 'Danke, XP, Levels, Sterne', 'Wie bekommt mein Kind Sterne?', 'sterne, kind, belohnung kind, stern schenken', 'Das Kind hakt sein Ämtli im Kindermodus ab, ein Elternteil bestätigt, und es bekommt 1 bis 3 Sterne. Für besondere Leistungen könnt ihr direkt einen Stern schenken.', 'Kindermodus'),
('de', 34, 'Danke, XP, Levels, Sterne', 'Wie stelle ich Belohnungen für Kinder ein?', 'belohnung, preis, wunsch kind, eintauschen', 'Mehr > Kinder > Belohnungen. Lege fest, was es für wie viele Sterne gibt, z. B. "Glace = 10 Sterne".', null),
('de', 35, 'Danke, XP, Levels, Sterne', 'Was ist der Kindermodus?', 'kindermodus, kinder, kinderansicht, bilder', 'Eine einfache Ansicht mit Bildern für Kinder, auf deinem Handy oder einem Familien-Tablet. Das Kind braucht kein eigenes Konto.', 'Kindermodus'),
('de', 36, 'Fairness und Statistik', 'Wo sehe ich, wer wie viel macht?', 'statistik, prozent, wer macht wie viel, verteilung, fair', 'Mehr > Statistik. Du siehst den Anteil jeder Person in Prozent und die Anzahl erledigter Ämtli.', 'Statistik'),
('de', 37, 'Fairness und Statistik', 'Warum zählt nicht einfach die Anzahl Ämtli?', 'anzahl, gezählt, berechnung, warum prozent', 'Weil ein grosses Ämtli mehr Arbeit ist als ein kleines. Die Prozent rechnen mit dem Aufwand, die Anzahl steht darunter.', null),
('de', 38, 'Fairness und Statistik', 'Einer von uns ist mehr zu Hause. Kann der mehr übernehmen?', 'mehr zuhause, teilzeit, ungleich, anteil, 60 40', 'Ja. Mehr > Statistik > Aufteilung, z. B. 60/40. Die andere Person muss zustimmen.', 'Aufteilung'),
('de', 39, 'Fairness und Statistik', 'Zählt Arbeit am Umbau oder am Auto auch?', 'umbau, auto, garten, zählt das, handwerk', 'Ja. Ämtli wie Reifendruck prüfen zählen normal, Arbeit an Bauprojekten über die erfasste Zeit.', null),
('de', 40, 'Einkauf', 'Wie funktioniert die Einkaufsliste?', 'einkauf, einkaufsliste, posten, kaufen, liste', 'Tab "Einkauf": eintippen, Enter. Mehrere Dinge mit Komma trennen. Alle sehen die Liste sofort.', 'Einkauf'),
('de', 41, 'Einkauf', 'Wie hake ich im Laden ab?', 'im laden, gekauft, abhaken einkauf', 'Antippen, und es rutscht nach unten. "Alles Gekaufte entfernen" räumt auf.', null),
('de', 42, 'Einkauf', 'Kann ich mehrere Listen haben?', 'mehrere listen, baumarkt, apotheke, zweite liste', 'Ja, mit Haushalt Plus, z. B. für Baumarkt oder Apotheke.', null),
('de', 43, 'Haushaltskasse', 'Wie funktioniert die Haushaltskasse?', 'kasse, haushaltskasse, geld, gemeinsam, finanzen, splitt', 'Jede Person zahlt monatlich ein. Ausgaben erfasst ihr mit Betrag und Beleg. Ende Monat zeigt die Bilanz, wer wem wie viel überweist.', 'Haushaltskasse'),
('de', 44, 'Haushaltskasse', 'Wie erfasse ich eine Ausgabe?', 'ausgabe, beleg, quittung, betrag erfassen, bezahlt', 'Finanzen > Kasse > Plus. Betrag, wer bezahlt hat, für wen. Beleg fotografieren optional.', null),
('de', 45, 'Haushaltskasse', 'Wie teile ich eine Ausgabe nur zwischen zwei Personen?', 'nur zwei, aufteilen, für wen, teilweise', 'Beim Erfassen unter "Für wen" nur diese Personen auswählen.', null),
('de', 46, 'Haushaltskasse', 'Was heisst "gleicht aus" in der Bilanz?', 'gleicht aus, schuld, schulden, saldo, bilanz', 'Diese Person überweist den Betrag an die andere, damit alles ausgeglichen ist. Bezahlen per TWINT oder Überweisung, dann "Als erledigt markieren".', null),
('de', 47, 'Haushaltskasse', 'Liest die App den Beleg automatisch?', 'scan, beleg lesen, automatisch, foto quittung', 'Ja, mit Haushalt Plus liest sie Betrag, Datum und Geschäft. Du kannst alles korrigieren.', null),
('de', 48, 'Haushaltskasse', 'Wie richte ich Fixkosten wie Miete ein?', 'fixkosten, miete, wiederkehrend, serafe, strom, versicherung', 'Finanzen > Kasse > Fixkosten (Haushalt Plus). Sie werden jeden Monat automatisch erfasst.', null),
('de', 49, 'Bauplaner und Sparziele', 'Wie plane ich ein Bauprojekt?', 'bau, umbau, projekt, renovation, bauplaner', 'Mehr > Projekte > Neu. Phasen und Aufgaben anlegen, Pläne hochladen, Budget und Material erfassen. Alle im Haushalt sehen den Fortschritt.', 'Projekte'),
('de', 50, 'Bauplaner und Sparziele', 'Kann ich Pläne oder Zeichnungen hochladen?', 'plan, zeichnung, skizze, pdf, foto, grundriss, masse', 'Ja. Im Projekt > Pläne: Foto oder PDF hochladen und Notizen, Pfeile und Masse einzeichnen. Oder eine einfache Skizze direkt in der App zeichnen.', null),
('de', 51, 'Bauplaner und Sparziele', 'Wie behalte ich das Budget im Griff?', 'budget, kosten, offerte, rechnung', 'Im Projekt > Kosten: Budget festlegen, Kosten mit Beleg erfassen. Die App zeigt, wie viel noch übrig ist.', null),
('de', 52, 'Bauplaner und Sparziele', 'Wie erstelle ich ein Sparziel?', 'sparziel, sparen, ferien sparen, ziel', 'Finanzen > Sparziele > Neu. Betrag und Datum festlegen, Einzahlungen erfassen.', 'Sparziele'),
('de', 53, 'Benachrichtigungen', 'Ich bekomme keine Erinnerungen.', 'keine benachrichtigung, push, erinnerung kommt nicht, mitteilung', 'Prüfe Mehr > Einstellungen > Erinnerungen und in den Handy-Einstellungen, ob die App Mitteilungen senden darf.', null),
('de', 54, 'Benachrichtigungen', 'Ich bekomme zu viele Benachrichtigungen.', 'zu viele, nervt, stumm, ausschalten, ruhe', 'Mehr > Einstellungen > Erinnerungen: Zeit ändern oder einzelne Arten ausschalten.', null),
('de', 55, 'Benachrichtigungen', 'Wann kommt die tägliche Erinnerung?', 'uhrzeit, morgen, wann erinnerung', 'Standard 7:30 Uhr. Ändern unter Mehr > Einstellungen > Erinnerungen.', null),
('de', 56, 'Konto und Haushalt', 'Ich habe mein Passwort vergessen.', 'passwort vergessen, login geht nicht, anmelden, kennwort', 'Auf der Anmeldeseite "Passwort vergessen" antippen. Du bekommst einen Link per E-Mail.', null),
('de', 57, 'Konto und Haushalt', 'Wie ändere ich meinen Namen?', 'name ändern, anzeigename, profil', 'Mehr > Mitglieder > dein Name > Bearbeiten.', null),
('de', 58, 'Konto und Haushalt', 'Wie entferne ich jemanden aus dem Haushalt?', 'entfernen, rauswerfen, mitglied löschen', 'Als Admin: Mehr > Mitglieder > Person > Entfernen.', null),
('de', 59, 'Konto und Haushalt', 'Wie verlasse ich den Haushalt?', 'verlassen, austreten, trennung, ausziehen', 'Mehr > Einstellungen > Haushalt verlassen. Deine offenen Ämtli gehen an die anderen.', null),
('de', 60, 'Konto und Haushalt', 'Wie lösche ich mein Konto?', 'konto löschen, account löschen, daten löschen', 'Mehr > Einstellungen > Konto löschen. Deine Daten werden sofort gelöscht.', null),
('de', 61, 'Konto und Haushalt', 'Wie wähle ich Bereiche wie Bauplaner ab?', 'module, ausschalten, brauche ich nicht, bereiche', 'Mehr > Einstellungen > Funktionen. Ein- oder ausschalten.', null),
('de', 62, 'Konto und Haushalt', 'Wie ändere ich die Sprache?', 'sprache, französisch, englisch, langue, language', 'Mehr > Einstellungen > Sprache: Deutsch, Français, English.', null),
('de', 63, 'Konto und Haushalt', 'Gibt es einen Dunkelmodus?', 'dunkel, dark mode, nachtmodus, hell', 'Ja. Mehr > Einstellungen > Design, oder Sonne/Mond-Knopf.', null),
('de', 64, 'Datenschutz', 'Wer sieht meine Daten?', 'datenschutz, privat, wer sieht, sicher', 'Nur die Mitglieder eures Haushalts. Alle Erwachsenen sehen dasselbe, es gibt keine geheime Admin-Ansicht.', null),
('de', 65, 'Datenschutz', 'Wo werden die Daten gespeichert?', 'server, schweiz, speicherort, daten wo', 'In der Schweiz (Rechenzentrum Zürich). Keine Werbung, kein Verkauf von Daten.', null),
('de', 66, 'Datenschutz', 'Kann ich meine Daten exportieren?', 'export, herunterladen, backup, csv, pdf', 'Mehr > Einstellungen > Daten exportieren (CSV oder PDF).', 'Export'),
('de', 67, 'Datenschutz', 'Ist meine Bank verbunden?', 'bank, konto verbinden, kreditkarte', 'Nein. Beträge erfasst ihr selbst. Die App hat keinen Zugriff auf eure Bank.', null),
('de', 68, 'Probleme', 'Die App ist langsam / lädt nicht.', 'langsam, lädt nicht, hängt, weiss, fehler', 'Prüfe deine Internetverbindung und starte die App neu. Hilft das nicht, schreib #feedback mit kurzer Beschreibung.', null),
('de', 69, 'Probleme', 'Mein Partner sieht meine Änderungen nicht.', 'sync, synchron, sieht nicht, aktualisiert nicht', 'Beide brauchen Internet. Zieh die Liste nach unten, um zu aktualisieren. Prüft, ob ihr im selben Haushalt seid (Mehr > Mitglieder).', null),
('de', 70, 'Probleme', 'Ein Knopf ist verdeckt / ich kann etwas nicht antippen.', 'verdeckt, überlappt, knopf geht nicht, abgeschnitten', 'Bitte schreib #feedback mit Gerät und Bildschirm, wir beheben das schnell. Ein Screenshot hilft.', null),
('de', 71, 'Probleme', 'Ich habe einen Fehler gefunden.', 'fehler, bug, kaputt, funktioniert nicht, problem', 'Danke! Schreib #feedback und beschreibe kurz, was passiert ist.', null),
('de', 72, 'Feedback', 'Wie gebe ich Feedback?', 'feedback, vorschlag, idee, wunsch, kritik, verbesserung', 'Schreib einfach #feedback und gleich danach deine Nachricht, z. B. "#feedback Ich hätte gern einen Kalender". Es geht direkt ans Team.', null),
('de', 73, 'Feedback', 'Kann ich mir eine Funktion wünschen?', 'wunsch, neue funktion, fehlt, hätte gern', 'Ja, sehr gerne: #feedback und dein Wunsch.', null),
('de', 74, 'Ergänzt nach Nachtest (2026-12-06)', 'Wie trage ich Wäsche, Kochen, Abfall usw. als Ämtli ein?', 'wäsche, waschen, kochen, abfall, putzen, staubsaugen, einkaufen, auto, reifen, garten, rasen, holz', 'Plus-Knopf > Neues Ämtli, Namen eintippen, Person und "Wie oft?" wählen. Oder Tab "Ämtli" > "Aus Vorlagen" und das passende Ämtli antippen.', 'Aus Vorlagen'),
('de', 75, 'Ergänzt nach Nachtest (2026-12-06)', 'Wie sehe ich nur meine Ämtli?', 'nur meine, meine ämtli, ich, filter', 'Auf dem Dashboard oben "Ich" antippen. "Alle" zeigt den ganzen Haushalt.', null),
('fr', 1, 'Premiers pas', 'Comment fonctionne l''app ?', 'début, commencer, explication, tutoriel, aide, comment ça marche', 'Sur le tableau de bord, tu vois ce qui est prévu aujourd''hui et cette semaine. Tu crées les tâches avec le bouton plus, tu les attribues à une ou plusieurs personnes et tu choisis leur fréquence. C''est fait ? Touche, terminé.', 'Tutorial starten'),
('fr', 2, 'Premiers pas', 'Puis-je revoir le tutoriel ?', 'tutoriel, introduction, revoir, répéter, visite, tour', 'Bien sûr. Touche ici et je te fais visiter l''app en une minute.', 'Tutorial starten'),
('fr', 3, 'Premiers pas', 'Comment inviter mon/ma partenaire ou ma famille ?', 'inviter, invitation, partenaire, conjoint, famille, membre, lien, whatsapp, rejoindre', 'Plus > Membres > Inviter. Partage le lien par WhatsApp, SMS ou e-mail. Qui l''ouvre et se connecte rejoint tout de suite votre ménage.', 'Einladen'),
('fr', 4, 'Premiers pas', 'Mon/ma partenaire a ouvert le lien mais n''est pas dans le ménage.', 'lien ne marche pas, invitation ne fonctionne pas, rejoindre erreur, expiré', 'Le lien est valable 7 jours. Crée un nouveau lien sous Plus > Membres > Inviter. Important : après avoir ouvert le lien, il faut se connecter ou créer un compte.', 'Einladen'),
('fr', 5, 'Premiers pas', 'Tout le monde doit-il avoir l''app ?', 'sans app, pas de natel, pas de téléphone, ne veut pas, sans compte', 'Non. Tu peux ajouter des personnes sans compte (p. ex. des enfants) et leur attribuer des tâches. Si quelqu''un télécharge l''app plus tard, il reprend son profil avec tout l''historique.', 'Person hinzufügen'),
('fr', 6, 'Premiers pas', 'Puis-je utiliser l''app sur plusieurs appareils ?', 'tablette, ordinateur, deuxième appareil, pc, web, navigateur', 'Oui. Connecte-toi avec le même e-mail, tout est synchronisé tout de suite. Dans le navigateur, tu peux aussi installer l''app sur l''écran d''accueil.', 'App installieren'),
('fr', 7, 'Premiers pas', 'Combien coûte l''app ?', 'prix, coût, gratuit, abonnement, payer', 'Les tâches, les courses, les mercis et la caisse du ménage sont gratuits. « Haushalt Plus » (CHF 3.50 par mois ou CHF 29 par an et par ménage) ajoute le planificateur de travaux, les objectifs d''épargne, le scan des tickets et les frais fixes. Les 30 premiers jours sont gratuits.', 'Haushalt Plus'),
('fr', 8, 'Créer et attribuer des tâches', 'Comment créer une nouvelle tâche ?', 'nouveau, nouvelle, créer, ajouter, tâche, plus', 'Touche le bouton plus en bas à droite. Saisis le nom, choisis la ou les personnes et la fréquence, enregistre. C''est tout.', 'Neues Ämtli'),
('fr', 9, 'Créer et attribuer des tâches', 'Comment attribuer une tâche ?', 'attribuer, assigner, responsable, qui fait, personne', 'En créant ou en modifiant la tâche, touche une ou plusieurs personnes sous « Qui ? ».', 'Neues Ämtli'),
('fr', 10, 'Créer et attribuer des tâches', 'Deux personnes peuvent-elles être responsables de la même tâche ?', 'les deux, plusieurs, ensemble, commun, tous, deux personnes', 'Oui. Choisis simplement les deux (ou tout le monde). La tâche apparaît chez tous ; qui la fait reçoit les XP. Si vous l''avez faite ensemble, touche « Fait ensemble » et chacun reçoit tous les XP.', null),
('fr', 11, 'Créer et attribuer des tâches', 'Puis-je laisser une tâche sans personne ?', 'personne, plus tard, ouvert, inconnu, pas encore', 'Oui, laisse « Qui ? » vide. Elle apparaît alors chez tous avec la mention « ouvert », et qui a le temps s''en charge.', null),
('fr', 12, 'Créer et attribuer des tâches', 'Comment choisir la fréquence d''une tâche ?', 'régulier, répéter, chaque jour, quotidien, hebdomadaire, mensuel, annuel, intervalle, fréquence', 'En créant ou en modifiant, sous « Fréquence ? » : une fois, chaque jour, chaque semaine (avec jour), toutes les 2 semaines, chaque mois, chaque année ou personnalisé (p. ex. tous les 10 jours).', null),
('fr', 13, 'Créer et attribuer des tâches', 'Puis-je faire une tâche seulement certains jours ?', 'jour de la semaine, lundi, seulement le, jour précis, week-end', 'Oui. Choisis « Chaque semaine » et touche les jours, p. ex. lundi et jeudi.', null),
('fr', 14, 'Créer et attribuer des tâches', 'Comment modifier une tâche ?', 'modifier, changer, renommer, éditer, adapter', 'Touche la tâche > Modifier. Tu peux changer le nom, les personnes, la fréquence et l''effort.', null),
('fr', 15, 'Créer et attribuer des tâches', 'Comment supprimer une tâche ?', 'supprimer, effacer, enlever, delete', 'Dans la liste, glisse vers la gauche > Supprimer, ou touche la tâche > Supprimer. Pour une tâche récurrente, choisis « Seulement cette fois » ou « Supprimer tout ». Tu peux annuler pendant 5 secondes.', null),
('fr', 16, 'Créer et attribuer des tâches', 'Comment supprimer plusieurs tâches à la fois ?', 'supprimer plusieurs, tout supprimer, ranger, beaucoup', 'Dans « Tâches », appuie longuement sur une tâche, touche les autres, puis « Supprimer ».', null),
('fr', 17, 'Créer et attribuer des tâches', 'Y a-t-il des modèles tout faits ?', 'modèles, suggestions, idées, liste, exemples, catalogue', 'Oui, plus de 190 tâches du quotidien, de la vaisselle au changement de pneus. Onglet « Tâches » > « Depuis les modèles ».', 'Vorlagen'),
('fr', 18, 'Créer et attribuer des tâches', 'Que signifie l''effort (petit, moyen, grand) ?', 'effort, petit, moyen, grand, points, difficulté', 'Il dit combien de travail représente une tâche : petit moins de 10 minutes (10 XP), moyen jusqu''à 45 minutes (20 XP), grand plus long (30 XP). Ainsi, nettoyer la salle de bain compte plus que vider le lave-vaisselle.', null),
('fr', 19, 'Créer et attribuer des tâches', 'Je veux déplacer une tâche.', 'déplacer, plus tard, demain, pas le temps, reporter', 'Touche la tâche > Modifier > « À partir de quand ? » et choisis une nouvelle date. Si elle est en retard, la tâche propose aussi « À demain » et « Dans une semaine ».', null),
('fr', 20, 'Créer et attribuer des tâches', 'Comment céder ou échanger une tâche ?', 'échanger, céder, reprendre, pas envie, malade', 'Touche la tâche > Modifier > choisis une autre personne. Ou parlez-en brièvement et laisse l''autre la reprendre.', null),
('fr', 21, 'Créer et attribuer des tâches', 'Je suis en vacances / malade.', 'vacances, congé, malade, absent, parti, pas là', 'Plus > Réglages > Absence. Pendant ton absence, tes tâches vont aux autres et ne comptent pas contre toi.', 'Abwesenheit'),
('fr', 22, 'Tableau de bord et cocher', 'Que vois-je sur le tableau de bord ?', 'tableau de bord, accueil, aperçu, aujourd''hui, semaine', 'En haut tes tâches du jour, en dessous celles de la semaine. Ce qui est en retard est marqué en orange.', null),
('fr', 23, 'Tableau de bord et cocher', 'Comment cocher une tâche ?', 'cocher, fait, terminé, fini, check', 'Touche le cercle ou glisse vers la droite. Tu peux annuler pendant 5 secondes.', null),
('fr', 24, 'Tableau de bord et cocher', 'J''ai coché par erreur.', 'erreur, coché par erreur, annuler, retour, undo', 'Touche tout de suite « Annuler ». Plus tard : Plus > Statistiques > Historique > touche l''entrée > Annuler.', null),
('fr', 25, 'Tableau de bord et cocher', 'J''ai fait quelque chose qui n''est pas dans la liste.', 'noter fait, imprévu, spontané, pas prévu, en plus', 'Bouton plus > « Noter comme fait ». Deux touches et ça compte.', 'Erledigt eintragen'),
('fr', 26, 'Tableau de bord et cocher', 'Pourquoi une tâche est-elle orange/rouge ?', 'orange, rouge, en retard, couleur, avertissement', 'Elle est en retard. Fais-la, déplace-la ou adapte sa fréquence.', null),
('fr', 27, 'Tableau de bord et cocher', 'Puis-je voir les tâches des autres ?', 'autres, tâches partenaire, tout voir, qui fait quoi', 'Oui. Sur le tableau de bord, touche « Tous » au lieu de « Moi ».', null),
('fr', 28, 'Tableau de bord et cocher', 'Puis-je faire une tâche de mon/ma partenaire ?', 'pour partenaire, à sa place, repris, sa tâche', 'Oui, coche-la simplement. Les XP vont à qui l''a faite.', null),
('fr', 29, 'Merci, XP, niveaux, étoiles', 'Comment dire merci ?', 'merci, remercier, féliciter, reconnaissance', 'Bouton plus > « Dire merci », choisis la personne et la chose, ou touche le cœur sous Plus > Statistiques > Historique. Elle reçoit un message et des XP.', 'Danke sagen'),
('fr', 30, 'Merci, XP, niveaux, étoiles', 'Pourquoi je reçois des XP pour dire merci ?', 'xp merci, récompense merci', 'Parce que remarquer, c''est aussi du travail. Tu reçois 5 XP, au maximum trois fois par jour.', null),
('fr', 31, 'Merci, XP, niveaux, étoiles', 'Quelqu''un m''a remercié pour quelque chose que je n''ai pas fait.', 'pas moi, merci erroné, ce n''était pas moi', 'Dans le message, touche « Ce n''était pas moi ». Le merci est alors retiré.', null),
('fr', 32, 'Merci, XP, niveaux, étoiles', 'Que sont les XP et les niveaux ?', 'xp, niveau, points, monter, palier', 'Pour chaque tâche faite, tu reçois des XP (10, 20 ou 30 selon l''effort). Avec assez de XP, tu montes d''un niveau. C''est ta progression personnelle, pas un classement.', null),
('fr', 33, 'Merci, XP, niveaux, étoiles', 'Comment mon enfant reçoit-il des étoiles ?', 'étoiles, enfant, récompense enfant, offrir étoile', 'L''enfant coche sa tâche en mode enfants, un parent confirme et il reçoit 1 à 3 étoiles. Pour quelque chose de spécial, vous pouvez offrir une étoile directement.', 'Kindermodus'),
('fr', 34, 'Merci, XP, niveaux, étoiles', 'Comment définir des récompenses pour les enfants ?', 'récompense, prix, souhait enfant, échanger', 'Plus > Enfants > Récompenses. Définis ce qu''il y a pour combien d''étoiles, p. ex. « Glace = 10 étoiles ».', null),
('fr', 35, 'Merci, XP, niveaux, étoiles', 'Qu''est-ce que le mode enfants ?', 'mode enfants, enfants, vue enfants, images', 'Une vue simple avec des images pour les enfants, sur ton téléphone ou une tablette familiale. L''enfant n''a pas besoin de compte.', 'Kindermodus'),
('fr', 36, 'Équité et statistiques', 'Où vois-je qui fait combien ?', 'statistiques, pourcentage, qui fait combien, répartition, équitable', 'Plus > Statistiques. Tu vois la part de chaque personne en pour cent et le nombre de tâches faites.', 'Statistik'),
('fr', 37, 'Équité et statistiques', 'Pourquoi ne pas simplement compter le nombre de tâches ?', 'nombre, compté, calcul, pourquoi pourcentage', 'Parce qu''une grande tâche demande plus de travail qu''une petite. Les pourcentages tiennent compte de l''effort, le nombre figure en dessous.', null),
('fr', 38, 'Équité et statistiques', 'L''un de nous est plus souvent à la maison. Peut-il en faire plus ?', 'plus à la maison, temps partiel, inégal, part, 60 40', 'Oui. Plus > Statistiques > Répartition, p. ex. 60/40. L''autre personne doit accepter.', 'Aufteilung'),
('fr', 39, 'Équité et statistiques', 'Le travail de rénovation ou sur la voiture compte-t-il aussi ?', 'rénovation, voiture, jardin, est-ce que ça compte, bricolage', 'Oui. Les tâches comme contrôler la pression des pneus comptent normalement, le travail sur les projets de construction compte selon le temps saisi.', null),
('fr', 40, 'Courses', 'Comment fonctionne la liste de courses ?', 'courses, liste de courses, commissions, acheter, liste', 'Onglet « Courses » : tape, Entrée. Sépare plusieurs articles par une virgule. Tout le monde voit la liste tout de suite.', 'Einkauf'),
('fr', 41, 'Courses', 'Comment cocher au magasin ?', 'au magasin, acheté, cocher courses', 'Touche, et l''article descend. « Retirer tout ce qui est acheté » fait le ménage.', null),
('fr', 42, 'Courses', 'Puis-je avoir plusieurs listes ?', 'plusieurs listes, magasin de bricolage, pharmacie, deuxième liste', 'Oui, avec Haushalt Plus, p. ex. pour le magasin de bricolage ou la pharmacie.', null),
('fr', 43, 'Caisse du ménage', 'Comment fonctionne la caisse du ménage ?', 'caisse, caisse du ménage, argent, commun, finances, partager', 'Chaque personne verse un montant chaque mois. Vous saisissez les dépenses avec montant et ticket. À la fin du mois, le bilan montre qui doit verser combien à qui.', 'Haushaltskasse'),
('fr', 44, 'Caisse du ménage', 'Comment saisir une dépense ?', 'dépense, ticket, quittance, saisir montant, payé', 'Finances > Caisse > Plus. Montant, qui a payé, pour qui. Photo du ticket facultative.', null),
('fr', 45, 'Caisse du ménage', 'Comment partager une dépense entre deux personnes seulement ?', 'seulement deux, partager, pour qui, en partie', 'Lors de la saisie, sous « Pour qui », choisis seulement ces personnes.', null),
('fr', 46, 'Caisse du ménage', 'Que signifie « équilibre » dans le bilan ?', 'équilibre, dette, dettes, solde, bilan', 'Cette personne verse le montant à l''autre pour que tout soit équilibré. Paye par TWINT ou virement, puis « Marquer comme fait ».', null),
('fr', 47, 'Caisse du ménage', 'L''app lit-elle le ticket automatiquement ?', 'scan, lire ticket, automatique, photo quittance', 'Oui, avec Haushalt Plus elle lit le montant, la date et le magasin. Tu peux tout corriger.', null),
('fr', 48, 'Caisse du ménage', 'Comment saisir des frais fixes comme le loyer ?', 'frais fixes, loyer, récurrent, serafe, électricité, assurance', 'Finances > Caisse > Frais fixes (Haushalt Plus). Ils sont saisis automatiquement chaque mois.', null),
('fr', 49, 'Travaux et épargne', 'Comment planifier un projet de travaux ?', 'travaux, rénovation, projet, construction, planificateur', 'Plus > Projets > Nouveau. Crée des étapes et des tâches, ajoute des plans, saisis budget et matériel. Tout le ménage voit l''avancement.', 'Projekte'),
('fr', 50, 'Travaux et épargne', 'Puis-je ajouter des plans ou des dessins ?', 'plan, dessin, croquis, pdf, photo, plan d''étage, mesures', 'Oui. Dans le projet > Plans : ajoute une photo ou un PDF et dessine notes, flèches et mesures. Ou dessine un croquis simple directement dans l''app.', null),
('fr', 51, 'Travaux et épargne', 'Comment garder le budget sous contrôle ?', 'budget, coûts, devis, facture', 'Dans le projet > Coûts : fixe le budget, saisis les coûts avec ticket. L''app montre ce qu''il reste.', null),
('fr', 52, 'Travaux et épargne', 'Comment créer un objectif d''épargne ?', 'objectif d''épargne, épargner, économiser vacances, objectif', 'Finances > Objectifs d''épargne > Nouveau. Fixe le montant et la date, saisis les versements.', 'Sparziele'),
('fr', 53, 'Notifications', 'Je ne reçois pas de rappels.', 'pas de notification, push, rappel n''arrive pas, message', 'Vérifie Plus > Réglages > Rappels et, dans les réglages du téléphone, si l''app peut envoyer des notifications.', null),
('fr', 54, 'Notifications', 'Je reçois trop de notifications.', 'trop, ça m''énerve, silencieux, désactiver, calme', 'Plus > Réglages > Rappels : change l''heure ou désactive certains types.', null),
('fr', 55, 'Notifications', 'Quand arrive le rappel quotidien ?', 'heure, matin, quand rappel', 'Par défaut à 7 h 30. À changer sous Plus > Réglages > Rappels.', null),
('fr', 56, 'Compte et ménage', 'J''ai oublié mon mot de passe.', 'mot de passe oublié, connexion impossible, se connecter', 'Sur la page de connexion, touche « Mot de passe oublié ». Tu reçois un lien par e-mail.', null),
('fr', 57, 'Compte et ménage', 'Comment changer mon nom ?', 'changer nom, nom affiché, profil', 'Plus > Membres > ton nom > Modifier.', null),
('fr', 58, 'Compte et ménage', 'Comment retirer quelqu''un du ménage ?', 'retirer, exclure, supprimer membre', 'En tant qu''admin : Plus > Membres > personne > Retirer.', null),
('fr', 59, 'Compte et ménage', 'Comment quitter le ménage ?', 'quitter, partir, séparation, déménager', 'Plus > Réglages > Quitter le ménage. Tes tâches ouvertes vont aux autres.', null),
('fr', 60, 'Compte et ménage', 'Comment supprimer mon compte ?', 'supprimer compte, effacer compte, supprimer données', 'Plus > Réglages > Supprimer le compte. Tes données sont effacées tout de suite.', null),
('fr', 61, 'Compte et ménage', 'Comment désactiver des domaines comme les travaux ?', 'modules, désactiver, pas besoin, fonctions', 'Plus > Réglages > Fonctions. Active ou désactive.', null),
('fr', 62, 'Compte et ménage', 'Comment changer la langue ?', 'langue, allemand, anglais, sprache, language', 'Plus > Réglages > Langue : Deutsch, Français, English.', null),
('fr', 63, 'Compte et ménage', 'Y a-t-il un mode sombre ?', 'sombre, dark mode, mode nuit, clair', 'Oui. Plus > Réglages > Design, ou le bouton soleil/lune.', null),
('fr', 64, 'Protection des données', 'Qui voit mes données ?', 'protection des données, privé, qui voit, sécurité', 'Seulement les membres de votre ménage. Tous les adultes voient la même chose, il n''y a pas de vue admin secrète.', null),
('fr', 65, 'Protection des données', 'Où sont stockées les données ?', 'serveur, suisse, lieu de stockage, où données', 'En Suisse (centre de données à Zurich). Pas de publicité, pas de vente de données.', null),
('fr', 66, 'Protection des données', 'Puis-je exporter mes données ?', 'export, télécharger, sauvegarde, csv, pdf', 'Plus > Réglages > Exporter les données (CSV ou PDF).', 'Export'),
('fr', 67, 'Protection des données', 'Ma banque est-elle connectée ?', 'banque, connecter compte, carte de crédit', 'Non. Vous saisissez les montants vous-mêmes. L''app n''a aucun accès à votre banque.', null),
('fr', 68, 'Problèmes', 'L''app est lente / ne charge pas.', 'lent, ne charge pas, bloqué, blanc, erreur', 'Vérifie ta connexion internet et redémarre l''app. Si ça ne suffit pas, écris #feedback avec une courte description.', null),
('fr', 69, 'Problèmes', 'Mon/ma partenaire ne voit pas mes changements.', 'sync, synchronisé, ne voit pas, pas à jour', 'Vous avez besoin d''internet tous les deux. Tire la liste vers le bas pour actualiser. Vérifiez que vous êtes dans le même ménage (Plus > Membres).', null),
('fr', 70, 'Problèmes', 'Un bouton est caché / je ne peux pas toucher quelque chose.', 'caché, chevauche, bouton ne marche pas, coupé', 'Écris #feedback avec l''appareil et l''écran, nous corrigerons vite. Une capture d''écran aide.', null),
('fr', 71, 'Problèmes', 'J''ai trouvé une erreur.', 'erreur, bug, cassé, ne fonctionne pas, problème', 'Merci ! Écris #feedback et décris brièvement ce qui s''est passé.', null),
('fr', 72, 'Feedback', 'Comment donner un feedback ?', 'feedback, suggestion, idée, souhait, critique, amélioration', 'Écris simplement #feedback suivi de ton message, p. ex. « #feedback J''aimerais un calendrier ». Il arrive directement à l''équipe.', null),
('fr', 73, 'Feedback', 'Puis-je demander une fonction ?', 'souhait, nouvelle fonction, manque, j''aimerais', 'Oui, avec plaisir : #feedback et ton souhait.', null),
('fr', 74, 'Feedback', 'Comment saisir la lessive, la cuisine, les poubelles, etc. comme tâche ?', 'lessive, laver, linge, cuisiner, cuisine, poubelles, déchets, nettoyer, aspirer, courses, voiture, pneus, jardin, gazon, bois', 'Bouton plus > Nouvelle tâche, tape le nom, choisis la personne et la fréquence. Ou onglet « Tâches » > « Depuis les modèles » et touche la tâche qui convient.', 'Vorlagen'),
('fr', 75, 'Feedback', 'Comment voir seulement mes tâches ?', 'seulement les miennes, mes tâches, moi, filtre', 'Sur le tableau de bord, touche « Moi » en haut. « Tous » montre tout le ménage.', null),
('en', 1, 'Getting started', 'How does the app work?', 'start, beginning, explanation, tutorial, help, how does it work', 'The dashboard shows what''s due today and this week. Create chores with the plus button, assign them to one or more people and set how often they come up. Done? Tap it, finished.', 'Tutorial starten'),
('en', 2, 'Getting started', 'Can I watch the tutorial again?', 'tutorial, intro, again, repeat, tour', 'Sure. Tap here and I''ll show you around the app in one minute.', 'Tutorial starten'),
('en', 3, 'Getting started', 'How do I invite my partner or family?', 'invite, invitation, partner, wife, husband, family, member, link, whatsapp, join', 'More > Members > Invite. Share the link by WhatsApp, SMS or email. Whoever opens it and signs in is in your household right away.', 'Einladen'),
('en', 4, 'Getting started', 'My partner opened the link but isn''t in the household.', 'link not working, invitation not working, join error, expired', 'The link is valid for 7 days. Create a new one under More > Members > Invite. Important: after opening the link, your partner has to sign in or register.', 'Einladen'),
('en', 5, 'Getting started', 'Does everyone need the app?', 'without app, no phone, partner doesn''t want, no account', 'No. You can add people without an account (e.g. kids) and assign chores to them. If someone downloads the app later, they take over their profile with the full history.', 'Person hinzufügen'),
('en', 6, 'Getting started', 'Can I use the app on several devices?', 'tablet, computer, second device, pc, web, browser', 'Yes. Sign in with the same email and everything syncs right away. In the browser you can also install the app on your home screen.', 'App installieren'),
('en', 7, 'Getting started', 'What does the app cost?', 'price, cost, free, subscription, pay', 'Chores, shopping, thanks and the household fund are free. "Haushalt Plus" (CHF 3.50 a month or CHF 29 a year per household) adds the renovation planner, savings goals, receipt scanning and fixed costs. The first 30 days are free.', 'Haushalt Plus'),
('en', 8, 'Creating and assigning chores', 'How do I create a new chore?', 'new, create, add, task, chore, plus', 'Tap the plus button at the bottom right. Enter a name, pick the person or people and how often, save. That''s all it takes.', 'Neues Ämtli'),
('en', 9, 'Creating and assigning chores', 'How do I assign a chore?', 'assign, responsible, who does, person', 'When creating or editing, tap one or more people under "Who?".', 'Neues Ämtli'),
('en', 10, 'Creating and assigning chores', 'Can two people share responsibility for a chore?', 'both, several, together, shared, everyone, two people', 'Yes. Just pick both (or everyone). The chore shows up for all of them; whoever does it gets the XP. If you did it together, tap "Done together" and everyone gets the full XP.', null),
('en', 11, 'Creating and assigning chores', 'Can I leave a chore unassigned?', 'nobody, later, open, unknown, not yet', 'Yes, leave "Who?" empty. It then shows up for everyone marked "open", and whoever has time takes it.', null),
('en', 12, 'Creating and assigning chores', 'How do I set how often a chore comes up?', 'regular, repeat, daily, weekly, monthly, yearly, interval, how often', 'When creating or editing, under "How often?": once, daily, weekly (with weekday), every 2 weeks, monthly, yearly or custom (e.g. every 10 days).', null),
('en', 13, 'Creating and assigning chores', 'Can a chore be on certain weekdays only?', 'weekday, monday, only on, specific day, weekend', 'Yes. Choose "Weekly" and tap the days, e.g. Monday and Thursday.', null),
('en', 14, 'Creating and assigning chores', 'How do I change a chore?', 'change, edit, rename, adjust', 'Tap the chore > Edit. You can change the name, people, frequency and effort.', null),
('en', 15, 'Creating and assigning chores', 'How do I delete a chore?', 'delete, remove, get rid of', 'In the list, swipe left > Delete, or tap the chore > Delete. For repeating chores choose "Just this time" or "Delete completely". You can undo it for 5 seconds.', null),
('en', 16, 'Creating and assigning chores', 'How do I delete several chores at once?', 'delete several, delete all, clean up, many', 'In "Chores", long-press one chore, tap the others, then "Delete".', null),
('en', 17, 'Creating and assigning chores', 'Are there ready-made templates?', 'templates, suggestions, ideas, list, examples, catalogue', 'Yes, over 190 everyday chores, from washing up to changing tyres. "Chores" tab > "From templates".', 'Vorlagen'),
('en', 18, 'Creating and assigning chores', 'What does effort (small, medium, large) mean?', 'effort, small, medium, large, points, difficulty', 'It says how much work a chore is: small under 10 minutes (10 XP), medium up to 45 minutes (20 XP), large longer (30 XP). So cleaning the bathroom counts more than emptying the dishwasher.', null),
('en', 19, 'Creating and assigning chores', 'I want to move a chore.', 'move, later, tomorrow, no time, postpone', 'Tap the chore > Edit > "Starting when?" and pick a new date. If it''s overdue, the chore also offers "Tomorrow" and "In a week".', null),
('en', 20, 'Creating and assigning chores', 'How do I hand over or swap a chore?', 'swap, hand over, take over, don''t feel like it, sick', 'Tap the chore > Edit > pick another person. Or talk it over briefly and let the other person take it.', null),
('en', 21, 'Creating and assigning chores', 'I''m on holiday / sick.', 'holiday, vacation, sick, away, gone, not there', 'More > Settings > Absence. While you''re away, your chores go to the others and don''t count against you.', 'Abwesenheit'),
('en', 22, 'Dashboard and ticking off', 'What do I see on the dashboard?', 'dashboard, home, overview, today, week', 'Your chores for today at the top, this week''s below. Overdue items are marked orange.', null),
('en', 23, 'Dashboard and ticking off', 'How do I tick off a chore?', 'tick, done, finished, completed, check', 'Tap the circle or swipe right. You can undo it for 5 seconds.', null),
('en', 24, 'Dashboard and ticking off', 'I ticked something off by mistake.', 'mistake, wrong tick, undo, back', 'Tap "Undo" right away. Later: More > Statistics > History > tap the entry > Undo.', null),
('en', 25, 'Dashboard and ticking off', 'I did something that isn''t on the list.', 'log done, unplanned, spontaneous, not planned, extra', 'Plus button > "Log as done". Two taps and it counts.', 'Erledigt eintragen'),
('en', 26, 'Dashboard and ticking off', 'Why is a chore orange/red?', 'orange, red, overdue, colour, warning', 'It''s overdue. Do it, move it or change how often it comes up.', null),
('en', 27, 'Dashboard and ticking off', 'Can I see the others'' chores too?', 'others, partner chores, see all, who does what', 'Yes. On the dashboard, tap "All" instead of "Me" at the top.', null),
('en', 28, 'Dashboard and ticking off', 'Can I do my partner''s chore?', 'for partner, instead of, took over, their chore', 'Yes, just tick it off. Whoever did it gets the XP.', null),
('en', 29, 'Thanks, XP, levels, stars', 'How do I say thanks?', 'thanks, thank you, praise, appreciation', 'Plus button > "Say thanks", pick the person and the thing, or tap the heart under More > Statistics > History. They get a message and XP.', 'Danke sagen'),
('en', 30, 'Thanks, XP, levels, stars', 'Why do I get XP for saying thanks?', 'xp thanks, reward thanks', 'Because noticing is work too. You get 5 XP, at most three times a day.', null),
('en', 31, 'Thanks, XP, levels, stars', 'Someone thanked me for something I didn''t do.', 'not me, wrong thanks, wasn''t me', 'Tap "That wasn''t me" in the message. The thanks is then taken back.', null),
('en', 32, 'Thanks, XP, levels, stars', 'What are XP and levels?', 'xp, level, points, level up, stage', 'For every chore you do you get XP (10, 20 or 30 depending on effort). With enough XP you go up a level. It''s your personal progress, not a leaderboard.', null),
('en', 33, 'Thanks, XP, levels, stars', 'How does my child get stars?', 'stars, child, kid reward, give star', 'The child ticks off their chore in kids mode, a parent confirms, and they get 1 to 3 stars. For something special you can give a star directly.', 'Kindermodus'),
('en', 34, 'Thanks, XP, levels, stars', 'How do I set up rewards for kids?', 'reward, prize, kid wish, trade in', 'More > Kids > Rewards. Decide what they get for how many stars, e.g. "Ice cream = 10 stars".', null),
('en', 35, 'Thanks, XP, levels, stars', 'What is kids mode?', 'kids mode, kids, children view, pictures', 'A simple view with pictures for kids, on your phone or a family tablet. The child doesn''t need an account.', 'Kindermodus'),
('en', 36, 'Fairness and statistics', 'Where can I see who does how much?', 'statistics, percent, who does how much, split, fair', 'More > Statistics. You see each person''s share in percent and the number of chores done.', 'Statistik'),
('en', 37, 'Fairness and statistics', 'Why not just count the number of chores?', 'number, counted, calculation, why percent', 'Because a large chore is more work than a small one. The percentages account for effort; the count is shown below.', null),
('en', 38, 'Fairness and statistics', 'One of us is home more. Can they take on more?', 'home more, part-time, unequal, share, 60 40', 'Yes. More > Statistics > Split, e.g. 60/40. The other person has to agree.', 'Aufteilung'),
('en', 39, 'Fairness and statistics', 'Does work on the renovation or the car count too?', 'renovation, car, garden, does it count, diy', 'Yes. Chores like checking tyre pressure count normally; work on building projects counts by the time logged.', null),
('en', 40, 'Shopping', 'How does the shopping list work?', 'shopping, shopping list, groceries, buy, list', '"Shopping" tab: type, Enter. Separate several items with commas. Everyone sees the list right away.', 'Einkauf'),
('en', 41, 'Shopping', 'How do I tick things off in the shop?', 'in the shop, bought, tick shopping', 'Tap it and it moves down. "Remove everything bought" tidies up.', null),
('en', 42, 'Shopping', 'Can I have several lists?', 'several lists, diy store, pharmacy, second list', 'Yes, with Haushalt Plus, e.g. for the DIY store or the pharmacy.', null),
('en', 43, 'Household fund', 'How does the household fund work?', 'fund, household fund, money, shared, finances, split', 'Everyone pays in monthly. You log expenses with amount and receipt. At the end of the month the balance shows who transfers how much to whom.', 'Haushaltskasse'),
('en', 44, 'Household fund', 'How do I log an expense?', 'expense, receipt, log amount, paid', 'Finances > Fund > Plus. Amount, who paid, for whom. Photo of the receipt optional.', null),
('en', 45, 'Household fund', 'How do I split an expense between just two people?', 'only two, split, for whom, partly', 'When logging, select only those people under "For whom".', null),
('en', 46, 'Household fund', 'What does "settles up" mean in the balance?', 'settle up, debt, debts, balance', 'That person transfers the amount to the other so everything is even. Pay by TWINT or bank transfer, then "Mark as done".', null),
('en', 47, 'Household fund', 'Does the app read receipts automatically?', 'scan, read receipt, automatic, receipt photo', 'Yes, with Haushalt Plus it reads the amount, date and shop. You can correct everything.', null),
('en', 48, 'Household fund', 'How do I set up fixed costs like rent?', 'fixed costs, rent, recurring, serafe, electricity, insurance', 'Finances > Fund > Fixed costs (Haushalt Plus). They''re logged automatically every month.', null),
('en', 49, 'Renovation and savings', 'How do I plan a building project?', 'building, renovation, project, planner', 'More > Projects > New. Add phases and tasks, upload plans, log budget and materials. Everyone in the household sees the progress.', 'Projekte'),
('en', 50, 'Renovation and savings', 'Can I upload plans or drawings?', 'plan, drawing, sketch, pdf, photo, floor plan, dimensions', 'Yes. In the project > Plans: upload a photo or PDF and draw notes, arrows and dimensions. Or draw a simple sketch right in the app.', null),
('en', 51, 'Renovation and savings', 'How do I keep the budget under control?', 'budget, costs, quote, invoice', 'In the project > Costs: set a budget, log costs with receipts. The app shows how much is left.', null),
('en', 52, 'Renovation and savings', 'How do I create a savings goal?', 'savings goal, save, holiday savings, goal', 'Finances > Savings goals > New. Set the amount and date, log deposits.', 'Sparziele'),
('en', 53, 'Notifications', 'I don''t get any reminders.', 'no notification, push, reminder not coming, message', 'Check More > Settings > Reminders and, in your phone settings, whether the app may send notifications.', null),
('en', 54, 'Notifications', 'I get too many notifications.', 'too many, annoying, mute, turn off, quiet', 'More > Settings > Reminders: change the time or turn off certain kinds.', null),
('en', 55, 'Notifications', 'When does the daily reminder come?', 'time, morning, when reminder', '7:30 am by default. Change it under More > Settings > Reminders.', null),
('en', 56, 'Account and household', 'I forgot my password.', 'forgot password, can''t log in, sign in', 'On the sign-in page tap "Forgot password". You''ll get a link by email.', null),
('en', 57, 'Account and household', 'How do I change my name?', 'change name, display name, profile', 'More > Members > your name > Edit.', null),
('en', 58, 'Account and household', 'How do I remove someone from the household?', 'remove, kick out, delete member', 'As admin: More > Members > person > Remove.', null),
('en', 59, 'Account and household', 'How do I leave the household?', 'leave, quit, separation, move out', 'More > Settings > Leave household. Your open chores go to the others.', null),
('en', 60, 'Account and household', 'How do I delete my account?', 'delete account, remove account, delete data', 'More > Settings > Delete account. Your data is deleted right away.', null),
('en', 61, 'Account and household', 'How do I turn off areas like the renovation planner?', 'modules, turn off, don''t need, features', 'More > Settings > Features. Turn them on or off.', null),
('en', 62, 'Account and household', 'How do I change the language?', 'language, german, french, sprache, langue', 'More > Settings > Language: Deutsch, Français, English.', null),
('en', 63, 'Account and household', 'Is there a dark mode?', 'dark, dark mode, night mode, light', 'Yes. More > Settings > Theme, or the sun/moon button.', null),
('en', 64, 'Privacy', 'Who sees my data?', 'privacy, private, who sees, secure', 'Only the members of your household. All adults see the same; there''s no secret admin view.', null),
('en', 65, 'Privacy', 'Where is the data stored?', 'server, switzerland, storage location, where data', 'In Switzerland (data centre in Zurich). No ads, no selling of data.', null),
('en', 66, 'Privacy', 'Can I export my data?', 'export, download, backup, csv, pdf', 'More > Settings > Export data (CSV or PDF).', 'Export'),
('en', 67, 'Privacy', 'Is my bank connected?', 'bank, connect account, credit card', 'No. You enter amounts yourselves. The app has no access to your bank.', null),
('en', 68, 'Problems', 'The app is slow / won''t load.', 'slow, won''t load, stuck, blank, error', 'Check your internet connection and restart the app. If that doesn''t help, write #feedback with a short description.', null),
('en', 69, 'Problems', 'My partner doesn''t see my changes.', 'sync, synced, doesn''t see, not updating', 'You both need internet. Pull the list down to refresh. Check that you''re in the same household (More > Members).', null),
('en', 70, 'Problems', 'A button is hidden / I can''t tap something.', 'hidden, overlapping, button not working, cut off', 'Please write #feedback with your device and screen and we''ll fix it quickly. A screenshot helps.', null),
('en', 71, 'Problems', 'I found a bug.', 'error, bug, broken, not working, problem', 'Thanks! Write #feedback and briefly describe what happened.', null),
('en', 72, 'Feedback', 'How do I give feedback?', 'feedback, suggestion, idea, wish, criticism, improvement', 'Just write #feedback followed by your message, e.g. "#feedback I''d like a calendar". It goes straight to the team.', null),
('en', 73, 'Feedback', 'Can I request a feature?', 'wish, new feature, missing, would like', 'Yes, gladly: #feedback and your wish.', null),
('en', 74, 'Feedback', 'How do I add laundry, cooking, bins etc. as a chore?', 'laundry, washing, clothes, cooking, cook, bins, rubbish, cleaning, vacuum, shopping, car, tyres, garden, lawn, wood', 'Plus button > New chore, type the name, pick the person and "How often?". Or "Chores" tab > "From templates" and tap the matching chore.', 'Vorlagen'),
('en', 75, 'Feedback', 'How do I see only my chores?', 'only mine, my chores, me, filter', 'On the dashboard, tap "Me" at the top. "All" shows the whole household.', null)
on conflict (lang, nr) do update set section = excluded.section, question = excluded.question, keywords = excluded.keywords,
  answer = excluded.answer, button = excluded.button;

