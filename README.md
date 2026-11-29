# GIKI Padel — Court Booking System

Book the GIKI padel court in seconds: live availability, a seven-day calendar,
instant confirmation and a Gemini-powered **Smart Slot Finder**.

**Court rules:** one court (Court 1) · Monday–Friday, 07:00–23:00 (PKT) · Saturday & Sunday closed ·
60-minute slots · **Rs. 3,000 per slot** (shown in the app; no online payments) · up to 2 hours per player per day · book up to 7 days ahead.
Built for **Microsoft Club GIKI · Code2Launch**.

**Stack:** React 19 + Vite + Tailwind CSS 4 · Supabase (Auth, Postgres + RLS, Edge Functions) · Google Gemini · Netlify

| Doc | What's inside |
|---|---|
| [docs/requirements.md](docs/requirements.md) | User roles, requirements, user journey, screen structure |
| [docs/database.md](docs/database.md) | Tables, constraints, every RLS policy explained |
| [supabase/tests/RESULTS.md](supabase/tests/RESULTS.md) | Latest database test report |

## Architecture

```
React SPA (Netlify)
  pages/components ──> src/lib/API.js  (the only file that talks to Supabase)
                         │
Supabase                 ▼
  Auth (email/password, persistent sessions)
  Postgres: users · courts · bookings      ← RLS on all 3 tables, 12 explicit policies,
            get_booked_slots() RPC            exclusion constraints + validation triggers
  Edge Function slot-finder ──> Gemini     ← GEMINI_API_KEY lives only in Supabase secrets
```

## Project structure

```
src/lib/API.js              all backend calls (auth, profile, courts, availability, bookings, AI)
src/lib/supabase.js         Supabase client (reads VITE_ env vars)
src/lib/time.js             Asia/Karachi time + open-day helpers
src/lib/pricing.js          Rs. 3,000 per slot, totals (+ pricing.test.mjs)
src/context/AuthContext.jsx session + profile state
src/pages/                  Landing, Login, Signup, Dashboard, Book, MyBookings, Finder, Profile
src/components/             AppShell, CourtCard, DateStrip, SlotGrid, BookingConfirmModal, SlotFinder, …
supabase/migrations/        tables · RLS · functions/triggers
supabase/seed.sql           Court 1 (active) + Court 2 (deactivated record)
supabase/functions/slot-finder/   index.ts (Edge Function) + logic.ts (validation) + tests
supabase/tests/             database behaviour tests (92 checks)
scripts/local-supabase.mjs  local-only stand-in for Supabase APIs (testing without a project)
netlify.toml                build, SPA redirects, security headers
```

## 1. Supabase setup

1. Create a project at [supabase.com](https://supabase.com/dashboard).
2. **Database:** link and push the migrations (or paste the three files in `supabase/migrations/` into the SQL editor in order), then run `supabase/seed.sql`:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   ```
   Then open **SQL Editor** and run the contents of `supabase/seed.sql`.
3. **Auth:** Authentication → Sign In / Providers → Email: enabled. Email confirmation can stay on (the app shows a “check your inbox” screen) or be turned off for faster demos.
4. **Gemini key** (get one at [Google AI Studio](https://aistudio.google.com/apikey)) — stored **only** as a Supabase secret:
   ```bash
   npx supabase secrets set GEMINI_API_KEY=your-gemini-key
   # optional: restrict CORS to your site
   npx supabase secrets set ALLOWED_ORIGINS=https://your-site.netlify.app,http://localhost:5173
   ```
   The function picks a model automatically: it asks Google which Gemini **Flash** models the key can use,
   tries the newest stable one first and falls back to the next if one is overloaded or retired
   (35 s total budget, then a clearly labelled "earliest free slots" fallback). To pin a model instead:
   `npx supabase secrets set GEMINI_MODEL=<model-name>`.
5. **Deploy the Edge Function** (JWT verification is on via `supabase/config.toml`):
   ```bash
   npx supabase functions deploy slot-finder
   ```

## 2. Run locally

```bash
npm install
cp .env.example .env      # then fill in the two values below
npm run dev               # http://localhost:5173
```

`.env` (Supabase → Project Settings → API):
```
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your anon / publishable key>
```
The anon key is public by design; RLS protects the data. Never put the Gemini key in `.env`.

## 3. Deploy to Netlify

1. Push this folder to a GitHub repository (`.env` is git-ignored).
2. Netlify → **Add new site → Import an existing project** → pick the repo.
   Build settings are read from `netlify.toml` (`npm run build`, publish `dist`, SPA redirect `/* → /index.html`).
3. **Site configuration → Environment variables** → add:
   - `VITE_SUPABASE_URL` = your project URL
   - `VITE_SUPABASE_ANON_KEY` = your anon key
4. **Deploy site**. (After changing env vars, trigger *Deploys → Trigger deploy → Clear cache and deploy*.)
5. In Supabase → **Authentication → URL Configuration**:
   - **Site URL:** `https://<your-site>.netlify.app`
   - **Redirect URLs:** `https://<your-site>.netlify.app/**` and `http://localhost:5173/**`
6. If you set `ALLOWED_ORIGINS`, include the Netlify URL there too.

## 4. Testing

| Command | What it checks |
|---|---|
| `npm run build` | Production build |
| `npm run test:db` | 92 database checks (incl. one active court, weekend rejection, Mon–Fri sweep, opening hours, Rs. 3,000 price, re-runnable migration 5): schema, RLS for every operation (own vs other user, anon vs authenticated), constraints, triggers, Asia/Karachi day boundaries, concurrent double-booking & daily-limit races, cascade delete. Needs a local PostgreSQL 15+: `TEST_DATABASE_URL=postgres://postgres@localhost:5432/postgres npm run test:db` |
| `npm run test:ai` | Slot Finder logic (10 tests): only genuinely free weekday slots offered, never weekends, invented ids dropped, price attached, fallback on model failure, prompt validation |
| `npm run test:price` | Pricing (4 tests): Rs. 3,000 per slot, 2 slots = Rs. 6,000 |
| `npm run local:backend` | Starts `scripts/local-supabase.mjs` (same migrations + RLS on local Postgres, stub Gemini unless `GEMINI_API_KEY` is set) for manual UI testing with `npx vite --mode localtest` |

## Security summary

- Weekday rule (Mon–Fri), opening hours, one active court and the 2 h/day cap are enforced by a database trigger.
- RLS enabled on `users`, `courts`, `bookings`, with one explicit policy per CRUD operation (denied operations use `using (false)`).
- Column privileges: users can only edit `full_name, phone, skill_level`; on bookings only `status` (cancellation).
- Double booking is blocked by PostgreSQL exclusion constraints, safe under concurrent requests.
- `get_booked_slots` returns only start/end times, never who booked.
- The Edge Function verifies the caller's JWT, reads data **as the caller** (RLS applies), validates every AI suggestion against real availability and never writes to the database.

Photography: [Unsplash](https://unsplash.com) (free license).
