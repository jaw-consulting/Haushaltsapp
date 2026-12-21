-- Bauplaner mit Kategorien (spec 22): jedes Projekt gehört zu Haus, Garten oder Auto.
-- Nur eine neue Spalte mit Standardwert; bestehende Projekte werden «Haus», ältere App-Versionen laufen weiter.
alter table public.projects
  add column if not exists category text not null default 'house'
  constraint projects_category_known check (category in ('house', 'garden', 'car'));
