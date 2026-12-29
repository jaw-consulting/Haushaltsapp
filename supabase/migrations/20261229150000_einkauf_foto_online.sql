-- Einkaufsliste (spec 34, Jamals Wünsche 2026-12-29): Foto beim Produkt und Bereich «Online». Gratis, ohne Haushalt Plus.
-- Ergänzt nur, ändert nichts Bestehendes. Lässt sich mehrmals ausführen.
-- photo_path: Bild im privaten Bucket attachments unter <haushalt>/einkauf/, hier steht nur der Pfad.
alter table public.shopping_items
  add column if not exists photo_path text
    constraint shopping_photo_in_household check (char_length(photo_path) <= 200 and photo_path like household_id::text || '/einkauf/%'),
  add column if not exists online boolean not null default false,
  add column if not exists link text
    constraint shopping_link_web check (char_length(link) <= 1000 and link ~* '^https?://');

-- Zusätzliche Regel fürs Hochladen, die bestehende (attachments_write) bleibt unverändert
do $$ begin
  if to_regclass('storage.objects') is not null
    and not exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'attachments_write_einkauf') then
    execute $p$
      create policy attachments_write_einkauf on storage.objects for insert to authenticated
      with check (bucket_id = 'attachments'
        and (storage.foldername(name))[2] = 'einkauf'
        and public.is_member(((storage.foldername(name))[1])::uuid))
    $p$;
  end if;
end $$;
