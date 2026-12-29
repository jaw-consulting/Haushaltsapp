-- Motivierende Erinnerungen am Morgen, Mittag und Abend (spec 36, Jamals Wunsch 2026-12-29).
-- Ergänzt nur, ändert nichts Bestehendes. Lässt sich mehrmals ausführen.
-- reminder_time/daily_push/last_daily_on (Morgen) gibt es schon.
alter table public.profiles
  add column if not exists lang text not null default 'de'
    constraint profiles_lang check (lang in ('de', 'fr', 'en')),
  add column if not exists reminder_tone text not null default 'cheeky'
    constraint profiles_reminder_tone check (reminder_tone in ('kind', 'cheeky', 'straight')),
  add column if not exists midday_push boolean not null default true,
  add column if not exists midday_time time not null default '12:15'
    constraint profiles_midday_time check (midday_time between '06:00' and '21:00'),
  add column if not exists evening_push boolean not null default true,
  add column if not exists evening_time time not null default '17:30'
    constraint profiles_evening_time check (evening_time between '06:00' and '21:00'),
  add column if not exists shopping_push boolean not null default true,
  -- vom Versand gesetzt, damit pro Tag und Abschnitt nur eine Mitteilung kommt
  add column if not exists last_midday_on date,
  add column if not exists last_evening_on date;
