# GIKI Padel — Requirements Document

Code2Launch · Microsoft Club GIKI · Padel Court Booking System

## 1. Purpose

A web app for the GIKI padel court. GIKI has **one** padel court (Court 1). Players
sign up, reserve a one-hour weekday slot in the next seven days and manage their own
bookings. Each 60-minute slot costs **Rs. 3,000** (shown in the app; the app takes no payments). An AI
assistant (Google Gemini) suggests free slots from a plain-English request.

## 2. User roles

There is **one account type: Player.** Every signed-in user has exactly the same
permissions. There are no admin, owner or staff roles, and no role column in the
database.

| Role | Who | Can do |
|---|---|---|
| Visitor (not signed in) | Anyone on the internet | View the landing page, the court, its schedule and price; sign up; sign in |
| Player (signed in) | Anyone with an account | Everything below, **only for their own data** |

The court is managed through database migrations, not through the app. Court 2 exists only as a
deactivated historical record and cannot be booked.

## 3. User requirements

### Functional
| ID | Requirement |
|---|---|
| FR-1 | A visitor can create an account with full name, email, password (min 6 chars), optional phone and skill level. |
| FR-2 | A player can sign in with email and password and stays signed in across page reloads until they sign out. |
| FR-3 | A player can sign out from the header or the profile page. |
| FR-4 | A player can view and edit their name, phone and skill level. Email is read-only. |
| FR-5 | Anyone can see Court 1 with its surface, open days (Mon–Fri), hours (07:00–23:00), slot length and price (Rs. 3,000 per slot). |
| FR-6 | A player can pick a day from a seven-day calendar (Saturday and Sunday shown as Closed) and see every slot as available, booked, theirs, or unavailable. |
| FR-7 | A player can book an available slot, choosing 2–4 players and an optional note, and sees a confirmation showing the price and total. |
| FR-8 | A player can see upcoming, past and cancelled bookings, each with its price, and the total for upcoming slots (2 slots = Rs. 6,000). |
| FR-9 | A player can cancel an upcoming booking after confirming; the slot becomes free for others. |
| FR-10 | A player sees how many of their 2 daily hours are used for each day. |
| FR-11 | A player can describe a preferred time in natural language and receive up to three genuinely free slots, each with a short explanation, and book one in two taps. |

### Business rules (enforced by the database)
| ID | Rule |
|---|---|
| BR-0 | Only Court 1 is bookable. Court 2 is deactivated (kept for history, never deleted). |
| BR-1 | The court opens **Monday–Friday**, 07:00–23:00 Pakistan time; **Saturday and Sunday are closed**; slots are exactly 60 minutes, starting on the hour. |
| BR-1b | Each 60-minute slot costs Rs. 3,000; totals are slots × Rs. 3,000. Display only, no online payment. |
| BR-2 | Bookings can be made up to 7 days ahead and never in the past. |
| BR-3 | No two confirmed bookings may overlap on the same court. |
| BR-4 | A player cannot be booked on two courts at the same time. |
| BR-5 | A player may hold at most 2 hours of confirmed bookings per Pakistan calendar day. |
| BR-6 | A booking can only be cancelled (never edited or deleted), and only before it starts. |

### Non-functional
| ID | Requirement |
|---|---|
| NFR-1 | Security: Row Level Security on every table; users can only read/change their own data. |
| NFR-2 | The Gemini API key is stored only in Supabase Edge Function secrets, never in the frontend or the repo. |
| NFR-3 | Responsive from 360 px phones to large desktops; keyboard accessible with visible focus. |
| NFR-4 | All frontend ↔ backend calls go through one client library, `src/lib/API.js`. |
| NFR-5 | Deployed publicly on Netlify. |

## 4. User journey (generated with ChatGPT)

```
Visitor → Landing Page → Sign Up / Login → Dashboard → Select Court → Select Date
        → View Available Slots → Confirm Booking → My Bookings → Cancel Booking if needed
```

Detailed:

1. **Visitor** opens the site and lands on the **Landing Page** (hero, courts, how it works, AI, rules).
2. Clicks **Get started** → **Sign Up** (or **Sign in** if they have an account).
3. Arrives on the **Dashboard**: next game, daily allowance, AI Slot Finder, upcoming list, courts.
4. Goes to **Book** → **Select Court** (Court 1, the only court; Rs. 3,000 per slot).
5. **Select Date** from the seven-day strip (weekdays only; Saturday/Sunday shown as Closed).
6. **View Available Slots** in the grid (open / booked / yours / unavailable).
7. Taps a slot → **Confirm Booking** dialog (players, note, price and total) → success screen.
8. Opens **My Bookings** to see upcoming, past and cancelled games.
9. **Cancel Booking if needed** → confirmation dialog → slot released.

Alternative AI path: Dashboard or AI Finder → type “tomorrow evening” → pick a
suggestion → **Book this** → the Book page opens with the confirm dialog pre-filled.

## 5. Screen structure

| Route | Screen | Access | Main elements |
|---|---|---|---|
| `/` | Landing | Public | Hero, live court cards, how it works, AI showcase, fair-play rules, CTA |
| `/signup` | Sign up | Guests only | Name, email, password + strength, phone, skill level |
| `/login` | Sign in | Guests only | Email, password (show/hide) |
| `/dashboard` | Dashboard | Players | Greeting, next game card, stats, daily allowance meters, Slot Finder, upcoming list, courts |
| `/book` | Book a court | Players | Price badge → Step 1 Court 1 card → Step 2 seven-day strip (weekends Closed) → Step 3 slot grid + usage meter + day total → confirm dialog with price/total → success |
| `/bookings` | My bookings | Players | Upcoming total (slots × Rs. 3,000), tabs (upcoming / past / cancelled), booking cards with price, cancel dialog |
| `/finder` | AI Slot Finder | Players | Prompt box, example chips, suggestion cards with “Book this” |
| `/profile` | Profile | Players | Avatar, stats, edit form, sign out |
| `*` | 404 | Public | Back-home link |

Navigation: a floating glass top bar on desktop, a bottom tab bar on mobile.

## 6. Data and security

See [database.md](database.md) for tables, constraints and every RLS policy.
