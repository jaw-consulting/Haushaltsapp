-- Auftrag 7: Haushalt Plus (spec Abschnitt 8)
-- Ein Abo pro Haushalt. 30 Tage Plus gratis ab Einrichtung, ohne Zahlungsdaten.
-- Danach bleibt alles lesbar; nur Neues erfassen in Plus-Bereichen braucht Plus.
-- plus_until setzt später ausschliesslich der Server (Store-Abo über App Store / Google Play), nie die App.

alter table public.households
  add column plus_until timestamptz,
  add column plus_source text not null default 'trial' check (plus_source in ('trial', 'store', 'gift'));
update public.households set plus_until = created_at + interval '30 days' where plus_until is null;
alter table public.households alter column plus_until set not null;

create or replace function public.households_trial() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.plus_until := coalesce(new.created_at, now()) + interval '30 days';
  new.plus_source := 'trial';
  return new;
end $$;
create trigger households_trial before insert on public.households
  for each row execute function public.households_trial();

create function public.has_plus(p_household_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select plus_until > now() from public.households where id = p_household_id), false)
$$;
revoke execute on function public.has_plus(uuid) from public, anon;
grant execute on function public.has_plus(uuid) to authenticated;

-- Neues erfassen braucht Plus (Bearbeiten, Abhaken, Lesen, Löschen bleiben möglich)
create function public.plus_required() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_plus(new.household_id) then
    raise exception 'Dafür braucht ihr Haushalt Plus.' using errcode = 'P0001', hint = 'plus_required';
  end if;
  return new;
end $$;

create trigger projects_plus before insert on public.projects for each row execute function public.plus_required();
create trigger expenses_plus before insert on public.expenses for each row execute function public.plus_required();
create trigger contacts_plus before insert on public.contacts for each row execute function public.plus_required();
create trigger attachments_plus before insert on public.attachments for each row execute function public.plus_required();
create trigger savings_goals_plus before insert on public.savings_goals for each row execute function public.plus_required();
create trigger savings_deposits_plus before insert on public.savings_deposits for each row execute function public.plus_required();
create trigger tasks_renovation_plus before insert on public.tasks
  for each row when (new.module = 'renovation') execute function public.plus_required();

-- Belege: auch der Upload in den Speicher braucht Plus
do $$ begin
  if to_regclass('storage.buckets') is not null then
    execute 'drop policy if exists attachments_write on storage.objects';
    execute $p$
      create policy attachments_write on storage.objects for insert to authenticated
      with check (bucket_id = 'attachments'
        and public.is_member(((storage.foldername(name))[1])::uuid)
        and public.has_plus(((storage.foldername(name))[1])::uuid))
    $p$;
  end if;
end $$;

-- Mehrere Einkaufslisten (Plus). Die Hauptliste ist list_id = null und bleibt immer gratis.
create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);
alter table public.shopping_items add column list_id uuid references public.shopping_lists (id) on delete cascade;
create index shopping_items_list on public.shopping_items (list_id);

create trigger shopping_lists_plus before insert on public.shopping_lists for each row execute function public.plus_required();

create function public.shopping_item_list_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.list_id is not null then
    if not exists (select 1 from public.shopping_lists l where l.id = new.list_id and l.household_id = new.household_id) then
      raise exception 'Liste gehört nicht zu diesem Haushalt.' using errcode = '42501';
    end if;
    if tg_op = 'INSERT' and not public.has_plus(new.household_id) then
      raise exception 'Dafür braucht ihr Haushalt Plus.' using errcode = 'P0001', hint = 'plus_required';
    end if;
  end if;
  return new;
end $$;
create trigger shopping_items_list_check before insert or update of list_id on public.shopping_items
  for each row execute function public.shopping_item_list_check();

alter table public.shopping_lists enable row level security;
create policy shopping_lists_all on public.shopping_lists for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
revoke all on public.shopping_lists from anon, authenticated;
grant select, insert, update, delete on public.shopping_lists to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.shopping_lists;
  end if;
end $$;
