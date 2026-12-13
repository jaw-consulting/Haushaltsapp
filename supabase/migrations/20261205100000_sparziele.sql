-- Auftrag 4: Modul Sparziele (spec F13, Ablauf A7). Keine Bankanbindung: Einzahlungen werden manuell erfasst.

create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  target_amount numeric(12, 2) not null check (target_amount > 0),
  target_date date,
  currency text not null default 'CHF' check (currency ~ '^[A-Z]{3}$'),
  archived_at timestamptz,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index savings_goals_household_idx on public.savings_goals (household_id);
create trigger savings_goals_touch before update on public.savings_goals
  for each row execute function public.touch_updated_at();
create trigger savings_goals_created_by before insert on public.savings_goals
  for each row execute function public.set_created_by();

create table public.savings_deposits (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  goal_id uuid not null references public.savings_goals (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  member_id uuid references public.members (id) on delete set null, -- wer eingezahlt hat
  deposited_on date not null default (now() at time zone 'Europe/Zurich')::date,
  note text check (char_length(note) <= 200),
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index savings_deposits_goal_idx on public.savings_deposits (goal_id, deposited_on desc);
create trigger savings_deposits_created_by before insert on public.savings_deposits
  for each row execute function public.set_created_by();

-- Meilensteine (A7): jede Stufe wird einmal gefeiert, auch wenn später wieder etwas gelöscht wird
create table public.savings_milestones (
  goal_id uuid not null references public.savings_goals (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  percent int not null check (percent in (25, 50, 75, 100)),
  reached_at timestamptz not null default now(),
  sent_at timestamptz, -- Push an alle verschickt (Edge Function notify)
  primary key (goal_id, percent)
);

create function public.savings_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_goal public.savings_goals%rowtype;
  v_total numeric;
begin
  select * into v_goal from public.savings_goals where id = new.goal_id;
  if v_goal.household_id <> new.household_id then
    raise exception 'Verweis auf einen anderen Haushalt.' using errcode = 'P0001';
  end if;
  if new.member_id is not null
     and not exists (select 1 from public.members m where m.id = new.member_id and m.household_id = new.household_id) then
    raise exception 'Verweis auf einen anderen Haushalt.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger savings_deposits_check before insert or update on public.savings_deposits
  for each row execute function public.savings_check();

create function public.savings_milestones_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_target numeric;
  v_total numeric;
begin
  select target_amount into v_target from public.savings_goals where id = new.goal_id;
  select coalesce(sum(amount), 0) into v_total from public.savings_deposits where goal_id = new.goal_id;
  insert into public.savings_milestones (goal_id, household_id, percent)
  select new.goal_id, new.household_id, p
  from unnest(array[25, 50, 75, 100]) as p
  where v_total >= v_target * p / 100.0
  on conflict do nothing;
  return null;
end $$;
create trigger savings_deposits_milestones after insert or update on public.savings_deposits
  for each row execute function public.savings_milestones_update();

create function public.savings_module_enabled() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.households h where h.id = new.household_id and 'savings' = any (h.enabled_modules)) then
    raise exception 'Das Modul Sparziele ist in diesem Haushalt nicht aktiv.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger savings_goals_module_enabled before insert on public.savings_goals
  for each row execute function public.savings_module_enabled();

-- Übersicht: Stand, Fortschritt, nötiger Betrag pro Monat bis zum Zieldatum
create function public.savings_summary(p_household_id uuid)
returns table (goal_id uuid, saved numeric, progress numeric, per_month_needed numeric, last_milestone int)
language sql stable security definer set search_path = '' as $$
  select g.id,
    coalesce(s.total, 0),
    round(least(coalesce(s.total, 0) / g.target_amount, 1), 3),
    case when g.target_date is not null and g.target_date > (now() at time zone 'Europe/Zurich')::date
              and coalesce(s.total, 0) < g.target_amount
         then round((g.target_amount - coalesce(s.total, 0))
                    / greatest(1, ((g.target_date - (now() at time zone 'Europe/Zurich')::date) / 30.4)::numeric), 2)
    end,
    (select max(m.percent) from public.savings_milestones m where m.goal_id = g.id)
  from public.savings_goals g
  left join (select goal_id, sum(amount) as total from public.savings_deposits group by goal_id) s on s.goal_id = g.id
  where g.household_id = p_household_id and public.is_member(p_household_id)
$$;

alter table public.savings_goals enable row level security;
alter table public.savings_deposits enable row level security;
alter table public.savings_milestones enable row level security;

create policy savings_goals_all on public.savings_goals for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy savings_deposits_all on public.savings_deposits for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy savings_milestones_select on public.savings_milestones for select to authenticated
  using (public.is_member(household_id));

revoke all on public.savings_goals, public.savings_deposits, public.savings_milestones from anon, authenticated;
grant select, insert, update, delete on public.savings_goals, public.savings_deposits to authenticated;
grant select on public.savings_milestones to authenticated;
revoke execute on function public.savings_summary(uuid) from public, anon;
grant execute on function public.savings_summary(uuid) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.savings_goals, public.savings_deposits, public.savings_milestones;
  end if;
end $$;
