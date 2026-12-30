-- Testkunden Runde 23, Wunsch 1: Menüplan der Woche. Gericht pro Tag mit Zutaten; die App setzt die Zutaten
-- mit einem Tipp auf die Einkaufsliste. Frühere Gerichte dienen als Vorschläge (keine eigene Rezept-Tabelle).
-- Gehört dem ganzen Haushalt: alle sehen und ändern.

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  day date not null,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  ingredients text[] not null default '{}',
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meals_ingredients_size check (cardinality(ingredients) <= 40)
);
create index meals_household_day_idx on public.meals (household_id, day);
create trigger meals_touch before update on public.meals
  for each row execute function public.touch_updated_at();

-- created_by setzt die Datenbank
create function public.meals_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := public.my_member_id(new.household_id);
  end if;
  return new;
end $$;
create trigger meals_check before insert on public.meals
  for each row execute function public.meals_check();
revoke execute on function public.meals_check() from public, anon, authenticated;

alter table public.meals enable row level security;
create policy meals_all on public.meals for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

revoke all on public.meals from anon, authenticated;
grant select, delete on public.meals to authenticated;
grant insert (household_id, day, title, ingredients) on public.meals to authenticated;
grant update (day, title, ingredients) on public.meals to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.meals;
  end if;
end $$;
