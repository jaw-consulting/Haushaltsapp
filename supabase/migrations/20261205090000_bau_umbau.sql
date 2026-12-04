-- Auftrag 3: Modul Bau & Umbau (spec F11, F12, Ablauf A6)
-- Teilaufgaben sind Zeilen in tasks (module = 'renovation', project_id gesetzt) und erscheinen damit
-- automatisch in "Heute", im Verlauf, mit Kommentaren und Erinnerungen.

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text check (char_length(description) <= 2000),
  status text not null default 'idea' check (status in ('idea', 'planned', 'in_progress', 'done')),
  owner_id uuid references public.members (id) on delete set null,
  starts_on date,
  due_on date,
  budget numeric(12, 2) check (budget >= 0),
  currency text not null default 'CHF' check (currency ~ '^[A-Z]{3}$'),
  archived_at timestamptz,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint projects_dates check (due_on is null or starts_on is null or due_on >= starts_on)
);
create index projects_household_idx on public.projects (household_id, status);
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();

-- Handwerker und Firmen
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  trade text check (char_length(trade) <= 60), -- z. B. Elektriker, Maler
  phone text check (char_length(phone) <= 40),
  email text check (char_length(email) <= 120),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index contacts_household_idx on public.contacts (household_id);
create trigger contacts_touch before update on public.contacts
  for each row execute function public.touch_updated_at();

create table public.project_contacts (
  project_id uuid not null references public.projects (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  primary key (project_id, contact_id)
);

-- Kosten: Offerte (geplant) oder Rechnung/Ausgabe (effektiv)
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  kind text not null default 'invoice' check (kind in ('offer', 'invoice', 'purchase')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  amount numeric(12, 2) not null check (amount >= 0),
  spent_on date not null default (now() at time zone 'Europe/Zurich')::date,
  contact_id uuid references public.contacts (id) on delete set null,
  paid boolean not null default false,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index expenses_project_idx on public.expenses (project_id);
create trigger expenses_touch before update on public.expenses
  for each row execute function public.touch_updated_at();

-- Anhänge (Offerten, Rechnungen, Fotos) im privaten Storage-Bucket "attachments",
-- Pfad: <household_id>/<project_id>/<uuid>.<endung>
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  expense_id uuid references public.expenses (id) on delete set null,
  storage_path text not null unique,
  file_name text not null check (char_length(file_name) <= 200),
  mime_type text not null check (char_length(mime_type) <= 100),
  size_bytes int not null check (size_bytes between 1 and 20000000),
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint attachments_path_in_household check (storage_path like household_id::text || '/%')
);
create index attachments_project_idx on public.attachments (project_id);

-- Teilaufgaben: Verknüpfung tasks -> projects
alter table public.tasks add column project_id uuid references public.projects (id) on delete cascade;
alter table public.tasks add constraint tasks_project_module check ((project_id is null) = (module = 'chores'));
create index tasks_project_idx on public.tasks (project_id);

-- Querverweise dürfen den Haushalt nicht verlassen
create function public.same_household_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ok boolean := true;
begin
  -- verschachtelte IFs: NEW hat je nach Tabelle andere Spalten
  if tg_table_name = 'tasks' then
    if new.project_id is not null then
      v_ok := exists (select 1 from public.projects p where p.id = new.project_id and p.household_id = new.household_id);
    end if;
  elsif tg_table_name = 'projects' then
    if new.owner_id is not null then
      v_ok := exists (select 1 from public.members m where m.id = new.owner_id and m.household_id = new.household_id);
    end if;
  elsif tg_table_name = 'expenses' then
    v_ok := exists (select 1 from public.projects p where p.id = new.project_id and p.household_id = new.household_id);
    if v_ok and new.contact_id is not null then
      v_ok := exists (select 1 from public.contacts c where c.id = new.contact_id and c.household_id = new.household_id);
    end if;
  elsif tg_table_name = 'attachments' then
    v_ok := exists (select 1 from public.projects p where p.id = new.project_id and p.household_id = new.household_id);
    if v_ok and new.expense_id is not null then
      v_ok := exists (select 1 from public.expenses e where e.id = new.expense_id and e.project_id = new.project_id);
    end if;
  elsif tg_table_name = 'project_contacts' then
    v_ok := exists (select 1 from public.projects p where p.id = new.project_id and p.household_id = new.household_id)
      and exists (select 1 from public.contacts c where c.id = new.contact_id and c.household_id = new.household_id);
  end if;
  if not v_ok then
    raise exception 'Verweis auf einen anderen Haushalt.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger tasks_same_household before insert or update of project_id on public.tasks
  for each row execute function public.same_household_check();
create trigger projects_same_household before insert or update on public.projects
  for each row execute function public.same_household_check();
create trigger expenses_same_household before insert or update on public.expenses
  for each row execute function public.same_household_check();
create trigger attachments_same_household before insert or update on public.attachments
  for each row execute function public.same_household_check();
create trigger project_contacts_same_household before insert or update on public.project_contacts
  for each row execute function public.same_household_check();

-- Ersteller automatisch setzen
create function public.set_created_by() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.created_by is null then
    new.created_by := public.my_member_id(new.household_id);
  end if;
  return new;
end $$;
create trigger projects_created_by before insert on public.projects
  for each row execute function public.set_created_by();
create trigger expenses_created_by before insert on public.expenses
  for each row execute function public.set_created_by();
create trigger attachments_created_by before insert on public.attachments
  for each row execute function public.set_created_by();

-- Modul muss aktiv sein, um Bau-Inhalte anzulegen
create function public.renovation_enabled() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.households h where h.id = new.household_id and 'renovation' = any (h.enabled_modules)) then
    raise exception 'Das Modul Bau & Umbau ist in diesem Haushalt nicht aktiv.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger projects_module_enabled before insert on public.projects
  for each row execute function public.renovation_enabled();

-- Übersicht je Projekt: Budget gegen Kosten, Fortschritt der Teilaufgaben
create function public.project_summary(p_household_id uuid)
returns table (project_id uuid, offered numeric, spent numeric, open_tasks bigint, done_tasks bigint, next_due date)
language sql stable security definer set search_path = '' as $$
  select p.id,
    coalesce((select sum(e.amount) from public.expenses e where e.project_id = p.id and e.kind = 'offer'), 0),
    coalesce((select sum(e.amount) from public.expenses e where e.project_id = p.id and e.kind <> 'offer'), 0),
    (select count(*) from public.tasks t where t.project_id = p.id and t.done_at is null and t.archived_at is null),
    (select count(*) from public.tasks t where t.project_id = p.id and t.done_at is not null and t.archived_at is null),
    (select min(t.due_on) from public.tasks t where t.project_id = p.id and t.done_at is null and t.archived_at is null)
  from public.projects p
  where p.household_id = p_household_id and public.is_member(p_household_id)
$$;

-- RLS
alter table public.projects enable row level security;
alter table public.contacts enable row level security;
alter table public.project_contacts enable row level security;
alter table public.expenses enable row level security;
alter table public.attachments enable row level security;

create policy projects_all on public.projects for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy contacts_all on public.contacts for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy project_contacts_all on public.project_contacts for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy expenses_all on public.expenses for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy attachments_all on public.attachments for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

revoke all on public.projects, public.contacts, public.project_contacts, public.expenses, public.attachments from anon, authenticated;
grant select, insert, update, delete on public.projects, public.contacts, public.project_contacts, public.expenses to authenticated;
grant select, insert, delete on public.attachments to authenticated;

revoke execute on function public.project_summary(uuid) from public, anon;
grant execute on function public.project_summary(uuid) to authenticated;

-- Storage: privater Bucket, Zugriff nur für Mitglieder des Haushalts aus dem ersten Pfadteil
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('attachments', 'attachments', false, 20000000,
            array['image/jpeg', 'image/png', 'image/heic', 'image/webp', 'application/pdf'])
    on conflict (id) do nothing;

    execute $p$
      create policy attachments_read on storage.objects for select to authenticated
      using (bucket_id = 'attachments' and public.is_member(((storage.foldername(name))[1])::uuid))
    $p$;
    execute $p$
      create policy attachments_write on storage.objects for insert to authenticated
      with check (bucket_id = 'attachments' and public.is_member(((storage.foldername(name))[1])::uuid))
    $p$;
    execute $p$
      create policy attachments_delete on storage.objects for delete to authenticated
      using (bucket_id = 'attachments' and public.is_member(((storage.foldername(name))[1])::uuid))
    $p$;
  end if;
end $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.projects, public.expenses, public.contacts, public.attachments;
  end if;
end $$;
