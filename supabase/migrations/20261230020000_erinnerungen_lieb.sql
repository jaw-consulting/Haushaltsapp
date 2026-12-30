-- Nutzertest Runde 23 E69 (spec 36): Testkunden wollen «Lieb» als Standard und höchstens zwei Erinnerungen am Tag.
-- Neue Konten starten darum mit Ton «Lieb» und ohne Mittag (Morgen und Abend bleiben). Wer schon etwas eingestellt
-- hat, behält es. Lässt sich mehrmals ausführen.
alter table public.profiles
  alter column reminder_tone set default 'kind',
  alter column midday_push set default false;
