-- Auftrag 12, H5: Bauplaner-Erweiterung (spec 13 H5, Skizzen-Umfang Variante A)
-- Phasen mit Zeitachse, Pläne/Skizzen mit Anmerkungen, Materialliste -> Einkaufsliste,
-- Arbeitszeit und Projekt-Feed (vorher/nachher). Alles hängt an einem Projekt und bleibt im Haushalt.

-- Phasen
create table public.project_phases (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  position int not null default 0,
  starts_on date,
  ends_on date,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  constraint project_phases_dates check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index project_phases_project_idx on public.project_phases (project_id, position);

alter table public.tasks add column phase_id uuid references public.project_phases (id) on delete set null;
create index tasks_phase_idx on public.tasks (phase_id) where phase_id is not null;

-- Anhänge: Art (Beleg, Plan, Foto) und Bildunterschrift
alter table public.attachments add column kind text not null default 'file' check (kind in ('file', 'plan', 'photo'));
alter table public.attachments add column caption text check (char_length(caption) <= 200);

-- Pläne und Skizzen. Mit attachment_id: Anmerkungen auf einem hochgeladenen Plan/Foto.
-- Ohne: freie Skizze auf Raster. shapes = Liste von Formen (Notiz, Pfeil, Mass, Linie, Rechteck),
-- Koordinaten in Zeichnungseinheiten (width × height), Masse als Text (z. B. "2.40 m").
create table public.drawings (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  attachment_id uuid references public.attachments (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  width int not null default 1000 check (width between 100 and 10000),
  height int not null default 700 check (height between 100 and 10000),
  shapes jsonb not null default '[]'::jsonb check (jsonb_typeof(shapes) = 'array' and pg_column_size(shapes) <= 200000),
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index drawings_project_idx on public.drawings (project_id);
create trigger drawings_touch before update on public.drawings
  for each row execute function public.touch_updated_at();

-- Materialliste
create table public.materials (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  phase_id uuid references public.project_phases (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  quantity numeric(10, 2) check (quantity > 0),
  unit text check (char_length(unit) <= 20),
  price numeric(12, 2) check (price >= 0), -- geschätzter Gesamtpreis
  shopping_item_id uuid references public.shopping_items (id) on delete set null,
  bought_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index materials_project_idx on public.materials (project_id);
create index materials_shopping_idx on public.materials (shopping_item_id) where shopping_item_id is not null;
create trigger materials_touch before update on public.materials
  for each row execute function public.touch_updated_at();

-- Arbeitszeit
create table public.work_logs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  member_id uuid references public.members (id) on delete set null,
  worked_on date not null default (now() at time zone 'Europe/Zurich')::date,
  minutes int not null check (minutes between 1 and 1440),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index work_logs_project_idx on public.work_logs (project_id, worked_on);

-- Projekt-Feed
create table public.project_posts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  kind text not null default 'update' check (kind in ('update', 'before', 'after')),
  body text check (char_length(body) <= 1000),
  attachment_id uuid references public.attachments (id) on delete set null,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint project_posts_content check (nullif(btrim(body), '') is not null or attachment_id is not null)
);
create index project_posts_project_idx on public.project_posts (project_id, created_at desc);

-- Querverweise dürfen Projekt und Haushalt nicht verlassen. Liest optionale Spalten über to_jsonb,
-- damit eine Funktion für alle Tabellen reicht.
create function public.project_ref_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := to_jsonb(new);
  v_ok boolean;
begin
  if new.project_id is null then
    v_ok := j ->> 'phase_id' is null; -- nur tasks: Phase nur bei Projekt-Teilaufgaben
  else
    v_ok := exists (select 1 from public.projects p where p.id = new.project_id and p.household_id = new.household_id);
    if v_ok and j ->> 'phase_id' is not null then
      v_ok := exists (select 1 from public.project_phases ph where ph.id = (j ->> 'phase_id')::uuid and ph.project_id = new.project_id);
    end if;
    if v_ok and j ->> 'attachment_id' is not null then
      v_ok := exists (select 1 from public.attachments a where a.id = (j ->> 'attachment_id')::uuid and a.project_id = new.project_id);
    end if;
    if v_ok and j ->> 'member_id' is not null then
      v_ok := exists (select 1 from public.members m where m.id = (j ->> 'member_id')::uuid and m.household_id = new.household_id);
    end if;
    if v_ok and j ->> 'shopping_item_id' is not null then
      v_ok := exists (select 1 from public.shopping_items s where s.id = (j ->> 'shopping_item_id')::uuid and s.household_id = new.household_id);
    end if;
  end if;
  if not v_ok then
    raise exception 'Verweis auf ein anderes Projekt oder einen anderen Haushalt.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger project_phases_ref before insert or update on public.project_phases
  for each row execute function public.project_ref_check();
create trigger tasks_phase_ref before insert or update of phase_id, project_id on public.tasks
  for each row execute function public.project_ref_check();
create trigger drawings_ref before insert or update on public.drawings
  for each row execute function public.project_ref_check();
create trigger materials_ref before insert or update on public.materials
  for each row execute function public.project_ref_check();
create trigger work_logs_ref before insert or update on public.work_logs
  for each row execute function public.project_ref_check();
create trigger project_posts_ref before insert or update on public.project_posts
  for each row execute function public.project_ref_check();

create trigger drawings_created_by before insert on public.drawings
  for each row execute function public.set_created_by();
create trigger project_posts_created_by before insert on public.project_posts
  for each row execute function public.set_created_by();

-- Arbeitszeit ohne Angabe zählt für die eintragende Person
create function public.work_log_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.member_id is null then
    new.member_id := public.my_member_id(new.household_id);
  end if;
  return new;
end $$;
create trigger work_logs_member before insert on public.work_logs
  for each row execute function public.work_log_member();

-- Material abgehakt in der Einkaufsliste = gekauft
create function public.shopping_marks_material() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.materials set bought_at = new.checked_at
  where shopping_item_id = new.id and bought_at is distinct from new.checked_at;
  return new;
end $$;
create trigger shopping_items_material after update of checked_at on public.shopping_items
  for each row execute function public.shopping_marks_material();

-- Material in die Einkaufsliste übernehmen (nur noch nicht übernommene, nicht gekaufte).
-- Läuft mit den Rechten der aufrufenden Person.
create function public.materials_to_shopping(p_ids uuid[])
returns int
language plpgsql security invoker set search_path = '' as $$
declare
  m record;
  v_item uuid;
  v_n int := 0;
begin
  for m in
    select ma.id, ma.household_id, ma.title, ma.quantity, ma.unit, p.title as project
    from public.materials ma join public.projects p on p.id = ma.project_id
    where ma.id = any (p_ids) and ma.shopping_item_id is null and ma.bought_at is null
    order by ma.created_at
  loop
    insert into public.shopping_items (household_id, title, note)
    values (
      m.household_id,
      m.title,
      left(concat_ws(' · ',
        case when m.quantity is not null then trim(trailing '.' from trim(trailing '0' from m.quantity::text)) || coalesce(' ' || m.unit, '') end,
        m.project), 200))
    returning id into v_item;
    update public.materials set shopping_item_id = v_item where id = m.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- RLS
alter table public.project_phases enable row level security;
alter table public.drawings enable row level security;
alter table public.materials enable row level security;
alter table public.work_logs enable row level security;
alter table public.project_posts enable row level security;

create policy project_phases_all on public.project_phases for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy drawings_all on public.drawings for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy materials_all on public.materials for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy work_logs_all on public.work_logs for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy project_posts_all on public.project_posts for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

revoke all on public.project_phases, public.drawings, public.materials, public.work_logs, public.project_posts from anon, authenticated;
grant select, insert, update, delete on public.project_phases, public.drawings, public.materials, public.work_logs, public.project_posts to authenticated;
grant update (caption, kind) on public.attachments to authenticated;

revoke execute on function public.project_ref_check(), public.work_log_member(), public.shopping_marks_material() from public, anon, authenticated;
revoke execute on function public.materials_to_shopping(uuid[]) from public, anon;
grant execute on function public.materials_to_shopping(uuid[]) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.project_phases, public.drawings, public.materials, public.work_logs, public.project_posts;
  end if;
end $$;
