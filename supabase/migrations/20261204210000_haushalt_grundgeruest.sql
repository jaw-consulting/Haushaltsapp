-- Auftrag 1: Haushalt, Mitglieder, Einladungen, Module (spec F1)
-- Grundsatz: Jede Zeile gehört genau einem Haushalt. RLS lässt nur Mitglieder dieses Haushalts zu.
-- IDs sind UUIDs und updated_at ist überall vorhanden (PowerSync-tauglich, siehe technik.md).

-- ---------------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------------

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- chores = Ämtli & Hauswirtschaft (immer aktiv), renovation = Bau & Umbau, savings = Sparziele
  enabled_modules text[] not null default array['chores'],
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint households_chores_always_on check ('chores' = any (enabled_modules)),
  constraint households_known_modules check (enabled_modules <@ array['chores', 'renovation', 'savings'])
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- null = Person ohne Login (z. B. Kind), kann zugewiesen werden
  user_id uuid references auth.users (id) on delete set null,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 50),
  role text not null default 'member' check (role in ('admin', 'member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint members_one_per_user unique (household_id, user_id),
  constraint members_admin_needs_login check (role <> 'admin' or user_id is not null)
);
create index members_user_id_idx on public.members (user_id);
create index members_household_id_idx on public.members (household_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  token text not null unique,
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invitations_household_id_idx on public.invitations (household_id);

-- ---------------------------------------------------------------------------
-- updated_at automatisch pflegen
-- ---------------------------------------------------------------------------

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger households_touch before update on public.households
  for each row execute function public.touch_updated_at();
create trigger members_touch before update on public.members
  for each row execute function public.touch_updated_at();
create trigger invitations_touch before update on public.invitations
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Hilfsfunktionen für RLS (security definer, damit members-Regeln nicht rekursiv werden)
-- ---------------------------------------------------------------------------

create function public.is_member(p_household_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.household_id = p_household_id and m.user_id = auth.uid()
  )
$$;

create function public.is_admin(p_household_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.household_id = p_household_id and m.user_id = auth.uid() and m.role = 'admin'
  )
$$;

-- ---------------------------------------------------------------------------
-- Schutz: Ein Haushalt behält immer mindestens eine Admin-Person
-- ---------------------------------------------------------------------------

create function public.keep_one_admin() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.role = 'admin'
     and (tg_op = 'DELETE' or new.role <> 'admin' or new.user_id is distinct from old.user_id)
     and exists (select 1 from public.households h where h.id = old.household_id)
     and not exists (
       select 1 from public.members m
       where m.household_id = old.household_id and m.role = 'admin' and m.id <> old.id
     )
  then
    raise exception 'Ein Haushalt braucht mindestens eine Admin-Person.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;

create trigger members_keep_one_admin before update or delete on public.members
  for each row execute function public.keep_one_admin();

-- user_id und household_id eines Mitglieds dürfen nachträglich nicht umgehängt werden
create function public.members_immutable_links() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.household_id <> old.household_id then
    raise exception 'household_id kann nicht geändert werden.' using errcode = 'P0001';
  end if;
  if old.user_id is not null and new.user_id is distinct from old.user_id then
    raise exception 'user_id kann nicht geändert werden.' using errcode = 'P0001';
  end if;
  if old.user_id is null and new.user_id is not null and current_user in ('authenticated', 'anon') then
    raise exception 'Login-Verknüpfung nur über Einladung.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger members_immutable_links before update on public.members
  for each row execute function public.members_immutable_links();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.invitations enable row level security;

-- households: lesen als Mitglied, ändern (Name, Module) als Admin, löschen als Admin.
-- Erstellen nur über create_household(), damit die Admin-Mitgliedschaft garantiert ist.
create policy households_select on public.households for select to authenticated
  using (public.is_member(id));
create policy households_update on public.households for update to authenticated
  using (public.is_admin(id)) with check (public.is_admin(id));
create policy households_delete on public.households for delete to authenticated
  using (public.is_admin(id));

-- members: alle Mitglieder sehen die Liste. Admins legen Personen ohne Login an,
-- ändern Namen und Rollen und entfernen Mitglieder. Jede Person darf selbst austreten
-- und den eigenen Anzeigenamen ändern.
create policy members_select on public.members for select to authenticated
  using (public.is_member(household_id));
create policy members_insert_without_login on public.members for insert to authenticated
  with check (public.is_admin(household_id) and user_id is null and role = 'member');
create policy members_update_admin on public.members for update to authenticated
  using (public.is_admin(household_id)) with check (public.is_admin(household_id));
create policy members_delete on public.members for delete to authenticated
  using (public.is_admin(household_id) or user_id = auth.uid());

-- invitations: nur Admins sehen und widerrufen Einladungen. Erstellen über create_invitation().
create policy invitations_select on public.invitations for select to authenticated
  using (public.is_admin(household_id));
create policy invitations_update on public.invitations for update to authenticated
  using (public.is_admin(household_id)) with check (public.is_admin(household_id));

-- Rechte auf Spaltenebene: nur das, was die App wirklich direkt ändern darf
revoke all on public.households, public.members, public.invitations from anon, authenticated;
grant select, delete on public.households to authenticated;
grant update (name, enabled_modules) on public.households to authenticated;
grant select, delete on public.members to authenticated;
grant insert (household_id, display_name) on public.members to authenticated;
grant update (display_name, role) on public.members to authenticated;
grant select on public.invitations to authenticated;
grant update (revoked_at) on public.invitations to authenticated;

-- Eigener Anzeigename: Mitglieder ohne Admin-Rolle ändern ihn über diese Funktion
create function public.set_my_display_name(p_household_id uuid, p_display_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.members set display_name = btrim(p_display_name)
  where household_id = p_household_id and user_id = auth.uid();
  if not found then
    raise exception 'Kein Mitglied dieses Haushalts.' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- RPC-Funktionen
-- ---------------------------------------------------------------------------

-- Haushalt erstellen: Ersteller wird Admin. Ämtli ist immer dabei.
create function public.create_household(
  p_name text,
  p_display_name text,
  p_modules text[] default array['chores']
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_modules text[];
begin
  if v_uid is null then
    raise exception 'Nicht angemeldet.' using errcode = '42501';
  end if;
  select array_agg(distinct m order by m) into v_modules
  from unnest(array['chores'] || coalesce(p_modules, '{}')) as m;

  insert into public.households (name, enabled_modules, created_by)
  values (btrim(p_name), v_modules, v_uid)
  returning id into v_id;

  insert into public.members (household_id, user_id, display_name, role)
  values (v_id, v_uid, btrim(p_display_name), 'admin');

  return v_id;
end $$;

-- Einladung erstellen (nur Admin). Liefert das Token für Link und QR-Code.
create function public.create_invitation(p_household_id uuid, p_valid_days int default 7)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expires timestamptz;
begin
  if not public.is_admin(p_household_id) then
    raise exception 'Nur Admins können einladen.' using errcode = '42501';
  end if;
  if p_valid_days not between 1 and 30 then
    raise exception 'Gültigkeit muss zwischen 1 und 30 Tagen liegen.' using errcode = '22023';
  end if;
  v_expires := now() + make_interval(days => p_valid_days);
  insert into public.invitations (household_id, token, created_by, expires_at)
  values (p_household_id, v_token, auth.uid(), v_expires);
  return query select v_token, v_expires;
end $$;

-- Vorschau für den Beitritts-Bildschirm: zeigt nur den Haushaltsnamen, sonst nichts
create function public.get_invitation(p_token text)
returns table (household_name text, expires_at timestamptz, is_valid boolean, already_member boolean)
language sql stable security definer set search_path = '' as $$
  select h.name,
         i.expires_at,
         (i.revoked_at is null and i.expires_at > now()),
         public.is_member(h.id)
  from public.invitations i
  join public.households h on h.id = i.household_id
  where i.token = p_token
$$;

-- Einladung annehmen: Person wird Mitglied. Ein Link kann von mehreren Personen genutzt werden,
-- bis er abläuft oder widerrufen wird (ein Link für den ganzen Haushalt).
create function public.accept_invitation(p_token text, p_display_name text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.invitations%rowtype;
begin
  if v_uid is null then
    raise exception 'Nicht angemeldet.' using errcode = '42501';
  end if;
  select * into v_inv from public.invitations where token = p_token;
  if not found then
    raise exception 'Einladung nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_inv.revoked_at is not null or v_inv.expires_at <= now() then
    raise exception 'Einladung ist abgelaufen.' using errcode = 'P0001';
  end if;

  insert into public.members (household_id, user_id, display_name, role)
  values (v_inv.household_id, v_uid, btrim(p_display_name), 'member')
  on conflict (household_id, user_id) do nothing;

  return v_inv.household_id;
end $$;

revoke execute on function
  public.is_member(uuid), public.is_admin(uuid),
  public.create_household(text, text, text[]),
  public.create_invitation(uuid, int),
  public.get_invitation(text),
  public.accept_invitation(text, text),
  public.set_my_display_name(uuid, text)
from public, anon;
grant execute on function
  public.is_member(uuid), public.is_admin(uuid),
  public.create_household(text, text, text[]),
  public.create_invitation(uuid, int),
  public.get_invitation(text),
  public.accept_invitation(text, text),
  public.set_my_display_name(uuid, text)
to authenticated;

-- ---------------------------------------------------------------------------
-- Echtzeit: Änderungen an Haushalt und Mitgliederliste live verteilen
-- ---------------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.households, public.members;
  end if;
end $$;
