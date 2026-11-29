-- =====================================================================
-- GIKI Padel — Migration 2: Row Level Security
--
-- RLS is enabled on all three tables. Every table has one explicitly
-- named policy for each of SELECT, INSERT, UPDATE and DELETE (12 total).
-- Operations that are intentionally forbidden still get a policy, written
-- as using (false) / with check (false), so the intent is documented.
--
-- Roles (Supabase built-ins, NOT app roles):
--   anon          = request with no logged-in user
--   authenticated = any logged-in user (all players are equal)
-- Allowed operations target `authenticated` only, so `anon` falls back to
-- PostgreSQL's default deny for those operations.
--
-- (select auth.uid()) is wrapped in a sub-select so Postgres evaluates it
-- once per query instead of once per row (Supabase performance guidance).
-- =====================================================================

alter table public.users    enable row level security;
alter table public.courts   enable row level security;
alter table public.bookings enable row level security;

-- ---------------------------------------------------------------------
-- Column-level privileges (defence in depth, on top of RLS)
-- RLS decides WHICH ROWS you may touch; column grants decide WHICH
-- COLUMNS you may change. Together they stop a user from editing their
-- email/id, or from changing anything on a booking except its status.
-- ---------------------------------------------------------------------
revoke update on public.users    from anon, authenticated;
revoke update on public.bookings from anon, authenticated;
revoke update on public.courts   from anon, authenticated;

grant update (full_name, phone, skill_level) on public.users to authenticated;
grant update (status) on public.bookings to authenticated;   -- cancelled_at is set by a trigger

-- =====================================================================
-- users
-- =====================================================================

-- Purpose: you can read only your own profile. Other players' names,
-- emails and phone numbers are private.
create policy users_select_own
  on public.users for select
  to authenticated
  using ((select auth.uid()) = id);

-- Purpose: profiles are created automatically by the sign-up trigger.
-- This policy only allows a logged-in user to create THEIR OWN row
-- (e.g. a recovery path), never a row for someone else.
create policy users_insert_own
  on public.users for insert
  to authenticated
  with check ((select auth.uid()) = id);

-- Purpose: you can edit only your own profile, and the row must still be
-- yours afterwards. Column grants limit edits to full_name, phone and
-- skill_level, so id and email cannot be changed.
create policy users_update_own
  on public.users for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Purpose: INTENTIONALLY DENIED. A profile disappears only when its
-- Supabase Auth account is deleted (ON DELETE CASCADE), so a profile can
-- never be orphaned or removed directly through the API.
create policy users_delete_denied
  on public.users for delete
  to anon, authenticated
  using (false);

-- =====================================================================
-- courts
-- =====================================================================

-- Purpose: anyone (even before logging in) can browse the active courts,
-- e.g. on the landing page. Inactive courts are hidden.
create policy courts_select_active
  on public.courts for select
  to anon, authenticated
  using (is_active);

-- Purpose: INTENTIONALLY DENIED. There are no admin roles, so no user
-- can create courts. Courts are managed only through SQL migrations.
create policy courts_insert_denied
  on public.courts for insert
  to anon, authenticated
  with check (false);

-- Purpose: INTENTIONALLY DENIED. No user can rename a court, change its
-- hours or deactivate it.
create policy courts_update_denied
  on public.courts for update
  to anon, authenticated
  using (false)
  with check (false);

-- Purpose: INTENTIONALLY DENIED. No user can delete a court (which would
-- also wipe out its bookings' history).
create policy courts_delete_denied
  on public.courts for delete
  to anon, authenticated
  using (false);

-- =====================================================================
-- bookings
-- =====================================================================

-- Purpose: you see only your own bookings. To show which slots are taken
-- on a court, the app calls get_booked_slots(), which returns start and
-- end times only, never who booked them.
create policy bookings_select_own
  on public.bookings for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Purpose: you can create bookings only for yourself, and only as
-- 'confirmed'. All other rules (future slot, opening hours, 60-minute
-- slots, 7-day window, 2 hours/day, no overlap) are enforced by the
-- validation trigger and the exclusion constraints.
create policy bookings_insert_own
  on public.bookings for insert
  to authenticated
  with check ((select auth.uid()) = user_id and status = 'confirmed');

-- Purpose: the ONLY allowed update is cancelling your own upcoming,
-- still-confirmed booking. USING picks which rows you may target;
-- WITH CHECK says the result must be a cancelled booking that is still
-- yours. You cannot re-confirm, reassign or edit a booking. Column
-- grants + the guard trigger also block every other column.
create policy bookings_update_cancel_own
  on public.bookings for update
  to authenticated
  using ((select auth.uid()) = user_id and status = 'confirmed' and start_time > now())
  with check ((select auth.uid()) = user_id and status = 'cancelled');

-- Purpose: INTENTIONALLY DENIED. Bookings are never hard-deleted. This
-- keeps history and stops anyone dodging the 2-hours-per-day limit by
-- deleting rows. Cancelling is the way to free a slot.
create policy bookings_delete_denied
  on public.bookings for delete
  to anon, authenticated
  using (false);
