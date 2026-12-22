-- Ämtli-Priorität (spec 24): 1 = wichtig, 2 = normal, 3 = kann warten.
-- Leer heisst: Die App schlägt die Priorität aus Kategorie und Häufigkeit vor. Darum bleiben bestehende Ämtli unberührt,
-- und ältere App-Versionen laufen weiter. Nur eine neue Spalte, es wird nichts gelöscht oder geändert.
alter table public.tasks
  add column if not exists priority smallint
  constraint tasks_priority_known check (priority between 1 and 3);
