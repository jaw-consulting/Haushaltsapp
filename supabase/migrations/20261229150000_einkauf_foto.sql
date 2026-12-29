-- Foto beim Eintrag der Einkaufsliste (spec 34, Jamals Wunsch 2026-12-29). Gratis, ohne Haushalt Plus.
-- Das Bild liegt im privaten Bucket attachments unter <haushalt>/einkauf/, hier steht nur der Pfad.
alter table public.shopping_items
  add column if not exists photo_path text
  constraint shopping_photo_in_household check (char_length(photo_path) <= 200 and photo_path like household_id::text || '/einkauf/%');

-- Zusätzliche Regel, die bestehende (attachments_write) bleibt unverändert
do $$ begin
  if to_regclass('storage.objects') is not null then
    execute $p$
      create policy attachments_write_einkauf on storage.objects for insert to authenticated
      with check (bucket_id = 'attachments'
        and (storage.foldername(name))[2] = 'einkauf'
        and public.is_member(((storage.foldername(name))[1])::uuid))
    $p$;
  end if;
end $$;
