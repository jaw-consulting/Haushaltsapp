-- Auftrag 8: Erfolgsmessung, Feedback (spec Abschnitte 9 und 10)
-- Grundsätze (D8): nur mit Einwilligung, ohne Inhalte, ohne Namen/E-Mail/IDs der App-Tabellen.
-- Haushalte und Personen erscheinen nur als zufällige Statistik-Kennung. Die Zuordnung liegt im Schema analytics,
-- das die App nicht lesen kann; beim Löschen eines Haushalts oder einer Person verschwindet sie (danach anonym).
-- Auswertung nur für das Team (Service-Rolle / Dashboard), nicht für die App.

create schema if not exists analytics;
revoke all on schema analytics from public, anon, authenticated;

create table analytics.household_ids (
  household_id uuid primary key references public.households (id) on delete cascade,
  aid uuid not null default gen_random_uuid()
);
create table analytics.member_ids (
  member_id uuid primary key references public.members (id) on delete cascade,
  aid uuid not null default gen_random_uuid()
);

create function analytics.hid(p_household uuid) returns uuid
language sql security definer set search_path = '' as $$
  with ins as (
    insert into analytics.household_ids (household_id) values (p_household) on conflict do nothing returning aid
  )
  select aid from ins union all select aid from analytics.household_ids where household_id = p_household limit 1
$$;
create function analytics.mid(p_member uuid) returns uuid
language sql security definer set search_path = '' as $$
  with ins as (
    insert into analytics.member_ids (member_id) values (p_member) on conflict do nothing returning aid
  )
  select aid from ins union all select aid from analytics.member_ids where member_id = p_member limit 1
$$;

create table analytics.events (
  id bigint generated always as identity primary key,
  event text not null check (event in ('household_created', 'member_joined', 'first_task', 'plus_trial_started', 'plus_converted')),
  household_aid uuid not null,
  value_minutes int,             -- Dauer seit Erstellung des Haushalts (Beitritt, erstes Ämtli)
  occurred_on date not null default (now() at time zone 'Europe/Zurich')::date
);
create unique index events_once on analytics.events (event, household_aid);

create table analytics.weekly_completions (
  week_start date not null,
  household_aid uuid not null,
  member_aid uuid not null,
  adult boolean not null,
  completions int not null default 0,
  primary key (week_start, member_aid)
);

-- Antworten auf die In-App-Frage nach 4 Wochen (ohne Personenbezug)
create table analytics.survey_answers (
  id bigint generated always as identity primary key,
  question text not null check (question in ('less_arguments')),
  household_aid uuid not null,
  score smallint check (score between 1 and 5),  -- null = übersprungen
  answered_on date not null default (now() at time zone 'Europe/Zurich')::date
);

-- Hat die Person eingewilligt?
create function public.analytics_ok(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select analytics_consent from public.profiles where user_id = p_user), false)
$$;
revoke execute on function public.analytics_ok(uuid) from public, anon, authenticated;

create function public.analytics_event(p_event text, p_household uuid, p_minutes int default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into analytics.events (event, household_aid, value_minutes)
  values (p_event, analytics.hid(p_household), p_minutes)
  on conflict (event, household_aid) do nothing;
end $$;
revoke execute on function public.analytics_event(text, uuid, int) from public, anon, authenticated;

-- Haushalt erstellt / Plus-Test gestartet (die Einwilligung wird vor dem Einrichten gefragt)
create function public.analytics_household_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.analytics_ok(new.created_by) then
    perform public.analytics_event('household_created', new.id);
    perform public.analytics_event('plus_trial_started', new.id);
  end if;
  return new;
end $$;
create trigger analytics_household_created after insert on public.households
  for each row execute function public.analytics_household_created();

-- Mitglied beigetreten (Login verknüpft), mit Dauer seit Erstellung. Erstes Ereignis pro Haushalt genügt für die Messung.
create function public.analytics_member_joined() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_created timestamptz;
begin
  if new.user_id is not null and new.role <> 'admin' or (tg_op = 'UPDATE' and old.user_id is null and new.user_id is not null) then
    if public.analytics_ok(new.user_id) then
      select created_at into v_created from public.households where id = new.household_id;
      perform public.analytics_event('member_joined', new.household_id, (extract(epoch from now() - v_created) / 60)::int);
    end if;
  end if;
  return new;
end $$;
create trigger analytics_member_joined after insert or update of user_id on public.members
  for each row execute function public.analytics_member_joined();

-- Erstes Ämtli angelegt
create function public.analytics_first_task() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_created timestamptz;
begin
  if new.module = 'chores' and public.analytics_ok(auth.uid()) then
    select created_at into v_created from public.households where id = new.household_id;
    perform public.analytics_event('first_task', new.household_id, (extract(epoch from now() - v_created) / 60)::int);
  end if;
  return new;
end $$;
create trigger analytics_first_task after insert on public.tasks
  for each row execute function public.analytics_first_task();

-- Abgehakt: nur Zähler pro Person und Woche. Zählt, wenn die erfassende Person eingewilligt hat.
create function public.analytics_completion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_m public.members%rowtype;
begin
  if not public.analytics_ok(auth.uid()) or new.member_id is null then return new; end if;
  select * into v_m from public.members where id = new.member_id;
  insert into analytics.weekly_completions (week_start, household_aid, member_aid, adult, completions)
  values (date_trunc('week', new.completed_at at time zone 'Europe/Zurich')::date, analytics.hid(new.household_id), analytics.mid(v_m.id),
          v_m.user_id is not null and v_m.share_weight > 0, 1)
  on conflict (week_start, member_aid) do update set completions = analytics.weekly_completions.completions + 1;
  return new;
end $$;
create trigger analytics_completion after insert on public.completions
  for each row execute function public.analytics_completion();

-- Plus umgewandelt (setzt der Server beim Store-Kauf)
create function public.analytics_plus_converted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.plus_source = 'store' and old.plus_source is distinct from 'store'
     and exists (select 1 from public.members m where m.household_id = new.id and m.role = 'admin' and public.analytics_ok(m.user_id)) then
    perform public.analytics_event('plus_converted', new.id);
  end if;
  return new;
end $$;
create trigger analytics_plus_converted after update of plus_source on public.households
  for each row execute function public.analytics_plus_converted();

-- Nordstern: wöchentlich aktive Haushalte mit mindestens zwei Erwachsenen, die abhaken
create view analytics.north_star as
  select week_start, count(*) as active_households
  from (
    select week_start, household_aid
    from analytics.weekly_completions
    where adult and completions > 0
    group by week_start, household_aid
    having count(distinct member_aid) >= 2
  ) x
  group by week_start
  order by week_start;

-- In-App-Frage nach 4 Wochen: einmal pro Person, überspringbar
alter table public.profiles add column survey_less_arguments_at timestamptz;

create function public.survey_due() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.user_id = auth.uid() and m.created_at <= now() - interval '28 days'
  ) and not exists (
    select 1 from public.profiles p where p.user_id = auth.uid() and p.survey_less_arguments_at is not null
  )
$$;

create function public.answer_survey(p_score int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_h uuid;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet.' using errcode = '42501'; end if;
  if p_score is not null and p_score not between 1 and 5 then
    raise exception 'Bitte 1 bis 5 wählen.' using errcode = '22023';
  end if;
  insert into public.profiles (user_id, survey_less_arguments_at) values (auth.uid(), now())
  on conflict (user_id) do update set survey_less_arguments_at = coalesce(public.profiles.survey_less_arguments_at, now());
  if p_score is not null then
    select analytics.hid(m.household_id) into v_h from public.members m
    where m.user_id = auth.uid() order by m.created_at limit 1;
    if v_h is not null then
      insert into analytics.survey_answers (question, household_aid, score) values ('less_arguments', v_h, p_score);
    end if;
  end if;
end $$;
revoke execute on function public.survey_due(), public.answer_survey(int) from public, anon;
grant execute on function public.survey_due(), public.answer_survey(int) to authenticated;

-- Feedback-Knopf: landet beim Team (Dashboard). Mit Konto verknüpft, damit das Team nachfragen kann.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  message text not null check (char_length(btrim(message)) between 1 and 4000),
  screenshot_path text check (char_length(screenshot_path) <= 300),
  platform text check (platform in ('ios', 'android', 'web')),
  app_version text check (char_length(app_version) <= 40),
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
create policy feedback_insert on public.feedback for insert to authenticated
  with check (user_id = auth.uid() and (screenshot_path is null or screenshot_path like auth.uid()::text || '/%'));
revoke all on public.feedback from anon, authenticated;
grant insert (message, screenshot_path, platform, app_version) on public.feedback to authenticated;

do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('feedback', 'feedback', false, 10000000, array['image/jpeg', 'image/png', 'image/heic', 'image/webp'])
    on conflict (id) do nothing;
    execute $p$
      create policy feedback_upload on storage.objects for insert to authenticated
      with check (bucket_id = 'feedback' and (storage.foldername(name))[1] = auth.uid()::text)
    $p$;
  end if;
end $$;
