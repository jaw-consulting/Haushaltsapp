-- spec 28: «Woche» mit Terminen (leichter Familienkalender), Testkunden-Runde 13.
-- Termine gehören dem ganzen Haushalt: alle sehen und ändern sie. member_ids leer = alle.

create table public.events (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  starts_on date not null,
  starts_at time,
  member_ids uuid[] not null default '{}',
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_member_ids_size check (cardinality(member_ids) <= 20)
);
create index events_household_day_idx on public.events (household_id, starts_on);
create trigger events_touch before update on public.events
  for each row execute function public.touch_updated_at();

-- Personen nur aus dem eigenen Haushalt; created_by setzt die Datenbank
create function public.events_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from unnest(new.member_ids) x(id)
             where not exists (select 1 from public.members m where m.id = x.id and m.household_id = new.household_id)) then
    raise exception 'Person gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := public.my_member_id(new.household_id);
  end if;
  return new;
end $$;
create trigger events_check before insert or update on public.events
  for each row execute function public.events_check();

-- Wird eine Person entfernt, fällt sie aus den Terminen
create function public.members_cleanup_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Haushalt wird gerade ganz gelöscht: nichts zu tun (vgl. E28)
  if not exists (select 1 from public.households where id = old.household_id) then
    return old;
  end if;
  update public.events set member_ids = array_remove(member_ids, old.id)
  where household_id = old.household_id and old.id = any (member_ids);
  return old;
end $$;
create trigger members_cleanup_events after delete on public.members
  for each row execute function public.members_cleanup_events();

alter table public.events enable row level security;
create policy events_all on public.events for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

revoke all on public.events from anon, authenticated;
grant select, delete on public.events to authenticated;
grant insert (household_id, title, starts_on, starts_at, member_ids) on public.events to authenticated;
grant update (title, starts_on, starts_at, member_ids) on public.events to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.events;
  end if;
end $$;
