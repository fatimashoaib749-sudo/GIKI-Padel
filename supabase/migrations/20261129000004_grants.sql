-- =====================================================================
-- GIKI Padel — Migration 4: explicit table privileges (least privilege)
--
-- Newer Supabase projects no longer give the API roles full access to new
-- tables automatically. For tables created by `postgres` this project's
-- defaults grant anon/authenticated only DELETE, TRUNCATE, REFERENCES and
-- TRIGGER, and no SELECT/INSERT/UPDATE.
--
-- So we start from zero and grant exactly what the app needs. Two layers:
--   1. GRANTs (this file) decide which OPERATIONS/COLUMNS a role may use.
--   2. RLS policies (migration 2) decide which ROWS those operations touch.
-- Anything not granted here is refused before RLS is even consulted.
-- TRUNCATE is revoked too, because TRUNCATE ignores RLS.
-- =====================================================================

revoke all on table public.users, public.courts, public.bookings from anon, authenticated;

-- courts: read-only catalogue, visible before login (RLS: active courts only)
grant select on table public.courts to anon, authenticated;

-- users: read/create own profile (RLS: own row), edit only these columns
grant select, insert on table public.users to authenticated;
grant update (full_name, phone, skill_level) on table public.users to authenticated;

-- bookings: read/create own bookings (RLS: own rows), cancel = update status only
grant select, insert on table public.bookings to authenticated;
grant update (status) on table public.bookings to authenticated;

-- service_role (server-side only, never in the frontend) keeps full access.
grant all on table public.users, public.courts, public.bookings to service_role;
