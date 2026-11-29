-- =====================================================================
-- GIKI Padel — Migration 5: real-world schedule, price and single court
--
--   * GIKI has ONE padel court (Court 1). Court 2 is DEACTIVATED, not
--     deleted, so its historical bookings stay intact.
--   * Open Monday–Friday only, 07:00–23:00 Pakistan time, 60-minute slots.
--     Saturday and Sunday are closed. Enforced by the booking trigger.
--   * Every 60-minute slot costs PKR 3,000 (display only; no payments).
--
-- Non-destructive: adds two columns with defaults, updates court settings,
-- and replaces one trigger function. No rows are deleted, no bookings are
-- modified, the table count stays at three, all RLS policies are unchanged.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. New court settings (columns on the existing courts table)
-- ---------------------------------------------------------------------
alter table public.courts
  add column if not exists price_per_slot_pkr integer not null default 3000
    constraint courts_price_non_negative check (price_per_slot_pkr >= 0),
  add column if not exists open_days smallint[] not null default '{1,2,3,4,5}'
    constraint courts_open_days_valid
      check (cardinality(open_days) between 1 and 7 and open_days <@ '{1,2,3,4,5,6,7}'::smallint[]);

comment on column public.courts.price_per_slot_pkr is 'Price of one slot (slot_minutes long) in Pakistani rupees. Display only.';
comment on column public.courts.open_days is 'ISO weekdays the court opens (1 = Monday … 7 = Sunday). Default Monday–Friday.';

-- ---------------------------------------------------------------------
-- 2. Court data: Court 1 is the only bookable court
-- ---------------------------------------------------------------------
update public.courts
   set open_time = '07:00', close_time = '23:00', slot_minutes = 60,
       open_days = '{1,2,3,4,5}', price_per_slot_pkr = 3000, is_active = true
 where name = 'Court 1';

-- Deactivate (never delete) Court 2. Its booking history is preserved and
-- the RLS policy courts_select_active hides it from the app automatically.
update public.courts set is_active = false where name = 'Court 2';

-- ---------------------------------------------------------------------
-- 3. Booking validation: add the open-days (weekday) rule
--    Identical to migration 3 except for the new CLOSED_DAY check.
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
  v_open_names   text;
  c_tz constant  text := 'Asia/Karachi';
  c_daily_limit  constant integer := 120;   -- minutes per user per day
  c_window       constant interval := interval '7 days';
  c_day_names    constant text[] := array['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
begin
  if new.user_id is null then
    raise exception 'You must be signed in to book a court.'
      using errcode = '42501', hint = 'AUTH_REQUIRED';
  end if;

  -- Ownership first, so error messages never reveal anything about others.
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

  v_local_start := new.start_time at time zone c_tz;
  v_local_end   := new.end_time   at time zone c_tz;

  -- NEW: weekday rule (ISO day of week in Pakistan time; 6 = Sat, 7 = Sun)
  if not (extract(isodow from v_local_start)::smallint = any (v_court.open_days)) then
    select string_agg(c_day_names[d], ', ' order by d) into v_open_names from unnest(v_court.open_days) d;
    raise exception 'The court is closed on %s. It is open on: %.',
      c_day_names[extract(isodow from v_local_start)::int], v_open_names
      using errcode = '23514', hint = 'CLOSED_DAY';
  end if;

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

  -- Daily limit per Karachi calendar day; the advisory lock makes it race-safe.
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

-- Keep trigger functions uncallable by API roles (replacing a function keeps
-- its grants, but restate it explicitly for clarity).
revoke execute on function private.bookings_before_insert() from public, anon, authenticated;
