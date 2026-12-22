-- Rätsel vor der Belohnung im Kindermodus (spec 25).
-- Nur Ergänzungen: Bestehende Daten bleiben unberührt, ältere App-Versionen laufen weiter.

-- Nur die Altersspanne, nie das genaue Alter oder ein Geburtsdatum (D6)
alter table public.members
  add column if not exists age_band text
  constraint members_age_band_known check (age_band in ('3-5', '6-8', '9-11', '12+'));

create function public.set_kid_age(p_member_id uuid, p_band text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_m public.members%rowtype;
begin
  select * into v_m from public.members where id = p_member_id;
  if not found or not public.is_member(v_m.household_id) then
    raise exception 'Person nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_m.user_id is not null then
    raise exception 'Nur für Kinder ohne eigenes Konto.' using errcode = 'P0001';
  end if;
  update public.members set age_band = p_band where id = p_member_id;
end $$;

-- Eine Zeile = Rätsel gelöst, Belohnung noch nicht eingelöst
create table public.reward_riddles (
  reward_id uuid not null references public.kid_rewards (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  solved_at timestamptz not null default now(),
  primary key (reward_id, member_id)
);
create index reward_riddles_household_idx on public.reward_riddles (household_id);
create index reward_riddles_member_idx on public.reward_riddles (member_id);

create function public.solve_reward_riddle(p_reward_id uuid, p_member_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_r public.kid_rewards%rowtype;
  v_balance bigint;
begin
  select * into v_r from public.kid_rewards where id = p_reward_id and archived_at is null;
  if not found or not public.is_member(v_r.household_id) then
    raise exception 'Belohnung nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_r.member_id is not null and v_r.member_id <> p_member_id then
    raise exception 'Diese Belohnung ist für ein anderes Kind.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id and m.household_id = v_r.household_id and m.user_id is null) then
    raise exception 'Nur für Kinder ohne eigenes Konto.' using errcode = 'P0001';
  end if;
  select earned - spent into v_balance from public.kid_stars(v_r.household_id) where member_id = p_member_id;
  if coalesce(v_balance, 0) < v_r.stars then
    raise exception 'Noch nicht genug Sterne.' using errcode = 'P0001';
  end if;
  insert into public.reward_riddles (reward_id, member_id, household_id)
  values (v_r.id, p_member_id, v_r.household_id)
  on conflict do nothing;
end $$;

-- Eingelöst: Für das nächste Mal braucht es ein neues Rätsel
create function public.reward_riddle_used() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.reward_riddles where reward_id = new.reward_id and member_id = new.member_id;
  return new;
end $$;
create trigger reward_redemptions_riddle_used after insert on public.reward_redemptions
  for each row execute function public.reward_riddle_used();

alter table public.reward_riddles enable row level security;
create policy reward_riddles_read on public.reward_riddles for select to authenticated using (public.is_member(household_id));
revoke all on public.reward_riddles from anon, authenticated;
grant select on public.reward_riddles to authenticated;

revoke execute on function public.reward_riddle_used() from public, anon, authenticated;
revoke execute on function public.set_kid_age(uuid, text), public.solve_reward_riddle(uuid, uuid) from public, anon;
grant execute on function public.set_kid_age(uuid, text), public.solve_reward_riddle(uuid, uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.reward_riddles;
  end if;
end $$;

-- Hilfe nachführen (Frage 34)
update public.support_faq set answer = 'Einstellungen > Kinder. Lege fest, was es für wie viele Sterne gibt, z. B. "Glace = 10 Sterne". Hat dein Kind genug Sterne, löst es im Kindermodus ein Rätsel, das zu seinem Alter passt. Danach löst du die Belohnung ein.' where lang = 'de' and nr = 34;
update public.support_faq set answer = 'Réglages > Enfants. Définis ce qu''il y a pour combien d''étoiles, p. ex. « Glace = 10 étoiles ». Quand ton enfant a assez d''étoiles, il résout en mode enfants une devinette adaptée à son âge. Ensuite, tu accordes la récompense.' where lang = 'fr' and nr = 34;
update public.support_faq set answer = 'Settings > Kids. Decide what they get for how many stars, e.g. "Ice cream = 10 stars". Once your child has enough stars, they solve a riddle for their age in kids mode. Then you redeem the reward.' where lang = 'en' and nr = 34;
