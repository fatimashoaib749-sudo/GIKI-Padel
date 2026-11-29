# Database test results

Run: 2026-11-29T16:48:49.687Z · PostgreSQL 18.6 · PKT today 2026-11-29

**92/92 passed, 0 failed**


## 1. Schema

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | Exactly three tables exist in public: users, courts, bookings | bookings,courts,users |
| ✅ PASS | RLS is enabled on every table | users=on, courts=on, bookings=on |
| ✅ PASS | Each table has exactly one explicit policy per CRUD operation (12 total) | bookings.DELETE, bookings.INSERT, bookings.SELECT, bookings.UPDATE, courts.DELETE, courts.INSERT, courts.SELECT, courts.UPDATE, users.DELETE, users.INSERT, users.SELECT, users.UPDATE |
| ✅ PASS | No role / admin columns exist (single account type) |  |
| ✅ PASS | Internal trigger functions are not callable by app users | rejected (42501): permission denied for schema private |

## 2. Sign-up trigger (auth.users -> public.users)

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | Sign-up creates a profile from the sign-up metadata | Ali Khan <ali@giki.edu.pk> intermediate |
| ✅ PASS | Bad metadata never breaks sign-up (safe defaults applied) | {"full_name":"Player","skill_level":"beginner","phone":null} |
| ✅ PASS | Changing email in Auth syncs to public.users | d.new@giki.edu.pk |

## 3. users table — RLS

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | A logged-in user sees only their own profile | 1 row (own) |
| ✅ PASS | A user cannot read another user's profile by id | 0 rows |
| ✅ PASS | Anonymous visitors cannot read any profile | permission denied |
| ✅ PASS | A user can update their own name/phone/skill; updated_at refreshes | 1 row updated |
| ✅ PASS | A user cannot update another user's profile | 0 rows updated, unchanged |
| ✅ PASS | A user cannot change their own email (column privilege) | rejected (42501): permission denied for table users |
| ✅ PASS | A user cannot change their own id or created_at | rejected (42501): permission denied for table users |
| ✅ PASS | Anonymous visitors cannot update profiles | rejected (42501) |
| ✅ PASS | Profiles cannot be deleted through the API (own or others) | all 3 attempts blocked (permission denied, permission denied, permission denied), profiles intact |
| ✅ PASS | A user cannot create a profile for someone else | rejected (42501): new row violates row-level security policy for table "users" |
| ✅ PASS | Profile fallback insert: own row only, email forced from Auth | stored email = e@giki.edu.pk |

## 4. courts table — RLS (authenticated and unauthenticated)

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | Anonymous visitors can list active courts | Court 1 |
| ✅ PASS | Logged-in users can list active courts | Court 1 |
| ✅ PASS | Deactivated Court 2 is hidden from everyone | 0 rows for anon and authenticated |
| ✅ PASS | anon: cannot create a court | rejected (42501): permission denied for table courts |
| ✅ PASS | anon: cannot update a court | rejected (42501) |
| ✅ PASS | anon: cannot delete a court | blocked (permission denied), court intact |
| ✅ PASS | authenticated: cannot create a court | rejected (42501): permission denied for table courts |
| ✅ PASS | authenticated: cannot update a court | rejected (42501) |
| ✅ PASS | authenticated: cannot delete a court | blocked (permission denied), court intact |

## 4b. Real-world rules: one court, Mon–Fri, Rs. 3,000

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | Court 1 is the only active court; Court 2 still exists (deactivated, not deleted) | Court 1 active · Court 2 inactive |
| ✅ PASS | Court 1: Mon–Fri, 07:00–23:00, 60-min slots, Rs. 3,000 per slot | {"open_days":[1,2,3,4,5],"open_time":"07:00:00","close_time":"23:00:00","slot_minutes":60,"price_per_slot_pkr":3000} |
| ✅ PASS | Price and open days are readable by the app (anon + authenticated) | Rs. 3,000 and Mon–Fri visible to both |
| ✅ PASS | Deactivated Court 2 cannot be booked | rejected (23514 COURT_UNAVAILABLE): This court is not available for booking. |
| ✅ PASS | Saturday booking is rejected by the database | 2026-12-05T07:00:00+05:00: rejected (23514 CLOSED_DAY): The court is closed on Saturdays. It is open on: Monday, Tuesday, Wednesday, Thursday, Friday. |
| ✅ PASS | Sunday booking is rejected by the database | 2026-11-29T22:00:00+05:00: rejected (23514 CLOSED_DAY): The court is closed on Sundays. It is open on: Monday, Tuesday, Wednesday, Thursday, Friday. |
| ✅ PASS | Weekend rule holds even for privileged roles (enforced by trigger) | rejected (23514 CLOSED_DAY): The court is closed on Saturdays. It is open on: Monday, Tuesday, Wednesday, Thursday, Friday. |
| ✅ PASS | Every weekday (Mon–Fri) inside the window accepts a booking | booked 20:00 on Mon, Tue, Wed, Thu, Fri |
| ✅ PASS | Opening hours: 07:00 first slot and 22:00 last slot are accepted | 2026-11-30T07:00:00+05:00 and 2026-12-01T22:00:00+05:00 |
| ✅ PASS | Migration 5 is non-destructive and safe to re-run | 8 bookings before and after re-run, Court 2 history kept, 3 tables |

## 5. bookings — creating (rules enforced in the database)

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | A user can book a valid future slot; end_time and user_id filled by the server | Court 1, 2026-11-30T10:00:00+05:00 (60 min) |
| ✅ PASS | Double booking the same court + slot is rejected | rejected (23P01): conflicting key value violates exclusion constraint "bookings_no_court_overlap" |
| ✅ PASS | Same slot on a different court is allowed | Court 2, 2026-11-30T10:00:00+05:00 |
| ✅ PASS | A user cannot be on two courts at the same time | rejected (23P01): conflicting key value violates exclusion constraint "bookings_no_user_overlap" |
| ✅ PASS | Overlap is blocked by the constraint itself, even with triggers off | rejected (23P01): conflicting key value violates exclusion constraint "bookings_no_court_overlap" |
| ✅ PASS | Back-to-back slots (10:00-11:00 then 11:00-12:00) are allowed | ok |
| ✅ PASS | Past slots are rejected | rejected (23514 IN_PAST): You cannot book a slot in the past. |
| ✅ PASS | Slots more than 7 days ahead are rejected | rejected (23514 BEYOND_WINDOW): You can only book up to 7 days in advance. |
| ✅ PASS | Last weekday inside the window is accepted | 2026-12-04T08:00:00+05:00 |
| ✅ PASS | Before opening (06:00 PKT) is rejected | rejected (23514 OUTSIDE_HOURS): The court is open from 07:00 to 23:00 (Pakistan time). |
| ✅ PASS | Starting at closing time (23:00 PKT) is rejected | rejected (23514 OUTSIDE_HOURS): The court is open from 07:00 to 23:00 (Pakistan time). |
| ✅ PASS | Last slot of the day (22:00-23:00 PKT) is accepted | 2026-12-01T22:00:00+05:00 |
| ✅ PASS | Off-grid start time (10:30) is rejected | rejected (23514 NOT_ON_GRID): Bookings must start on a 60 minute slot boundary. |
| ✅ PASS | Non-60-minute duration is rejected | rejected (23514 INVALID_DURATION): Bookings must be exactly 60 minutes long. |
| ✅ PASS | Inactive court cannot be booked (Court 2) | rejected (23514 COURT_UNAVAILABLE): This court is not available for booking. |
| ✅ PASS | Booking for another user is rejected | rejected (42501 NOT_OWNER): You can only create bookings for yourself. |
| ✅ PASS | Can't insert a booking as already 'cancelled' or with cancelled_at | rejected (23514 INVALID_STATUS): New bookings must be confirmed. |
| ✅ PASS | players must be 2-4 and notes at most 200 characters | rejected (23514): new row for relation "bookings" violates check constraint "bookings_notes_length" |
| ✅ PASS | Anonymous visitors cannot create bookings | rejected (42501): permission denied for table bookings |
| ✅ PASS | Daily limit: 2nd hour on the same day is accepted | A now has 120 min on 2026-11-30 |
| ✅ PASS | Daily limit: 3rd hour on the same Karachi day is rejected | rejected (23514 DAILY_LIMIT): You can book at most 2 hours per day. You already have 120 minutes booked that day. |
| ✅ PASS | Daily limit is per day: same user can book on another day | 2026-12-02T15:00:00+05:00 |

## 6. bookings — reading and get_booked_slots()

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | A user sees only their own bookings | 6 rows, all own |
| ✅ PASS | A user cannot read another user's booking by id | 0 rows |
| ✅ PASS | Anonymous visitors cannot read any bookings | permission denied |
| ✅ PASS | get_booked_slots returns ONLY start_time and end_time (no user data) | columns=[start_time,end_time], 5 taken slots, no ids |
| ✅ PASS | get_booked_slots uses exact Asia/Karachi day boundaries | PKT day 2026-12-04: 2 slots (00:00, 23:00). Naive UTC-day filter would give 2 different rows |
| ✅ PASS | get_booked_slots is denied to anonymous visitors | rejected (42501): permission denied for function get_booked_slots |
| ✅ PASS | get_booked_slots is SECURITY DEFINER with a pinned empty search_path | {"prosecdef":true,"proconfig":["search_path=\"\""]} |

## 7. bookings — cancelling (only status/cancelled_at may change)

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | A user can cancel their own upcoming booking; cancelled_at set by server | cancelled_at = 2026-11-29T16:48:48.957Z |
| ✅ PASS | get_booked_slots no longer lists the cancelled slot | slot freed |
| ✅ PASS | A freed slot can be booked by someone else | B booked Court 1 at 12:00 |
| ✅ PASS | Cancelled bookings do not count toward the daily limit | A booked a new 2nd hour on the same day |
| ✅ PASS | Owner cannot change start_time on their booking | rejected (42501): permission denied for table bookings |
| ✅ PASS | Owner cannot change end_time on their booking | rejected (42501): permission denied for table bookings |
| ✅ PASS | Owner cannot change court_id on their booking | rejected (42501): permission denied for table bookings |
| ✅ PASS | Owner cannot change user_id on their booking | rejected (42501): permission denied for table bookings |
| ✅ PASS | Owner cannot change players on their booking | rejected (42501): permission denied for table bookings |
| ✅ PASS | Owner cannot change notes on their booking | rejected (42501): permission denied for table bookings |
| ✅ PASS | Owner cannot change created_at on their booking | rejected (42501): permission denied for table bookings |
| ✅ PASS | Owner cannot change cancelled_at on their booking | rejected (42501): permission denied for table bookings |
| ✅ PASS | Owner cannot change another field while cancelling (status + start_time) | rejected (42501): permission denied for table bookings |
| ✅ PASS | Database-level guard: even a privileged role cannot edit booking fields | rejected (42501 IMMUTABLE_FIELDS): Only a booking's status can be changed (to cancel it). |
| ✅ PASS | Database-level guard: privileged cancel still gets a server cancelled_at | cancelled_at overwritten with now() |
| ✅ PASS | A user cannot cancel another user's booking | 0 rows updated, still confirmed |
| ✅ PASS | A cancelled booking cannot be re-confirmed | 0 rows updated |
| ✅ PASS | Setting status to anything other than 'cancelled' is rejected | rejected (23514 INVALID_TRANSITION): A booking can only be changed from confirmed to cancelled. |
| ✅ PASS | A booking that has already started cannot be cancelled | user: 0 rows; privileged: rejected (23514 ALREADY_STARTED): You cannot cancel a booking that has already started. |
| ✅ PASS | Anonymous visitors cannot cancel bookings | rejected (42501) |

## 8. bookings — deleting

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | Bookings cannot be deleted (own, others, anonymous) | all 3 attempts blocked (permission denied, permission denied, permission denied), booking intact |
| ✅ PASS | TRUNCATE (which ignores RLS) is refused for anon and authenticated | permission denied on all 3 tables for both roles |

## 9. Concurrency (real parallel transactions)

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | Two users racing for the same slot: exactly one wins | second request waited, then failed with 23P01 |
| ✅ PASS | One user firing 3 parallel bookings on one day: only 2 succeed (daily limit) | outcomes: ok, ok, DAILY_LIMIT |

## 10. Account deletion

| Result | Test | Detail |
|---|---|---|
| ✅ PASS | Deleting an Auth account removes the profile and its bookings (cascade) | profile + bookings removed |
