-- =====================================================================
-- GIKI Padel — Migration 3: functions and triggers
--
-- Internal trigger functions live in a `private` schema, which Supabase
-- does not expose through its REST API, so they cannot be called directly.
-- Every SECURITY DEFINER function pins search_path = '' and uses fully
-- qualified names, which prevents search_path hijacking.
--
-- Business rules (club time zone: Asia/Karachi, UTC+5, no daylight saving):
--   * slots are exactly courts.slot_minutes long (60) and start on the grid
--   * a slot must be inside the court's opening hours (07:00-23:00)
--   * a slot must start in the future and within the next 7 days
--   * a user may hold at most 120 confirmed minutes per Karachi calendar day
--   * a booking may only be cancelled, only before it starts, and nothing
--     except status / cancelled_at may ever change
-- =====================================================================

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- 1. Sign-up: create the public.users profile for every new auth user
-- ---------------------------------------------------------------------
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name  text := btrim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_phone text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'phone', '')), '');
  v_skill text := lower(btrim(coalesce(new.raw_user_meta_data ->> 'skill_level', '')));
begin
  -- Sign-up must never fail because of bad optional metadata: sanitise it.
  if char_length(v_name) < 2 then
    v_name := split_part(new.email, '@', 1);
  end if;
  if char_length(v_name) < 2 then
    v_name := 'Player';
  end if;
  v_name := left(v_name, 80);

  if v_phone is not null and v_phone !~ '^\+?[0-9][0-9 -]{6,19}$' then
    v_phone := null;
  end if;

  if v_skill not in ('beginner', 'intermediate', 'advanced') then
    v_skill := 'beginner';
  end if;

  insert into public.users (id, full_name, email, phone, skill_level)
  values (new.id, v_name, new.email, v_phone, v_skill)
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- Keep public.users.email in sync when a user changes their email in Auth.
create or replace function private.handle_auth_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.users set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.handle_auth_user_email_change();

-- ---------------------------------------------------------------------
-- 2. users: server-controlled columns (email, timestamps)
-- ---------------------------------------------------------------------
create or replace function private.users_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- The email always comes from Supabase Auth, never from the client.
    select au.email into new.email from auth.users au where au.id = new.id;
    new.created_at := now();
    new.updated_at := now();
  else
    new.id         := old.id;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create trigger users_before_write
  before insert or update on public.users
  for each row execute function private.users_before_write();

-- ---------------------------------------------------------------------
-- 3. bookings INSERT: validate every business rule
-- ---------------------------------------------------------------------
create or replace function private.bookings_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_court        public.courts%rowtype;
  v_caller       uuid := auth.uid();
  v_local_start  timestamp;
  v_local_end    timestamp;
  v_day_start    timestamptz;
  v_day_end      timestamptz;
  v_used_minutes numeric;
  v_new_minutes  numeric;
  c_tz constant  text := 'Asia/Karachi';
  c_daily_limit  constant integer := 120;   -- minutes per user per day
  c_window       constant interval := interval '7 days';
begin
  if new.user_id is null then
    raise exception 'You must be signed in to book a court.'
      using errcode = '42501', hint = 'AUTH_REQUIRED';
  end if;

  -- Check ownership before anything else, so a user can never learn
  -- anything about another user's bookings from the error messages below.
  -- (Privileged server roles have no auth.uid() and skip this check.)
  if v_caller is not null and new.user_id <> v_caller then
    raise exception 'You can only create bookings for yourself.'
      using errcode = '42501', hint = 'NOT_OWNER';
  end if;

  if new.status is distinct from 'confirmed' or new.cancelled_at is not null then
    raise exception 'New bookings must be confirmed.'
      using errcode = '23514', hint = 'INVALID_STATUS';
  end if;

  new.created_at := now();

  select * into v_court from public.courts where id = new.court_id;
  if not found or not v_court.is_active then
    raise exception 'This court is not available for booking.'
      using errcode = '23514', hint = 'COURT_UNAVAILABLE';
  end if;

  if new.start_time is null then
    raise exception 'A start time is required.'
      using errcode = '23514', hint = 'START_REQUIRED';
  end if;

  -- The client may omit end_time; it is derived from the court's slot length.
  if new.end_time is null then
    new.end_time := new.start_time + make_interval(mins => v_court.slot_minutes);
  end if;

  if new.end_time - new.start_time <> make_interval(mins => v_court.slot_minutes) then
    raise exception 'Bookings must be exactly % minutes long.', v_court.slot_minutes
      using errcode = '23514', hint = 'INVALID_DURATION';
  end if;

  if new.start_time <= now() then
    raise exception 'You cannot book a slot in the past.'
      using errcode = '23514', hint = 'IN_PAST';
  end if;

  if new.start_time > now() + c_window then
    raise exception 'You can only book up to 7 days in advance.'
      using errcode = '23514', hint = 'BEYOND_WINDOW';
  end if;

  -- Convert to Karachi wall-clock time for hours / grid / day checks.
  v_local_start := new.start_time at time zone c_tz;
  v_local_end   := new.end_time   at time zone c_tz;

  if v_local_start::time < v_court.open_time
     or v_local_end::date <> v_local_start::date
     or v_local_end::time > v_court.close_time then
    raise exception 'The court is open from % to % (Pakistan time).',
      to_char(v_court.open_time, 'HH24:MI'), to_char(v_court.close_time, 'HH24:MI')
      using errcode = '23514', hint = 'OUTSIDE_HOURS';
  end if;

  if mod(extract(epoch from (v_local_start::time - v_court.open_time)),
         v_court.slot_minutes * 60) <> 0 then
    raise exception 'Bookings must start on a % minute slot boundary.', v_court.slot_minutes
      using errcode = '23514', hint = 'NOT_ON_GRID';
  end if;

  -- Daily limit, per Karachi calendar day.
  -- The advisory lock serialises concurrent bookings by the same user for
  -- the same day, so parallel requests cannot sneak past the limit.
  perform pg_advisory_xact_lock(
    hashtextextended(new.user_id::text || ':' || v_local_start::date::text, 0));

  v_day_start := (v_local_start::date)::timestamp at time zone c_tz;
  v_day_end   := (v_local_start::date + 1)::timestamp at time zone c_tz;

  select coalesce(sum(extract(epoch from (b.end_time - b.start_time)) / 60), 0)
    into v_used_minutes
    from public.bookings b
   where b.user_id = new.user_id
     and b.status = 'confirmed'
     and b.start_time >= v_day_start
     and b.start_time <  v_day_end;

  v_new_minutes := extract(epoch from (new.end_time - new.start_time)) / 60;

  if v_used_minutes + v_new_minutes > c_daily_limit then
    raise exception 'You can book at most 2 hours per day. You already have % minutes booked that day.',
      v_used_minutes::integer
      using errcode = '23514', hint = 'DAILY_LIMIT';
  end if;

  return new;
end;
$$;

create trigger bookings_before_insert
  before insert on public.bookings
  for each row execute function private.bookings_before_insert();

-- ---------------------------------------------------------------------
-- 4. bookings UPDATE: only cancellation, only status/cancelled_at change
--    This runs for EVERY role (including dashboard/service role), so the
--    rule holds at the database level, not just through the API.
-- ---------------------------------------------------------------------
create or replace function private.bookings_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id         is distinct from old.id
  or new.user_id    is distinct from old.user_id
  or new.court_id   is distinct from old.court_id
  or new.start_time is distinct from old.start_time
  or new.end_time   is distinct from old.end_time
  or new.players    is distinct from old.players
  or new.notes      is distinct from old.notes
  or new.created_at is distinct from old.created_at then
    raise exception 'Only a booking''s status can be changed (to cancel it).'
      using errcode = '42501', hint = 'IMMUTABLE_FIELDS';
  end if;

  if old.status <> 'confirmed' or new.status <> 'cancelled' then
    raise exception 'A booking can only be changed from confirmed to cancelled.'
      using errcode = '23514', hint = 'INVALID_TRANSITION';
  end if;

  if old.start_time <= now() then
    raise exception 'You cannot cancel a booking that has already started.'
      using errcode = '23514', hint = 'ALREADY_STARTED';
  end if;

  -- The server, not the client, records when the cancellation happened.
  new.cancelled_at := now();
  return new;
end;
$$;

create trigger bookings_before_update
  before update on public.bookings
  for each row execute function private.bookings_before_update();

-- ---------------------------------------------------------------------
-- 5. get_booked_slots: public availability without personal data
--
-- Returns ONLY (start_time, end_time) of confirmed bookings on one court
-- that overlap one Karachi calendar day: [day 00:00 PKT, next day 00:00 PKT).
-- SECURITY DEFINER lets it see other users' bookings, but the column list
-- is fixed, so user_id / notes / players / ids can never leak.
-- ---------------------------------------------------------------------
create or replace function public.get_booked_slots(p_court_id uuid, p_day date)
returns table (start_time timestamptz, end_time timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.start_time, b.end_time
    from public.bookings b
   where b.court_id = p_court_id
     and b.status = 'confirmed'
     and b.start_time < ((p_day + 1)::timestamp at time zone 'Asia/Karachi')
     and b.end_time   > ( p_day::timestamp      at time zone 'Asia/Karachi')
   order by b.start_time;
$$;

comment on function public.get_booked_slots(uuid, date) is
  'Taken time ranges for one court on one Asia/Karachi calendar day. Returns no user information.';

-- Only logged-in users may call it (Supabase grants EXECUTE to anon by default).
revoke execute on function public.get_booked_slots(uuid, date) from public, anon;
grant  execute on function public.get_booked_slots(uuid, date) to authenticated;

-- Trigger functions must never be callable directly.
revoke execute on all functions in schema private from public, anon, authenticated;
