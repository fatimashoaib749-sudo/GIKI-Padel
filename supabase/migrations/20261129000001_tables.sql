-- =====================================================================
-- GIKI Padel — Migration 1: tables and constraints
-- Exactly three tables: public.users, public.courts, public.bookings.
-- Every account is the same type: there is no role column anywhere.
-- =====================================================================

-- btree_gist lets one GiST index combine "same court" (=) with
-- "time ranges overlap" (&&). That powers the exclusion constraints
-- that make double booking impossible at the database level.
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- users: one row per Supabase Auth account (auth.users)
-- ---------------------------------------------------------------------
create table public.users (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null
              constraint users_full_name_length check (char_length(btrim(full_name)) between 2 and 80),
  email       text not null unique
              constraint users_email_format check (position('@' in email) > 1),
  phone       text
              constraint users_phone_format check (phone is null or phone ~ '^\+?[0-9][0-9 -]{6,19}$'),
  skill_level text not null default 'beginner'
              constraint users_skill_level_valid check (skill_level in ('beginner', 'intermediate', 'advanced')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.users is
  'Player profiles, 1:1 with auth.users. Every user has the same account type (no roles).';

-- ---------------------------------------------------------------------
-- courts: the bookable padel courts (seeded by migration, read-only to users)
-- ---------------------------------------------------------------------
create table public.courts (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique
               constraint courts_name_length check (char_length(btrim(name)) between 1 and 50),
  description  text
               constraint courts_description_length check (char_length(description) <= 300),
  surface      text not null default 'outdoor'
               constraint courts_surface_valid check (surface in ('indoor', 'outdoor')),
  image_url    text,
  open_time    time not null default '07:00',
  close_time   time not null default '23:00',
  slot_minutes integer not null default 60
               constraint courts_slot_minutes_range check (slot_minutes between 15 and 240),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  constraint courts_hours_order check (close_time > open_time)
);

comment on table public.courts is
  'Padel courts. Opening hours are local Asia/Karachi wall-clock times.';

-- ---------------------------------------------------------------------
-- bookings: a user reserving one court for one time slot
-- ---------------------------------------------------------------------
create table public.bookings (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid()
               references public.users (id) on delete cascade,
  court_id     uuid not null
               references public.courts (id) on delete restrict,
  start_time   timestamptz not null,
  end_time     timestamptz not null,
  players      smallint not null default 4
               constraint bookings_players_range check (players between 2 and 4),
  notes        text
               constraint bookings_notes_length check (char_length(notes) <= 200),
  status       text not null default 'confirmed'
               constraint bookings_status_valid check (status in ('confirmed', 'cancelled')),
  created_at   timestamptz not null default now(),
  cancelled_at timestamptz,

  constraint bookings_time_order check (end_time > start_time),

  -- cancelled_at is filled exactly when (and only when) a booking is cancelled
  constraint bookings_cancel_consistency
    check ((status = 'cancelled') = (cancelled_at is not null)),

  -- NO DOUBLE BOOKING: two confirmed bookings on the same court can never
  -- overlap in time. '[)' means the end is exclusive, so 10:00-11:00 and
  -- 11:00-12:00 are allowed back to back. Cancelled rows are ignored.
  constraint bookings_no_court_overlap
    exclude using gist (court_id with =, tstzrange(start_time, end_time, '[)') with &&)
    where (status = 'confirmed'),

  -- A player cannot be on two courts at the same time.
  constraint bookings_no_user_overlap
    exclude using gist (user_id with =, tstzrange(start_time, end_time, '[)') with &&)
    where (status = 'confirmed')
);

create index bookings_user_start_idx  on public.bookings (user_id, start_time);
create index bookings_court_start_idx on public.bookings (court_id, start_time);

comment on table public.bookings is
  'Court reservations. Never hard-deleted: cancelling sets status = cancelled.';
