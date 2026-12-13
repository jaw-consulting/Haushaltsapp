# Haushaltsapp

Projektmanagement für den Haushalt: Ämtli & Hauswirtschaft, Bau & Umbau, gemeinsame Sparziele.
Produktspezifikation und Aufträge werden vom CPO gepflegt; technische Entscheide stehen in `technik.md` im Projektordner.

## Aufbau

```
apps/mobile     Expo-App (iOS, Android, Web), Expo Router, TypeScript
supabase/       Migrationen (Postgres, RLS, RPC-Funktionen) und Datenbanktests
scripts/        Hilfsskripte (z. B. test-db.sh)
```

Backend: Supabase-Projekt «Haushaltsapp» (Region Zürich, eu-central-2).

## Entwickeln

```bash
cd apps/mobile
cp .env.example .env      # Supabase-URL und Publishable Key
npm install
npx expo start            # Expo Go / Simulator
```

Prüfungen:

```bash
npx eslint src && npx tsc --noEmit && npx vitest run     # App
PGHOST=… PGPORT=… PGUSER=… ./scripts/test-db.sh           # Datenbank (frisches Postgres 15+ genügt)
```

`test-db.sh` erstellt eine Testdatenbank, spielt einen kleinen Supabase-Ersatz (`supabase/tests/_supabase_stub.sql`),
alle Migrationen und danach die Tests ein. Ein Fehlschlag bricht mit `FEHLGESCHLAGEN: …` ab.

## Einmalige Einrichtung in Supabase

Anmeldung: E-Mail und Passwort (Auftrag 9), dazu Apple/Google. Die App zeigt Apple/Google nur, wenn der Anbieter in
Supabase eingeschaltet ist (liest `/auth/v1/settings`).

1. **Ohne eigenen SMTP:** Authentication → Sign In / Providers → Email → «Confirm email» aus. Sonst braucht jede
   Registrierung eine Mail, und der eingebaute Versand erreicht eingeladene Personen nicht.
2. **Rücksprung-Adressen:** Authentication → URL Configuration: Site URL = Web-Adresse,
   Redirect URLs: `https://haushaltsapp-jaw.netlify.app/**` und `haushaltsapp://**` (App).
3. **Apple/Google (optional):** Authentication → Sign In / Providers → Google bzw. Apple mit Client-ID/Secret aus
   Google Cloud bzw. Apple Developer. Callback-URL steht dort.
4. **E-Mail-Versand:** Der eingebaute Versand von Supabase schickt nur wenige Mails pro Stunde und nur an Mitglieder
   der Supabase-Organisation. Für echte Nutzer einen eigenen SMTP-Dienst eintragen (Authentication → SMTP).

## Datenmodell (Auftrag 1)

- `households`: Name, `enabled_modules` (`chores` immer, `renovation`, `savings`)
- `members`: Mitglied eines Haushalts; `user_id` leer = Person ohne Login (z. B. Kind); Rolle `admin` oder `member`
- `invitations`: Token für den Einladungslink (per Mail oder Teilen), Ablaufdatum, widerrufbar

Regeln, die die Datenbank durchsetzt: nur Mitglieder sehen ihren Haushalt; nur Admins laden ein, ändern Module und
verwalten Mitglieder; Ämtli ist nicht abwählbar; jeder Haushalt behält mindestens eine Admin-Person.
RPC-Funktionen: `create_household`, `create_invitation`, `get_invitation`, `accept_invitation`, `set_my_display_name`.

## Datenmodell (Auftrag 2: Ämtli)

- `tasks`: gemeinsame Basis für Ämtli (später auch Bau-Teilaufgaben). Zuweisung `person`, `rotate` (abwechselnd),
  `area` (Ressort) oder `open`; Wiederholung täglich/wöchentlich/monatlich alle N; `stand_in_for` bei Tausch oder Vertretung.
- `areas` (Ressorts), `completions` (Erledigt-Verlauf mit Punkten nach Aufwand), `thanks`, `comments`, `nudges`,
  `shopping_items`, `absences`, `profiles` (Erinnerungszeit), `push_tokens`.
- RPC: `complete_task`, `undo_completion`, `offer_swap`, `take_swap`, `set_absence`, `end_absence`, `nudge_task`,
  `weekly_review`, `balance_alert`.
- Punkte: klein 1, mittel 2, gross 3. Zielverhältnis über `members.share_weight` (Erwachsene 1, ohne Login 0).

## Push einrichten (einmalig)

Push-Mitteilungen laufen über Expo Push und die Edge Function `supabase/functions/notify`, die alle 15 Minuten
Morgen-Push (Zeit pro Person), einmalige Wiedererinnerung an Überfälliges, Anstupsen und den Wochenrückblick
(Sonntag 19:00) verschickt. Die Texte stehen in `messages.ts` und sind getestet.

1. Expo-Konto anlegen, in `apps/mobile` `npx eas init` ausführen (setzt `extra.eas.projectId` in app.json).
2. Edge Function `notify` deployen und das Secret `CRON_SECRET` (zufälliger langer Wert) setzen.
3. `supabase/setup/push_cron.sql` im SQL-Editor ausführen (vorher die zwei Vault-Werte eintragen).

## Datenmodell (Auftrag 3: Bau & Umbau)

- `projects` (Status Idee/geplant/in Arbeit/erledigt, Budget in CHF, Verantwortliche Person, Termin).
- Teilaufgaben sind `tasks` mit `module = 'renovation'` und `project_id`; sie erscheinen in «Heute», haben Verlauf und Kommentare.
- `expenses` (Offerte, Rechnung, Einkauf), `attachments` (privater Storage-Bucket `attachments`, Pfad `<haushalt>/<projekt>/<datei>`),
  `contacts` und `project_contacts` (Handwerker).
- RPC `project_summary`: Offerten, effektive Kosten, offene/erledigte Teilaufgaben, nächster Termin.

## Datenmodell (Auftrag 4: Sparziele)

- `savings_goals` (Zielbetrag, Zieldatum), `savings_deposits` (manuell, nur positive Beträge), `savings_milestones`
  (25/50/75/100 %, automatisch per Trigger, jede Stufe nur einmal; Push an alle über `notify`).
- RPC `savings_summary`: Stand, Fortschritt, nötiger Betrag pro Monat bis zum Zieldatum.
- Module sind pro Haushalt über `households.enabled_modules` geschaltet und in der Datenbank durchgesetzt
  (Bau- und Sparziel-Inhalte nur bei aktivem Modul). Das ist die Stelle für eine spätere Premium-Freischaltung.

## Sonderfälle (Auftrag 5)

- **Person ohne Login übernehmen (S1):** `create_member_invitation` erstellt eine persönliche Einladung, die genau einmal gilt. Beim Annehmen wird die bestehende Person mit dem Konto verknüpft, der Verlauf bleibt.
- **Austritt (S2):** nur über `leave_household(haushalt, neue_admin)`. Feste Ämtli, Ressorts und Projekte gehen an eine Admin-Person, Rotationen laufen weiter. Verlauf bleibt als «Ehemaliges Mitglied». Direktes `delete` auf `members` dürfen nur Admins für andere.
- **Haushalt löschen:** nur über `delete_household(haushalt, name)` (Name muss stimmen), die App fragt zusätzlich nach.
- **Gleichzeitig abgehakt (S5):** die App ruft `complete_task_once(task, gesehene_faelligkeit)`; die zweite Person bekommt «Schon erledigt von …».
- **Kurz offline (S6):** Abhaken ohne Verbindung landet in einer Warteschlange auf dem Gerät (max. 48 Stunden) und wird nachgeschickt.
- **Konto löschen (S9):** Edge Function `delete-account` (mit JWT-Prüfung) entfernt Belege von Haushalten, die mit dem Konto verschwinden, ruft `prepare_account_deletion()` und löscht danach den Login.

```bash
supabase functions deploy delete-account
```

## Datenschutz (Auftrag 6)

- **Standort (D1):** Supabase-Projekt in Zürich (eu-central-2). Edge Functions laufen ebenfalls bei Supabase.
- **Datensparsam (D2):** gespeichert werden nur E-Mail (in Supabase Auth) und Anzeigename. Kein Tracking durch Dritte, keine Werbe-SDKs.
- **Gleiche Sicht (D3):** RLS gibt allen Mitgliedern eines Haushalts dieselben Zeilen frei, Admins haben nur zusätzliche Schreibrechte.
- **Belege (D5):** privater Storage-Bucket `attachments`, Zugriff nur für Mitglieder (Pfad beginnt mit der Haushalts-ID); Supabase verschlüsselt gespeicherte Daten (AES-256) und überträgt nur über TLS.
- **Export (D7):** Bildschirm «Daten exportieren»: PDF-Bericht und CSV pro Bereich (Semikolon, UTF-8 mit BOM, Daten als TT.MM.JJJJ).
- **Löschen (D7):** Konto löschen in der App (siehe Sonderfälle). **Backups:** Aufbewahrung im Supabase-Plan höchstens 30 Tage wählen (Pro: 7 Tage). Eigene Datenbank-Dumps nicht länger als 30 Tage behalten.
- **Statistik (D8):** `profiles.analytics_consent` (null = noch nicht gefragt, Zeitpunkt in `analytics_consent_at`). Die App fragt einmal nach dem Einrichten, Standard ist «nein», abschaltbar unter Einstellungen.

## Haushalt Plus (Auftrag 7)

- `households.plus_until` (+ `plus_source` trial|store|gift): beim Erstellen automatisch 30 Tage Testphase. Die App kann das Feld nicht ändern.
- `has_plus(haushalt)`: Plus aktiv. Trigger `plus_required` verhindert **neue** Einträge in Plus-Bereichen ohne Plus: Projekte, Bau-Teilaufgaben, Kosten, Handwerker, Belege (auch Upload in den Speicher), Sparziele, Einzahlungen, weitere Einkaufslisten und deren Einträge. Lesen, Bearbeiten, Abhaken und Löschen bleiben möglich.
- Mehrere Einkaufslisten: `shopping_lists`, `shopping_items.list_id` (null = Hauptliste, immer gratis).
- **Noch offen:** Kauf als In-App-Abo (App Store / Google Play). Braucht die Store-Konten; danach setzt ein Server-Webhook `plus_until` und `plus_source = 'store'`.

## Erfolgsmessung, Feedback, Sprache (Auftrag 8)

- **Statistik:** Schema `analytics` (für die App gesperrt). Ereignisse `household_created`, `member_joined`, `first_task` (mit Minuten seit Erstellung), `plus_trial_started`, `plus_converted` und Abhak-Zähler pro Person und Woche. Nur wenn die handelnde Person eingewilligt hat. Keine Titel, Namen, Beträge oder App-IDs; Haushalte/Personen nur als zufällige Kennung, die beim Löschen wegfällt.
- **Nordstern:** `select * from analytics.north_star;` (Haushalte pro Woche mit mindestens zwei Erwachsenen, die abhaken).
- **Frage nach 4 Wochen:** `survey_due()` / `answer_survey(1..5 oder null)`, Antworten in `analytics.survey_answers` ohne Personenbezug.
- **Feedback:** Tabelle `public.feedback` (nur Einfügen für die App), Screenshots im privaten Bucket `feedback`. Lesen im Supabase-Dashboard.
- **Sprache und Formate:** `src/i18n` (de-CH, Rückfall auf Deutsch), `src/lib/format.ts` (TT.MM.JJJJ, 24 h, Zürcher Zeit), Beträge in CHF, Wochenstart Montag.
