-- To-do mit Datum und Erinnerung (spec 29, Idee 2 der Testkunden Runde 13).
-- due_on: bis wann (freiwillig). remind_at: wann eine Mitteilung kommt (freiwillig).
-- reminded_at: setzt die Edge Function notify nach dem Versand. Wer die Zeit ändert, bekommt wieder eine Erinnerung.

alter table public.todos
  add column due_on date,
  add column remind_at timestamptz,
  add column reminded_at timestamptz;

create index todos_remind_idx on public.todos (remind_at) where reminded_at is null and done_at is null and remind_at is not null;

create function public.todos_remind_reset() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.remind_at is distinct from old.remind_at then
    new.reminded_at := null;
  end if;
  return new;
end $$;
revoke all on function public.todos_remind_reset() from public, anon, authenticated;

create trigger todos_remind_reset before update of remind_at on public.todos
  for each row execute function public.todos_remind_reset();

-- Nur die eigenen Spalten sind beschreibbar; reminded_at bleibt der Edge Function vorbehalten
grant insert (household_id, member_id, title, due_on, remind_at) on public.todos to authenticated;
grant update (title, due_on, remind_at) on public.todos to authenticated;
