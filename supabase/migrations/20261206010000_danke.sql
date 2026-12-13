-- Auftrag 18 (spec 16, T1-T7): Danke sagen, Sterne schenken, Herzen vom Kind.
-- Alle Limits stehen hier in der Datenbank, nicht nur in der App.
--
-- Arten (thanks.kind):
--   thanks  Danke für etwas Neues: legt beim Empfänger einen Erledigt-Eintrag an (zählt mit Aufwand, XP über die Punkte)
--   bonus   Danke für schon Abgehaktes: kein neuer Eintrag, Empfänger +5 XP
--   heart   Herz vom Kind an Erwachsene: Empfänger +5 XP (höchstens 3 belohnte pro Kind und Tag)
--   star    Stern von Erwachsenen an ein Kind (höchstens 3 pro Kind und Tag)
-- XP: recipient_xp für den Empfänger, giver_xp (5) für die dankende Person, höchstens 3 belohnte Danke pro Tag.

alter table public.thanks drop constraint thanks_completion_id_fkey;
alter table public.thanks alter column completion_id drop not null;
alter table public.thanks add constraint thanks_completion_id_fkey
  foreign key (completion_id) references public.completions (id) on delete set null;

alter table public.thanks
  add column to_member_id uuid references public.members (id) on delete cascade,
  add column kind text not null default 'bonus' check (kind in ('thanks', 'bonus', 'heart', 'star')),
  add column title text check (char_length(title) <= 80),
  add column note text check (char_length(note) <= 140),
  add column recipient_xp int not null default 0 check (recipient_xp between 0 and 5),
  add column giver_xp int not null default 0 check (giver_xp between 0 and 5),
  add column rejected_at timestamptz,
  add column sent_at timestamptz;

-- bestehende Herzen werden zu Danke für Abgehaktes (rückwirkend mit Bonus, ohne XP für die dankende Person)
update public.thanks th
set to_member_id = c.member_id, title = t.title, recipient_xp = 5, sent_at = th.created_at
from public.completions c join public.tasks t on t.id = c.task_id
where c.id = th.completion_id;
delete from public.thanks where to_member_id is null;
alter table public.thanks alter column to_member_id set not null;
create index thanks_household_idx on public.thanks (household_id, created_at desc);
create index thanks_unsent_idx on public.thanks (created_at) where sent_at is null;

-- Nur noch über die Funktionen unten (Limits); lesen bleibt für alle im Haushalt
drop policy if exists thanks_insert on public.thanks;
drop policy if exists thanks_delete on public.thanks;
revoke insert, delete on public.thanks from authenticated;

create function public.thanks_today(p_from uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.thanks
  where member_id = p_from and giver_xp > 0 and rejected_at is null
    and (created_at at time zone 'Europe/Zurich')::date = (now() at time zone 'Europe/Zurich')::date
$$;
revoke execute on function public.thanks_today(uuid) from public, anon, authenticated;

-- T1-T4: Danke senden. Mit p_completion_id: für schon Abgehaktes (bonus), sonst für etwas Neues (thanks).
create function public.send_thanks(p_household_id uuid, p_to_member_id uuid, p_title text default null,
  p_category text default 'other', p_effort text default 's', p_note text default null, p_completion_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_to public.members%rowtype;
  v_c public.completions%rowtype;
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_task uuid;
  v_completion uuid;
  v_giver_xp int;
  v_id uuid;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Haushalt nicht gefunden.' using errcode = 'P0002';
  end if;
  v_me := public.my_member_id(p_household_id);
  select * into v_to from public.members where id = p_to_member_id and household_id = p_household_id;
  if not found then
    raise exception 'Person gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
  end if;
  if v_to.id = v_me then
    raise exception 'Sich selbst danken geht nicht.' using errcode = 'P0001';
  end if;
  if p_effort not in ('s', 'm', 'l') then
    raise exception 'Aufwand unbekannt.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.thanks where member_id = v_me and created_at > now() - interval '1 day') >= 30 then
    raise exception 'Heute schon sehr oft gedankt. Morgen geht es weiter.' using errcode = 'P0001';
  end if;

  v_giver_xp := case when public.thanks_today(v_me) < 3 then 5 else 0 end;

  if p_completion_id is not null then
    select * into v_c from public.completions where id = p_completion_id and household_id = p_household_id;
    if not found or v_c.member_id <> v_to.id then
      raise exception 'Eintrag nicht gefunden.' using errcode = 'P0002';
    end if;
    if exists (select 1 from public.thanks where completion_id = v_c.id and member_id = v_me and rejected_at is null) then
      raise exception 'Dafür hast du schon gedankt.' using errcode = 'P0001';
    end if;
    select t.title into v_title from public.tasks t where t.id = v_c.task_id;
    insert into public.thanks (household_id, completion_id, member_id, to_member_id, kind, title, note, recipient_xp, giver_xp)
    values (p_household_id, v_c.id, v_me, v_to.id, 'bonus', v_title, nullif(btrim(p_note), ''), 5, v_giver_xp)
    returning id into v_id;
    return v_id;
  end if;

  if v_title is null or char_length(v_title) > 80 then
    raise exception 'Wofür? Bitte kurz beschreiben.' using errcode = 'P0001';
  end if;
  -- pro Person und Sache ein Danke pro Tag
  if exists (select 1 from public.thanks where member_id = v_me and to_member_id = v_to.id and rejected_at is null
               and lower(title) = lower(v_title) and (created_at at time zone 'Europe/Zurich')::date = v_today) then
    raise exception 'Dafür hast du heute schon gedankt.' using errcode = 'P0001';
  end if;

  insert into public.tasks (household_id, title, category, effort, assignment, assignee_id, repeat_unit, repeat_every,
                            due_on, done_at, logged, created_by)
  values (p_household_id, v_title, coalesce(p_category, 'other'), p_effort, 'person', v_to.id, 'none', 1, v_today, now(), true, v_me)
  returning id into v_task;
  insert into public.completions (household_id, task_id, member_id, recorded_by, points, prev_due_on, prev_assignee_id)
  values (p_household_id, v_task, v_to.id, v_me, public.effort_points(p_effort), v_today, v_to.id)
  returning id into v_completion;

  insert into public.thanks (household_id, completion_id, member_id, to_member_id, kind, title, note, recipient_xp, giver_xp)
  values (p_household_id, v_completion, v_me, v_to.id, 'thanks', v_title, nullif(btrim(p_note), ''), 0, v_giver_xp)
  returning id into v_id;
  return v_id;
end $$;

-- T5: "Das war nicht ich" (nur Empfänger). Eintrag und XP weg; die dankende Person sieht es und kann neu zuordnen.
create function public.reject_thanks(p_thanks_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.thanks%rowtype;
  v_task uuid;
begin
  select * into v_t from public.thanks where id = p_thanks_id for update;
  if not found or not public.is_member(v_t.household_id) then
    raise exception 'Danke nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_t.to_member_id <> public.my_member_id(v_t.household_id) then
    raise exception 'Nur wer das Danke bekommen hat, kann es zurückgeben.' using errcode = 'P0001';
  end if;
  if v_t.rejected_at is not null then return; end if;
  if v_t.kind = 'thanks' and v_t.completion_id is not null then
    select c.task_id into v_task from public.completions c where c.id = v_t.completion_id;
    update public.thanks set completion_id = null where id = v_t.id;
    delete from public.tasks where id = v_task and logged; -- nimmt den Erledigt-Eintrag mit
  end if;
  update public.thanks set rejected_at = now(), recipient_xp = 0, giver_xp = 0 where id = v_t.id;
end $$;

-- Rückgängig für die dankende Person (Tippfehler, falsche Person), innerhalb von 24 Stunden
create function public.undo_thanks(p_thanks_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.thanks%rowtype;
  v_task uuid;
begin
  select * into v_t from public.thanks where id = p_thanks_id for update;
  if not found or not public.is_member(v_t.household_id) then
    raise exception 'Danke nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_t.member_id <> public.my_member_id(v_t.household_id) or v_t.created_at < now() - interval '24 hours' then
    raise exception 'Nur eigene Danke der letzten 24 Stunden.' using errcode = 'P0001';
  end if;
  if v_t.kind = 'thanks' and v_t.completion_id is not null then
    select c.task_id into v_task from public.completions c where c.id = v_t.completion_id;
    delete from public.tasks where id = v_task and logged;
  end if;
  delete from public.thanks where id = v_t.id;
end $$;

-- T6: Stern schenken (Erwachsene an Kind, höchstens 3 pro Kind und Tag)
create function public.gift_star(p_kid_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_kid public.members%rowtype;
  v_me uuid;
  v_id uuid;
begin
  select * into v_kid from public.members where id = p_kid_id;
  if not found or not public.is_member(v_kid.household_id) or v_kid.user_id is not null then
    raise exception 'Kind nicht gefunden.' using errcode = 'P0002';
  end if;
  v_me := public.my_member_id(v_kid.household_id);
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Wofür gibt es den Stern?' using errcode = 'P0001';
  end if;
  if (select count(*) from public.thanks where to_member_id = v_kid.id and kind = 'star'
        and (created_at at time zone 'Europe/Zurich')::date = (now() at time zone 'Europe/Zurich')::date) >= 3 then
    raise exception 'Heute schon 3 Sterne geschenkt. Morgen gibt es wieder welche.' using errcode = 'P0001';
  end if;
  insert into public.thanks (household_id, member_id, to_member_id, kind, title, sent_at)
  values (v_kid.household_id, v_me, v_kid.id, 'star', left(btrim(p_reason), 80), now())
  returning id into v_id;
  return v_id;
end $$;

-- T6: Herz vom Kind (im Kindermodus auf dem Gerät eines Elternteils). Empfänger +5 XP, höchstens 3 belohnte pro Kind und Tag.
create function public.kid_heart(p_kid_id uuid, p_to_member_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_kid public.members%rowtype;
  v_n int;
  v_id uuid;
begin
  select * into v_kid from public.members where id = p_kid_id;
  if not found or not public.is_member(v_kid.household_id) or v_kid.user_id is not null then
    raise exception 'Kind nicht gefunden.' using errcode = 'P0002';
  end if;
  if p_to_member_id = v_kid.id
     or not exists (select 1 from public.members where id = p_to_member_id and household_id = v_kid.household_id) then
    raise exception 'Person nicht gefunden.' using errcode = 'P0002';
  end if;
  select count(*) into v_n from public.thanks where member_id = v_kid.id and kind = 'heart'
    and (created_at at time zone 'Europe/Zurich')::date = (now() at time zone 'Europe/Zurich')::date;
  if v_n >= 10 then
    raise exception 'Heute schon ganz viele Herzen verschickt.' using errcode = 'P0001';
  end if;
  insert into public.thanks (household_id, member_id, to_member_id, kind, title, recipient_xp)
  values (v_kid.household_id, v_kid.id, p_to_member_id, 'heart', 'Herz',
          case when v_n < 3 and exists (select 1 from public.members where id = p_to_member_id and user_id is not null) then 5 else 0 end)
  returning id into v_id;
  return v_id;
end $$;

-- Geschenkte Sterne zählen zum Sternekonto des Kindes
create or replace function public.kid_stars(p_household_id uuid)
returns table (member_id uuid, earned bigint, spent bigint, pending bigint)
language sql stable security invoker set search_path = '' as $$
  select m.id,
    (coalesce((select sum(c.stars) from public.kid_claims c where c.member_id = m.id and c.confirmed_at is not null), 0)
      + (select count(*) from public.thanks th where th.to_member_id = m.id and th.kind = 'star'))::bigint,
    coalesce((select sum(r.stars) from public.reward_redemptions r where r.member_id = m.id), 0)::bigint,
    coalesce((select sum(c.stars) from public.kid_claims c where c.member_id = m.id and c.confirmed_at is null and c.rejected_at is null), 0)::bigint
  from public.members m
  where m.household_id = p_household_id and m.user_id is null
$$;

revoke execute on function public.send_thanks(uuid, uuid, text, text, text, text, uuid), public.reject_thanks(uuid),
  public.undo_thanks(uuid), public.gift_star(uuid, text), public.kid_heart(uuid, uuid) from public, anon;
grant execute on function public.send_thanks(uuid, uuid, text, text, text, text, uuid), public.reject_thanks(uuid),
  public.undo_thanks(uuid), public.gift_star(uuid, text), public.kid_heart(uuid, uuid) to authenticated;
