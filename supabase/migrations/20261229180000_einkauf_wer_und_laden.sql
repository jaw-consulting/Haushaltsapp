-- Einkaufsliste (spec 34, Wünsche der Testkunden R16 W2/W3): «Ich hole es» und Laden. Gratis, ohne Haushalt Plus.
-- Ergänzt nur, ändert nichts Bestehendes. Lässt sich mehrmals ausführen.
alter table public.shopping_items
  add column if not exists claimed_by uuid references public.members (id) on delete set null,
  add column if not exists store text
    constraint shopping_store_length check (char_length(btrim(store)) between 1 and 40);
