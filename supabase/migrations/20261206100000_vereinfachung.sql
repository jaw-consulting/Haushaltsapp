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

-- Erzeugt aus claude/support/faq.md mit scripts/faq-to-sql.js
insert into public.support_faq (nr, section, question, keywords, answer, button) values
(1, 'Erste Schritte', 'Wie funktioniert die App?', 'start, anfang, erklärung, tutorial, hilfe, wie geht', 'Auf dem Dashboard siehst du, was heute und diese Woche ansteht. Ämtli erstellst du mit dem Plus-Knopf, teilst sie einer oder mehreren Personen zu und stellst ein, wie oft sie anfallen. Erledigt? Antippen, fertig.', 'Tutorial starten'),
(2, 'Erste Schritte', 'Kann ich das Tutorial nochmals ansehen?', 'tutorial, einführung, nochmals, wiederholen, rundgang', 'Klar. Tippe hier, und ich führe dich in einer Minute durch die App.', 'Tutorial starten'),
(3, 'Erste Schritte', 'Wie lade ich meinen Partner / meine Familie ein?', 'einladen, partner, frau, mann, familie, mitglied, link, whatsapp, beitreten', 'Mehr > Mitglieder > Einladen. Teile den Link per WhatsApp, SMS oder E-Mail. Wer ihn öffnet und sich anmeldet, ist sofort in eurem Haushalt.', 'Einladen'),
(4, 'Erste Schritte', 'Mein Partner hat den Link geöffnet, ist aber nicht im Haushalt.', 'link geht nicht, einladung funktioniert nicht, beitreten fehler, abgelaufen', 'Der Link gilt 7 Tage. Erstelle unter Mehr > Mitglieder > Einladen einen neuen Link. Wichtig: Dein Partner muss sich nach dem Öffnen des Links anmelden oder registrieren.', 'Einladen'),
(5, 'Erste Schritte', 'Muss jeder die App haben?', 'ohne app, kein handy, partner will nicht, ohne konto', 'Nein. Du kannst Personen ohne Konto hinzufügen (z. B. Kinder) und ihnen Ämtli zuteilen. Lädt jemand die App später herunter, übernimmt er sein Profil mit allem Verlauf.', 'Person hinzufügen'),
(6, 'Erste Schritte', 'Kann ich die App auf mehreren Geräten nutzen?', 'tablet, computer, zweites gerät, pc, web, browser', 'Ja. Melde dich mit derselben E-Mail an, alles ist sofort synchron. Im Browser kannst du die App auch auf dem Startbildschirm installieren.', 'App installieren'),
(7, 'Erste Schritte', 'Was kostet die App?', 'preis, kosten, gratis, kostenlos, abo, bezahlen', 'Ämtli, Einkauf, Danke und die Haushaltskasse sind gratis. "Haushalt Plus" (CHF 3.50/Monat oder CHF 29/Jahr pro Haushalt) bringt Bauplaner, Sparziele, Belegscan und Fixkosten. Die ersten 30 Tage sind gratis.', 'Haushalt Plus'),
(8, 'Ämtli erstellen und zuteilen', 'Wie erstelle ich ein neues Ämtli?', 'neu, erstellen, hinzufügen, aufgabe anlegen, plus', 'Tippe auf den Plus-Knopf unten rechts. Name eingeben, Person(en) wählen, Regelmässigkeit wählen, speichern. Mehr braucht es nicht.', 'Neues Ämtli'),
(9, 'Ämtli erstellen und zuteilen', 'Wie teile ich ein Ämtli zu?', 'zuteilen, zuweisen, verantwortlich, wer macht, person', 'Beim Erstellen oder Bearbeiten unter "Wer?" eine oder mehrere Personen antippen.', 'Neues Ämtli'),
(10, 'Ämtli erstellen und zuteilen', 'Können zwei Personen für dasselbe Ämtli verantwortlich sein?', 'beide, mehrere, zusammen, gemeinsam, alle, zwei personen', 'Ja. Wähle einfach beide (oder alle) Personen aus. Das Ämtli erscheint bei allen; wer es erledigt, bekommt die XP. Habt ihr es zusammen gemacht, tippe "Zusammen gemacht", dann bekommen alle die vollen XP.', null),
(11, 'Ämtli erstellen und zuteilen', 'Kann ich ein Ämtli niemandem zuteilen?', 'niemand, später, offen, unbekannt, noch nicht', 'Ja, lass "Wer?" leer. Es erscheint dann bei allen mit dem Vermerk "offen", und wer Zeit hat, übernimmt es.', null),
(12, 'Ämtli erstellen und zuteilen', 'Wie stelle ich ein, wie oft ein Ämtli anfällt?', 'regelmässig, wiederholen, täglich, wöchentlich, monatlich, jährlich, intervall, wie oft', 'Beim Erstellen oder Bearbeiten unter "Wie oft?": einmalig, täglich, wöchentlich (mit Wochentag), alle 2 Wochen, monatlich, jährlich oder eigene Angabe (z. B. alle 10 Tage).', null),
(13, 'Ämtli erstellen und zuteilen', 'Kann ich ein Ämtli nur an bestimmten Wochentagen machen?', 'wochentag, montag, nur am, bestimmter tag, wochenende', 'Ja. Wähle "Wöchentlich" und tippe die Tage an, z. B. Montag und Donnerstag.', null),
(14, 'Ämtli erstellen und zuteilen', 'Wie ändere ich ein Ämtli?', 'ändern, bearbeiten, umbenennen, editieren, anpassen', 'Ämtli antippen > Bearbeiten. Du kannst Name, Personen, Regelmässigkeit und Aufwand ändern.', null),
(15, 'Ämtli erstellen und zuteilen', 'Wie lösche ich ein Ämtli?', 'löschen, entfernen, weg, wegmachen, delete', 'In der Liste nach links wischen > Löschen, oder Ämtli antippen > Löschen. Bei wiederkehrenden Ämtli wählst du "Nur dieses Mal" oder "Ganz löschen". 5 Sekunden lang kannst du es rückgängig machen.', null),
(16, 'Ämtli erstellen und zuteilen', 'Wie lösche ich mehrere Ämtli auf einmal?', 'mehrere löschen, alle löschen, aufräumen, viele', 'In "Ämtli" ein Ämtli lange drücken, weitere antippen, dann "Löschen".', null),
(17, 'Ämtli erstellen und zuteilen', 'Gibt es fertige Vorlagen?', 'vorlagen, vorschläge, ideen, liste, beispiele, katalog', 'Ja, über 190 Ämtli aus dem echten Alltag, von Abwaschen bis Reifenwechsel. Plus-Knopf > "Aus Vorlagen".', 'Vorlagen'),
(18, 'Ämtli erstellen und zuteilen', 'Was bedeutet der Aufwand (klein, mittel, gross)?', 'aufwand, klein, mittel, gross, punkte, schwierigkeit', 'Er sagt, wie viel Arbeit ein Ämtli ist: klein unter 10 Minuten (10 XP), mittel bis 45 Minuten (20 XP), gross länger (30 XP). So zählt Bad putzen mehr als Geschirrspüler ausräumen.', null),
(19, 'Ämtli erstellen und zuteilen', 'Ich will ein Ämtli verschieben.', 'verschieben, später, morgen, keine zeit, aufschieben', 'Ämtli antippen > "Verschieben" und neues Datum wählen.', null),
(20, 'Ämtli erstellen und zuteilen', 'Wie gebe ich ein Ämtli ab oder tausche es?', 'tauschen, abgeben, übernehmen, keine lust, krank', 'Ämtli antippen > Bearbeiten > andere Person wählen. Oder sprich es kurz ab und lass die andere Person es übernehmen.', null),
(21, 'Ämtli erstellen und zuteilen', 'Ich bin in den Ferien / krank.', 'ferien, urlaub, krank, abwesend, weg, nicht da', 'Mehr > Abwesenheit. Solange du weg bist, gehen deine Ämtli an die anderen und zählen nicht gegen dich.', 'Abwesenheit'),
(22, 'Dashboard und Erledigen', 'Was sehe ich auf dem Dashboard?', 'dashboard, startseite, übersicht, heute, woche', 'Oben deine Ämtli für heute, darunter die für diese Woche. Überfälliges ist orange markiert.', null),
(23, 'Dashboard und Erledigen', 'Wie hake ich ein Ämtli ab?', 'abhaken, erledigt, fertig, gemacht, check', 'Auf den Kreis tippen oder nach rechts wischen. 5 Sekunden lang kannst du es rückgängig machen.', null),
(24, 'Dashboard und Erledigen', 'Ich habe aus Versehen abgehakt.', 'versehen, falsch abgehakt, rückgängig, zurück, undo', 'Tippe sofort auf "Rückgängig". Später: Mehr > Verlauf > Eintrag antippen > Rückgängig.', null),
(25, 'Dashboard und Erledigen', 'Ich habe etwas erledigt, das nicht in der Liste steht.', 'erledigt eintragen, ungeplant, spontan, nicht geplant, zusätzlich', 'Plus-Knopf > "Erledigt eintragen". Zwei Tipps, und es zählt mit.', 'Erledigt eintragen'),
(26, 'Dashboard und Erledigen', 'Warum ist ein Ämtli orange/rot?', 'orange, rot, überfällig, farbe, warnung', 'Es ist überfällig. Erledige es, verschiebe es oder passe an, wie oft es anfällt.', null),
(27, 'Dashboard und Erledigen', 'Kann ich auch die Ämtli der anderen sehen?', 'andere, partner ämtli, alle sehen, wer macht was', 'Ja. Auf dem Dashboard oben "Alle" statt "Ich" antippen.', null),
(28, 'Dashboard und Erledigen', 'Kann ich ein Ämtli meines Partners erledigen?', 'für partner, statt ihm, übernommen, ihr ämtli', 'Ja, einfach abhaken. Die Punkte bekommt, wer es gemacht hat.', null),
(29, 'Danke, XP, Levels, Sterne', 'Wie sage ich Danke?', 'danke, merci, dankeschön, loben, wertschätzung', 'Bei "Zuletzt erledigt" aufs Herz tippen, oder Plus-Knopf > "Danke sagen", Person und Sache wählen. Sie bekommt eine Nachricht und XP.', 'Danke sagen'),
(30, 'Danke, XP, Levels, Sterne', 'Warum bekomme ich XP fürs Danke sagen?', 'xp danke, belohnung danke', 'Weil Hinschauen auch Arbeit ist. Du bekommst 5 XP, höchstens dreimal pro Tag.', null),
(31, 'Danke, XP, Levels, Sterne', 'Jemand hat mir für etwas gedankt, das ich nicht gemacht habe.', 'nicht ich, falsch gedankt, war nicht ich', 'Tippe in der Nachricht auf "Das war nicht ich". Dann wird es zurückgenommen.', null),
(32, 'Danke, XP, Levels, Sterne', 'Was sind XP und Levels?', 'xp, level, punkte, aufsteigen, stufe', 'Für jedes erledigte Ämtli bekommst du XP (10, 20 oder 30 je nach Aufwand). Mit genug XP steigst du ein Level auf. Das ist dein persönlicher Fortschritt, keine Rangliste.', null),
(33, 'Danke, XP, Levels, Sterne', 'Wie bekommt mein Kind Sterne?', 'sterne, kind, belohnung kind, stern schenken', 'Das Kind hakt sein Ämtli im Kindermodus ab, ein Elternteil bestätigt, und es bekommt 1 bis 3 Sterne. Für besondere Leistungen könnt ihr direkt einen Stern schenken.', 'Kindermodus'),
(34, 'Danke, XP, Levels, Sterne', 'Wie stelle ich Belohnungen für Kinder ein?', 'belohnung, preis, wunsch kind, eintauschen', 'Mehr > Kinder > Belohnungen. Lege fest, was es für wie viele Sterne gibt, z. B. "Glace = 10 Sterne".', null),
(35, 'Danke, XP, Levels, Sterne', 'Was ist der Kindermodus?', 'kindermodus, kinder, kinderansicht, bilder', 'Eine einfache Ansicht mit Bildern für Kinder, auf deinem Handy oder einem Familien-Tablet. Das Kind braucht kein eigenes Konto.', 'Kindermodus'),
(36, 'Fairness und Statistik', 'Wo sehe ich, wer wie viel macht?', 'statistik, prozent, wer macht wie viel, verteilung, fair', 'Mehr > Wochenbilanz. Du siehst den Anteil jeder Person in Prozent und die Anzahl erledigter Ämtli.', 'Wochenbilanz'),
(37, 'Fairness und Statistik', 'Warum zählt nicht einfach die Anzahl Ämtli?', 'anzahl, gezählt, berechnung, warum prozent', 'Weil ein grosses Ämtli mehr Arbeit ist als ein kleines. Die Prozent rechnen mit dem Aufwand, die Anzahl steht darunter.', null),
(38, 'Fairness und Statistik', 'Einer von uns ist mehr zu Hause. Kann der mehr übernehmen?', 'mehr zuhause, teilzeit, ungleich, anteil, 60 40', 'Ja. Mehr > Wochenbilanz > "Ziel anpassen", z. B. 60/40. Die andere Person muss zustimmen.', null),
(39, 'Fairness und Statistik', 'Zählt Arbeit am Umbau oder am Auto auch?', 'umbau, auto, garten, zählt das, handwerk', 'Ja. Ämtli wie Reifendruck prüfen zählen normal, Arbeit an Bauprojekten über die erfasste Zeit.', null),
(40, 'Einkauf', 'Wie funktioniert die Einkaufsliste?', 'einkauf, einkaufsliste, posten, kaufen, liste', 'Tab "Einkauf": eintippen, Enter. Mehrere Dinge mit Komma trennen. Alle sehen die Liste sofort.', 'Einkauf'),
(41, 'Einkauf', 'Wie hake ich im Laden ab?', 'im laden, gekauft, abhaken einkauf', 'Antippen, und es rutscht nach unten. "Alles Gekaufte entfernen" räumt auf.', null),
(42, 'Einkauf', 'Kann ich mehrere Listen haben?', 'mehrere listen, baumarkt, apotheke, zweite liste', 'Ja, mit Haushalt Plus, z. B. für Baumarkt oder Apotheke.', null),
(43, 'Haushaltskasse', 'Wie funktioniert die Haushaltskasse?', 'kasse, haushaltskasse, geld, gemeinsam, finanzen, splitt', 'Jede Person zahlt monatlich ein. Ausgaben erfasst ihr mit Betrag und Beleg. Ende Monat zeigt die Bilanz, wer wem wie viel überweist.', 'Haushaltskasse'),
(44, 'Haushaltskasse', 'Wie erfasse ich eine Ausgabe?', 'ausgabe, beleg, quittung, betrag erfassen, bezahlt', 'Finanzen > Kasse > Plus. Betrag, wer bezahlt hat, für wen. Beleg fotografieren optional.', null),
(45, 'Haushaltskasse', 'Wie teile ich eine Ausgabe nur zwischen zwei Personen?', 'nur zwei, aufteilen, für wen, teilweise', 'Beim Erfassen unter "Für wen" nur diese Personen auswählen.', null),
(46, 'Haushaltskasse', 'Was heisst "gleicht aus" in der Bilanz?', 'gleicht aus, schuld, schulden, saldo, bilanz', 'Diese Person überweist den Betrag an die andere, damit alles ausgeglichen ist. Bezahlen per TWINT oder Überweisung, dann "Als erledigt markieren".', null),
(47, 'Haushaltskasse', 'Liest die App den Beleg automatisch?', 'scan, beleg lesen, automatisch, foto quittung', 'Ja, mit Haushalt Plus liest sie Betrag, Datum und Geschäft. Du kannst alles korrigieren.', null),
(48, 'Haushaltskasse', 'Wie richte ich Fixkosten wie Miete ein?', 'fixkosten, miete, wiederkehrend, serafe, strom, versicherung', 'Finanzen > Kasse > Fixkosten (Haushalt Plus). Sie werden jeden Monat automatisch erfasst.', null),
(49, 'Bauplaner und Sparziele', 'Wie plane ich ein Bauprojekt?', 'bau, umbau, projekt, renovation, bauplaner', 'Mehr > Projekte > Neu. Phasen und Aufgaben anlegen, Pläne hochladen, Budget und Material erfassen. Alle im Haushalt sehen den Fortschritt.', 'Projekte'),
(50, 'Bauplaner und Sparziele', 'Kann ich Pläne oder Zeichnungen hochladen?', 'plan, zeichnung, skizze, pdf, foto, grundriss, masse', 'Ja. Im Projekt > Pläne: Foto oder PDF hochladen und Notizen, Pfeile und Masse einzeichnen. Oder eine einfache Skizze direkt in der App zeichnen.', null),
(51, 'Bauplaner und Sparziele', 'Wie behalte ich das Budget im Griff?', 'budget, kosten, offerte, rechnung', 'Im Projekt > Kosten: Budget festlegen, Kosten mit Beleg erfassen. Die App zeigt, wie viel noch übrig ist.', null),
(52, 'Bauplaner und Sparziele', 'Wie erstelle ich ein Sparziel?', 'sparziel, sparen, ferien sparen, ziel', 'Finanzen > Sparziele > Neu. Betrag und Datum festlegen, Einzahlungen erfassen.', 'Sparziele'),
(53, 'Benachrichtigungen', 'Ich bekomme keine Erinnerungen.', 'keine benachrichtigung, push, erinnerung kommt nicht, mitteilung', 'Prüfe Mehr > Einstellungen > Erinnerungen und in den Handy-Einstellungen, ob die App Mitteilungen senden darf.', null),
(54, 'Benachrichtigungen', 'Ich bekomme zu viele Benachrichtigungen.', 'zu viele, nervt, stumm, ausschalten, ruhe', 'Mehr > Einstellungen > Erinnerungen: Zeit ändern oder einzelne Arten ausschalten.', null),
(55, 'Benachrichtigungen', 'Wann kommt die tägliche Erinnerung?', 'uhrzeit, morgen, wann erinnerung', 'Standard 7:30 Uhr. Ändern unter Mehr > Einstellungen > Erinnerungen.', null),
(56, 'Konto und Haushalt', 'Ich habe mein Passwort vergessen.', 'passwort vergessen, login geht nicht, anmelden, kennwort', 'Auf der Anmeldeseite "Passwort vergessen" antippen. Du bekommst einen Link per E-Mail.', null),
(57, 'Konto und Haushalt', 'Wie ändere ich meinen Namen?', 'name ändern, anzeigename, profil', 'Mehr > Mitglieder > dein Name > Bearbeiten.', null),
(58, 'Konto und Haushalt', 'Wie entferne ich jemanden aus dem Haushalt?', 'entfernen, rauswerfen, mitglied löschen', 'Als Admin: Mehr > Mitglieder > Person > Entfernen.', null),
(59, 'Konto und Haushalt', 'Wie verlasse ich den Haushalt?', 'verlassen, austreten, trennung, ausziehen', 'Mehr > Einstellungen > Haushalt verlassen. Deine offenen Ämtli gehen an die anderen.', null),
(60, 'Konto und Haushalt', 'Wie lösche ich mein Konto?', 'konto löschen, account löschen, daten löschen', 'Mehr > Einstellungen > Konto löschen. Deine Daten werden sofort gelöscht.', null),
(61, 'Konto und Haushalt', 'Wie wähle ich Bereiche wie Bauplaner ab?', 'module, ausschalten, brauche ich nicht, bereiche', 'Mehr > Einstellungen > Funktionen. Ein- oder ausschalten.', null),
(62, 'Konto und Haushalt', 'Wie ändere ich die Sprache?', 'sprache, französisch, englisch, langue, language', 'Mehr > Einstellungen > Sprache: Deutsch, Français, English.', null),
(63, 'Konto und Haushalt', 'Gibt es einen Dunkelmodus?', 'dunkel, dark mode, nachtmodus, hell', 'Ja. Mehr > Einstellungen > Design, oder Sonne/Mond-Knopf.', null),
(64, 'Datenschutz', 'Wer sieht meine Daten?', 'datenschutz, privat, wer sieht, sicher', 'Nur die Mitglieder eures Haushalts. Alle Erwachsenen sehen dasselbe, es gibt keine geheime Admin-Ansicht.', null),
(65, 'Datenschutz', 'Wo werden die Daten gespeichert?', 'server, schweiz, speicherort, daten wo', 'In der Schweiz (Rechenzentrum Zürich). Keine Werbung, kein Verkauf von Daten.', null),
(66, 'Datenschutz', 'Kann ich meine Daten exportieren?', 'export, herunterladen, backup, csv, pdf', 'Mehr > Einstellungen > Daten exportieren (CSV oder PDF).', 'Export'),
(67, 'Datenschutz', 'Ist meine Bank verbunden?', 'bank, konto verbinden, kreditkarte', 'Nein. Beträge erfasst ihr selbst. Die App hat keinen Zugriff auf eure Bank.', null),
(68, 'Probleme', 'Die App ist langsam / lädt nicht.', 'langsam, lädt nicht, hängt, weiss, fehler', 'Prüfe deine Internetverbindung und starte die App neu. Hilft das nicht, schreib #feedback mit kurzer Beschreibung.', null),
(69, 'Probleme', 'Mein Partner sieht meine Änderungen nicht.', 'sync, synchron, sieht nicht, aktualisiert nicht', 'Beide brauchen Internet. Zieh die Liste nach unten, um zu aktualisieren. Prüft, ob ihr im selben Haushalt seid (Mehr > Mitglieder).', null),
(70, 'Probleme', 'Ein Knopf ist verdeckt / ich kann etwas nicht antippen.', 'verdeckt, überlappt, knopf geht nicht, abgeschnitten', 'Bitte schreib #feedback mit Gerät und Bildschirm, wir beheben das schnell. Ein Screenshot hilft.', null),
(71, 'Probleme', 'Ich habe einen Fehler gefunden.', 'fehler, bug, kaputt, funktioniert nicht, problem', 'Danke! Schreib #feedback und beschreibe kurz, was passiert ist.', null),
(72, 'Feedback', 'Wie gebe ich Feedback?', 'feedback, vorschlag, idee, wunsch, kritik, verbesserung', 'Schreib einfach #feedback und gleich danach deine Nachricht, z. B. "#feedback Ich hätte gern einen Kalender". Es geht direkt ans Team.', null),
(73, 'Feedback', 'Kann ich mir eine Funktion wünschen?', 'wunsch, neue funktion, fehlt, hätte gern', 'Ja, sehr gerne: #feedback und dein Wunsch.', null)
on conflict (lang, nr) do update set section = excluded.section, question = excluded.question, keywords = excluded.keywords,
  answer = excluded.answer, button = excluded.button;

