-- Auftrag 12, H6: Kinder-Modus ohne eigenes Konto (spec 13 H6, S3, D6)
-- Das Kind hakt auf dem Gerät eines Elternteils ab -> Meldung wartet; ein Elternteil bestätigt -> zählt als
-- erledigt für das Kind und gibt Sterne (= Aufwandspunkte). Sterne lösen selbst gewählte Belohnungen ein.

-- Bild des Kindes: nur ein Emoji, keine weiteren Daten (D6)
alter table public.members add column avatar text check (char_length(avatar) <= 16);

create function public.set_member_avatar(p_member_id uuid, p_avatar text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_m public.members%rowtype;
begin
  select * into v_m from public.members where id = p_member_id;
  if not found or not public.is_member(v_m.household_id) then
    raise exception 'Person nicht gefunden.' using errcode = 'P0002';
  end if;
  -- eigenes Bild oder Bild einer Person ohne Login (Kinder)
  if v_m.user_id is not null and v_m.user_id <> auth.uid() then
    raise exception 'Nur das eigene Bild oder das von Kindern ändern.' using errcode = 'P0001';
  end if;
  update public.members set avatar = nullif(btrim(p_avatar), '') where id = p_member_id;
end $$;

create table public.kid_claims (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  stars int not null check (stars between 1 and 3),
  claimed_at timestamptz not null default now(),
  confirmed_at timestamptz,
  confirmed_by uuid references public.members (id) on delete set null,
  rejected_at timestamptz,
  completion_id uuid references public.completions (id) on delete set null,
  constraint kid_claims_one_state check (confirmed_at is null or rejected_at is null)
);
create index kid_claims_household_idx on public.kid_claims (household_id, claimed_at desc);
create unique index kid_claims_one_open on public.kid_claims (task_id) where confirmed_at is null and rejected_at is null;

create table public.kid_rewards (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid references public.members (id) on delete cascade, -- null = für alle Kinder
  title text not null check (char_length(btrim(title)) between 1 and 60),
  emoji text check (char_length(emoji) <= 16),
  stars int not null check (stars between 1 and 500),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index kid_rewards_household_idx on public.kid_rewards (household_id);

create table public.reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  reward_id uuid references public.kid_rewards (id) on delete set null,
  member_id uuid not null references public.members (id) on delete cascade,
  title text not null,
  stars int not null check (stars > 0),
  redeemed_by uuid references public.members (id) on delete set null,
  redeemed_at timestamptz not null default now()
);
create index reward_redemptions_member_idx on public.reward_redemptions (member_id);

-- Kind meldet "fertig" (nur Personen ohne Login, nur eigene oder offene Ämtli)
create function public.kid_claim(p_task_id uuid, p_member_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
  v_id uuid;
begin
  select * into v_task from public.tasks where id = p_task_id;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id and m.household_id = v_task.household_id and m.user_id is null) then
    raise exception 'Nur für Kinder ohne eigenes Konto.' using errcode = 'P0001';
  end if;
  if v_task.done_at is not null then
    raise exception 'Aufgabe ist schon erledigt.' using errcode = 'P0001';
  end if;
  select id into v_id from public.kid_claims where task_id = p_task_id and confirmed_at is null and rejected_at is null;
  if v_id is not null then
    return v_id; -- schon gemeldet
  end if;
  insert into public.kid_claims (household_id, task_id, member_id, stars)
  values (v_task.household_id, v_task.id, p_member_id, public.effort_points(v_task.effort))
  returning id into v_id;
  return v_id;
end $$;

-- Elternteil bestätigt oder lehnt ab. Bestätigen = Ämtli erledigt für das Kind.
create function public.confirm_kid_claim(p_claim_id uuid, p_ok boolean default true)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_c public.kid_claims%rowtype;
  v_me uuid;
begin
  select * into v_c from public.kid_claims where id = p_claim_id for update;
  if not found or not public.is_member(v_c.household_id) then
    raise exception 'Meldung nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_c.confirmed_at is not null or v_c.rejected_at is not null then
    return; -- schon erledigt (zwei Eltern gleichzeitig)
  end if;
  v_me := public.my_member_id(v_c.household_id);
  if not exists (select 1 from public.members m where m.id = v_me and m.user_id is not null) then
    raise exception 'Nur Erwachsene bestätigen.' using errcode = 'P0001';
  end if;
  if not p_ok then
    update public.kid_claims set rejected_at = now(), confirmed_by = v_me where id = v_c.id;
    return;
  end if;
  update public.kid_claims
  set confirmed_at = now(), confirmed_by = v_me,
      completion_id = public.complete_task(v_c.task_id, v_c.member_id)
  where id = v_c.id;
end $$;

-- Sterne pro Kind: verdient, eingelöst
create function public.kid_stars(p_household_id uuid)
returns table (member_id uuid, earned bigint, spent bigint, pending bigint)
language sql stable security invoker set search_path = '' as $$
  select m.id,
    coalesce((select sum(c.stars) from public.kid_claims c where c.member_id = m.id and c.confirmed_at is not null), 0)::bigint,
    coalesce((select sum(r.stars) from public.reward_redemptions r where r.member_id = m.id), 0)::bigint,
    coalesce((select sum(c.stars) from public.kid_claims c where c.member_id = m.id and c.confirmed_at is null and c.rejected_at is null), 0)::bigint
  from public.members m
  where m.household_id = p_household_id and m.user_id is null
$$;

-- Belohnung einlösen (Elternteil am Gerät), nur mit genug Sternen
create function public.redeem_reward(p_reward_id uuid, p_member_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.kid_rewards%rowtype;
  v_balance bigint;
  v_id uuid;
begin
  select * into v_r from public.kid_rewards where id = p_reward_id and archived_at is null;
  if not found or not public.is_member(v_r.household_id) then
    raise exception 'Belohnung nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_r.member_id is not null and v_r.member_id <> p_member_id then
    raise exception 'Diese Belohnung ist für ein anderes Kind.' using errcode = 'P0001';
  end if;
  perform 1 from public.members m where m.id = p_member_id and m.household_id = v_r.household_id and m.user_id is null for update;
  if not found then
    raise exception 'Nur für Kinder ohne eigenes Konto.' using errcode = 'P0001';
  end if;
  select earned - spent into v_balance from public.kid_stars(v_r.household_id) where member_id = p_member_id;
  if coalesce(v_balance, 0) < v_r.stars then
    raise exception 'Noch nicht genug Sterne.' using errcode = 'P0001';
  end if;
  insert into public.reward_redemptions (household_id, reward_id, member_id, title, stars, redeemed_by)
  values (v_r.household_id, v_r.id, p_member_id, v_r.title, v_r.stars, public.my_member_id(v_r.household_id))
  returning id into v_id;
  return v_id;
end $$;

-- Belohnungen nur für Kinder des eigenen Haushalts
create function public.kid_reward_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.member_id is not null and not exists (
    select 1 from public.members m where m.id = new.member_id and m.household_id = new.household_id and m.user_id is null) then
    raise exception 'Belohnungen nur für Kinder des eigenen Haushalts.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger kid_rewards_check before insert or update on public.kid_rewards
  for each row execute function public.kid_reward_check();

-- RLS: lesen alle im Haushalt; Meldungen und Einlösungen nur über die Funktionen
alter table public.kid_claims enable row level security;
alter table public.kid_rewards enable row level security;
alter table public.reward_redemptions enable row level security;
create policy kid_claims_read on public.kid_claims for select to authenticated using (public.is_member(household_id));
create policy kid_rewards_all on public.kid_rewards for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy reward_redemptions_read on public.reward_redemptions for select to authenticated using (public.is_member(household_id));

revoke all on public.kid_claims, public.kid_rewards, public.reward_redemptions from anon, authenticated;
grant select on public.kid_claims, public.reward_redemptions to authenticated;
grant select, insert, update, delete on public.kid_rewards to authenticated;

revoke execute on function public.kid_reward_check() from public, anon, authenticated;
revoke execute on function public.set_member_avatar(uuid, text), public.kid_claim(uuid, uuid), public.confirm_kid_claim(uuid, boolean),
  public.kid_stars(uuid), public.redeem_reward(uuid, uuid) from public, anon;
grant execute on function public.set_member_avatar(uuid, text), public.kid_claim(uuid, uuid), public.confirm_kid_claim(uuid, boolean),
  public.kid_stars(uuid), public.redeem_reward(uuid, uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.kid_claims, public.kid_rewards, public.reward_redemptions;
  end if;
end $$;
