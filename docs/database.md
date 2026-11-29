# GIKI Padel — Database & Security

Three tables, Row Level Security on all of them, and every booking rule enforced
inside PostgreSQL, so the rules hold even if someone ignores the website and
calls the Supabase API directly.

## Tables

| Table | What it stores | Key rules |
|---|---|---|
| `users` | One profile per Supabase Auth account: name, email, phone, skill level | `id` = `auth.users.id`; deleted automatically when the account is deleted. No role column: every player is equal. |
| `courts` | The padel court(s): name, surface, open days (`open_days`, ISO 1–7, default Mon–Fri), hours (07:00–23:00), slot length (60 min), price (`price_per_slot_pkr`, 3000), `is_active` | Read-only for everyone; managed through migrations. Only Court 1 is active; Court 2 is deactivated, never deleted. |
| `bookings` | Who booked which court, from when to when, and whether it is confirmed or cancelled | Two exclusion constraints make overlapping bookings impossible; never deleted, only cancelled. |

Relationships: `users 1 ─ * bookings * ─ 1 courts`.

## Booking rules (enforced by the database)

| Rule | Where |
|---|---|
| No two confirmed bookings overlap on a court | `bookings_no_court_overlap` exclusion constraint |
| A player can't be on two courts at once | `bookings_no_user_overlap` exclusion constraint |
| Exactly 60 minutes, starting on the hour | `bookings_before_insert` trigger |
| Monday–Friday only (Saturday/Sunday closed), from `courts.open_days` | `bookings_before_insert` trigger (`CLOSED_DAY`) |
| Inactive courts (Court 2) cannot be booked | `bookings_before_insert` trigger (`COURT_UNAVAILABLE`) |
| Inside 07:00–23:00 Pakistan time | `bookings_before_insert` trigger |
| In the future, at most 7 days ahead | `bookings_before_insert` trigger |
| At most 2 hours per player per Karachi day (safe under parallel requests) | trigger + advisory lock |
| Cancelling is the only change; only before the start; only `status`/`cancelled_at` change | column grant + RLS + `bookings_before_update` trigger |

## RLS policies

`anon` = not logged in, `authenticated` = any logged-in player.

| Table | Operation | Policy | Who / what |
|---|---|---|---|
| users | SELECT | `users_select_own` | Only your own profile |
| users | INSERT | `users_insert_own` | Only a row for yourself (sign-up trigger normally does it) |
| users | UPDATE | `users_update_own` | Only your own row; only name, phone, skill level |
| users | DELETE | `users_delete_denied` | Nobody (account deletion cascades instead) |
| courts | SELECT | `courts_select_active` | Everyone, including logged-out visitors; active courts only (hides deactivated Court 2) |
| courts | INSERT | `courts_insert_denied` | Nobody (no admins) |
| courts | UPDATE | `courts_update_denied` | Nobody |
| courts | DELETE | `courts_delete_denied` | Nobody |
| bookings | SELECT | `bookings_select_own` | Only your own bookings |
| bookings | INSERT | `bookings_insert_own` | Only for yourself, only as `confirmed` |
| bookings | UPDATE | `bookings_update_cancel_own` | Only to cancel your own upcoming booking |
| bookings | DELETE | `bookings_delete_denied` | Nobody (history is kept) |

Taken slots are shown through `get_booked_slots(court_id, day)`, which returns only
`start_time` and `end_time` for one Asia/Karachi calendar day and is callable only by
logged-in users.

## Migrations

| File | What it does |
|---|---|
| `20261129000001_tables.sql` | 3 tables, constraints, exclusion constraints |
| `20261129000002_rls.sql` | RLS + 12 policies + column grants |
| `20261129000003_functions_triggers.sql` | sign-up trigger, booking validation/cancel guard, `get_booked_slots` |
| `20261129000004_grants.sql` | least-privilege table grants for anon/authenticated |
| `20261129000005_schedule_price_single_court.sql` | adds `price_per_slot_pkr` and `open_days` to courts, sets Court 1 to Mon–Fri 07:00–23:00 at Rs. 3,000, deactivates Court 2, adds the weekday rule to the booking trigger. Non-destructive and re-runnable. |

## Applying to Supabase

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push              # applies supabase/migrations in order
```

Then run `supabase/seed.sql` once in the Supabase SQL editor (or use `npx supabase db push --include-seed`). The seed never overwrites existing courts. Do **not** run
`supabase/tests/supabase_shim.sql` on Supabase; it only imitates Supabase locally.

## Running the tests locally

The test suite needs a local PostgreSQL 15+ that it can create a database on:

```bash
TEST_DATABASE_URL=postgres://postgres@localhost:5432/postgres npm run test:db
```

It builds a throwaway `giki_padel_test` database, loads the migrations, acts as
anonymous and logged-in users, and writes the results to `supabase/tests/RESULTS.md`.
