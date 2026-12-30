-- Einkaufsliste (offene-punkte W1, Nutzertest R16): Bei Online-Einkäufen den erwarteten Liefertag eintragen,
-- er erscheint dann in «Woche». Gratis, ohne Haushalt Plus. Ergänzt nur, ändert nichts Bestehendes.
-- Lässt sich mehrmals ausführen. Rechte und RLS gelten wie für die übrigen Spalten von shopping_items.
alter table public.shopping_items
  add column if not exists delivery_on date;
