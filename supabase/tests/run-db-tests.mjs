// =====================================================================
// GIKI Padel — database behaviour tests
//
// Builds a throw-away database on a LOCAL PostgreSQL, loads a Supabase
// shim + the real migrations + seed, then exercises every table, policy,
// constraint and trigger AS the real Supabase roles (anon / authenticated
// with a JWT "sub" claim). It verifies behaviour, not just that SQL runs.
//
// Usage:
//   TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres node supabase/tests/run-db-tests.mjs
//
// The script refuses to run against a hosted Supabase database.
// =====================================================================
import pg from 'pg'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:54329/postgres'
const TEST_DB = 'giki_padel_test'

if (/supabase\.(co|com)|pooler/i.test(ADMIN_URL)) {
  console.error('Refusing to run destructive tests against a hosted Supabase database.')
  process.exit(2)
}

// ---------------------------------------------------------------------
// Setup: fresh database, shim, migrations, seed
// ---------------------------------------------------------------------
const bootstrap = new pg.Client({ connectionString: ADMIN_URL })
await bootstrap.connect()
await bootstrap.query(`drop database if exists ${TEST_DB} with (force)`)
await bootstrap.query(`create database ${TEST_DB}`)
await bootstrap.end()

const testUrl = new URL(ADMIN_URL)
testUrl.pathname = `/${TEST_DB}`
const pool = new pg.Pool({ connectionString: testUrl.toString(), max: 10 })
const admin = await pool.connect() // superuser connection, used only for setup/inspection

const sqlFiles = [
  join(here, 'supabase_shim.sql'),
  join(root, 'migrations', '20261129000001_tables.sql'),
  join(root, 'migrations', '20261129000002_rls.sql'),
  join(root, 'migrations', '20261129000003_functions_triggers.sql'),
  join(root, 'migrations', '20261129000004_grants.sql'),
  join(root, 'migrations', '20261129000005_schedule_price_single_court.sql'),
  join(root, 'seed.sql'),
]
for (const f of sqlFiles) {
  try {
    await admin.query(readFileSync(f, 'utf8'))
  } catch (e) {
    console.error(`Migration failed: ${f}\n${e.message}`)
    process.exit(1)
  }
}
const pgVersion = (await admin.query('show server_version')).rows[0].server_version

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------
const results = []
let section = ''
const group = (name) => { section = name }

async function test(name, fn) {
  try {
    const note = await fn()
    results.push({ section, name, ok: true, note: note ?? '' })
  } catch (e) {
    results.push({ section, name, ok: false, note: e.message })
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

async function setIdentity(client, who) {
  if (who === 'anon') {
    await client.query('set local role anon')
    await client.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`)
  } else {
    await client.query('set local role authenticated')
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: who, role: 'authenticated' }),
    ])
  }
}

/** Run fn(q) inside one transaction as `who` ('anon' or a user uuid). */
async function as(who, fn) {
  const c = await pool.connect()
  try {
    await c.query('begin')
    await setIdentity(c, who)
    const out = await fn((text, params) => c.query(text, params))
    await c.query('commit')
    return out
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

/** Expect a promise to fail with a given SQLSTATE (and optionally hint). */
async function rejects(promise, { code, hint, match } = {}) {
  let err
  try {
    await promise
  } catch (e) {
    err = e
  }
  assert(err, 'expected an error, but the operation succeeded')
  if (code) assert(err.code === code, `expected SQLSTATE ${code}, got ${err.code}: ${err.message}`)
  if (hint) assert(err.hint === hint, `expected hint ${hint}, got ${err.hint}: ${err.message}`)
  if (match) assert(match.test(err.message), `unexpected message: ${err.message}`)
  return `rejected (${err.code}${err.hint ? ' ' + err.hint : ''}): ${err.message}`
}

/** Blocked = refused with 42501 (no privilege / RLS) OR affected/returned 0 rows. */
async function blocked(promise) {
  try {
    const r = await promise
    return r.rowCount === 0 ? '0 rows' : null
  } catch (e) {
    return e.code === '42501' ? 'permission denied' : null
  }
}

const pad = (n) => String(n).padStart(2, '0')
const pktToday = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)
const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const pktDay = (offset) => addDays(pktToday(), offset)
const isoDow = (ymd) => { const d = new Date(`${ymd}T12:00:00Z`).getUTCDay(); return d === 0 ? 7 : d }
// The court opens Monday–Friday only. Logical test day k (1..6) maps to the
// k-th upcoming WEEKDAY, so tests never accidentally land on a weekend.
const WD = [1, 2, 3, 4, 5, 6].filter((o) => isoDow(pktDay(o)) <= 5)
const wday = (k) => (k >= 1 && k <= 6 ? WD[Math.min(k, WD.length) - 1] : k)
/** ISO timestamp for a Karachi wall-clock time on logical day k (past/far-future offsets are used as-is). */
const slot = (k, hh, mm = 0) => `${pktDay(wday(k))}T${pad(hh)}:${pad(mm)}:00+05:00`
/** First on-the-hour slot on a given ISO weekday (6 = Sat, 7 = Sun) inside the 7-day window, or null. */
function findSlotOn(dow) {
  for (let o = 0; o <= 7; o++) {
    const day = pktDay(o)
    if (isoDow(day) !== dow) continue
    for (let h = 7; h <= 22; h++) {
      const t = new Date(`${day}T${pad(h)}:00:00+05:00`).getTime()
      if (t > Date.now() + 60000 && t < Date.now() + 7 * 24 * 3600e3 - 60000) return `${day}T${pad(h)}:00:00+05:00`
    }
  }
  return null
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function createAuthUser(email, meta) {
  const { rows } = await admin.query(
    'insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
    [email, JSON.stringify(meta)],
  )
  return rows[0].id
}

const book = (who, courtId, start, extra = {}) =>
  as(who, (q) => {
    const cols = ['court_id', 'start_time', ...Object.keys(extra)]
    const vals = [courtId, start, ...Object.values(extra)]
    const ph = vals.map((_, i) => `$${i + 1}`).join(', ')
    return q(`insert into public.bookings (${cols.join(', ')}) values (${ph}) returning *`, vals)
  }).then((r) => r.rows[0])

/** Insert directly as superuser with triggers disabled (constraints still apply). */
async function rawInsertBooking(userId, courtId, start, end) {
  await admin.query('begin')
  try {
    await admin.query('set local session_replication_role = replica')
    const r = await admin.query(
      `insert into public.bookings (user_id, court_id, start_time, end_time)
       values ($1, $2, $3, $4) returning id`,
      [userId, courtId, start, end],
    )
    await admin.query('commit')
    return r.rows[0].id
  } catch (e) {
    await admin.query('rollback')
    throw e
  }
}

// ---------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------
const A = await createAuthUser('ali@giki.edu.pk', { full_name: 'Ali Khan', skill_level: 'intermediate', phone: '+92 300 1234567' })
const B = await createAuthUser('sara@giki.edu.pk', { full_name: 'Sara Ahmed', skill_level: 'advanced' })
const C = await createAuthUser('c@giki.edu.pk', { full_name: 'Player C' })
const D = await createAuthUser('d@giki.edu.pk', { full_name: 'X', skill_level: 'pro', phone: 'call me' })
const F = await createAuthUser('f@giki.edu.pk', { full_name: 'Player F' }) // parallel daily-limit race
const G = await createAuthUser('g@giki.edu.pk', { full_name: 'Player G' }) // day-boundary fixtures
const H = await createAuthUser('h@giki.edu.pk', { full_name: 'Player H' }) // weekday sweep

const courts = Object.fromEntries(
  (await admin.query('select name, id from public.courts')).rows.map((r) => [r.name, r.id]),
)
const C1 = courts['Court 1']
const C3 = courts['Court 2'] // seeded as INACTIVE (GIKI has one court)
// A second ACTIVE court is needed only to test cross-court rules (overlap per
// court, one player on two courts). It is created after the court-visibility
// tests below, so those tests see the real data: Court 1 only.
let C2 = null

// =====================================================================
group('1. Schema')
// =====================================================================
await test('Exactly three tables exist in public: users, courts, bookings', async () => {
  const { rows } = await admin.query(
    `select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`,
  )
  const names = rows.map((r) => r.table_name).join(',')
  assert(names === 'bookings,courts,users', `found: ${names}`)
  return names
})

await test('RLS is enabled on every table', async () => {
  const { rows } = await admin.query(
    `select relname, relrowsecurity from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r'`,
  )
  assert(rows.length === 3 && rows.every((r) => r.relrowsecurity), JSON.stringify(rows))
  return rows.map((r) => `${r.relname}=on`).join(', ')
})

await test('Each table has exactly one explicit policy per CRUD operation (12 total)', async () => {
  const { rows } = await admin.query(
    `select tablename, cmd, count(*)::int n from pg_policies
      where schemaname = 'public' group by 1, 2 order by 1, 2`,
  )
  assert(rows.length === 12 && rows.every((r) => r.n === 1), JSON.stringify(rows))
  assert(!rows.some((r) => r.cmd === 'ALL'), 'found a catch-all FOR ALL policy')
  return rows.map((r) => `${r.tablename}.${r.cmd}`).join(', ')
})

await test('No role / admin columns exist (single account type)', async () => {
  const { rows } = await admin.query(
    `select table_name, column_name from information_schema.columns
      where table_schema = 'public' and column_name ~* '(role|admin|owner|staff)'`,
  )
  assert(rows.length === 0, JSON.stringify(rows))
})

await test('Internal trigger functions are not callable by app users', () =>
  rejects(as(A, (q) => q('select private.handle_new_auth_user()')), { code: '42501' }))

// =====================================================================
group('2. Sign-up trigger (auth.users -> public.users)')
// =====================================================================
await test('Sign-up creates a profile from the sign-up metadata', async () => {
  const { rows } = await admin.query('select * from public.users where id = $1', [A])
  const u = rows[0]
  assert(u && u.full_name === 'Ali Khan' && u.email === 'ali@giki.edu.pk' && u.skill_level === 'intermediate' && u.phone === '+92 300 1234567', JSON.stringify(u))
  return `${u.full_name} <${u.email}> ${u.skill_level}`
})

await test('Bad metadata never breaks sign-up (safe defaults applied)', async () => {
  const { rows } = await admin.query('select full_name, skill_level, phone from public.users where id = $1', [D])
  const u = rows[0]
  assert(u && u.full_name === 'Player' && u.skill_level === 'beginner' && u.phone === null, JSON.stringify(u))
  return JSON.stringify(u)
})

await test('Changing email in Auth syncs to public.users', async () => {
  await admin.query(`update auth.users set email = 'd.new@giki.edu.pk' where id = $1`, [D])
  const { rows } = await admin.query('select email from public.users where id = $1', [D])
  assert(rows[0].email === 'd.new@giki.edu.pk', rows[0].email)
  return rows[0].email
})

// =====================================================================
group('3. users table — RLS')
// =====================================================================
await test('A logged-in user sees only their own profile', async () => {
  const { rows } = await as(A, (q) => q('select id from public.users'))
  assert(rows.length === 1 && rows[0].id === A, `saw ${rows.length} rows`)
  return '1 row (own)'
})

await test("A user cannot read another user's profile by id", async () => {
  const { rows } = await as(A, (q) => q('select * from public.users where id = $1', [B]))
  assert(rows.length === 0, 'leaked another profile')
  return '0 rows'
})

await test('Anonymous visitors cannot read any profile', async () => {
  const how = await blocked(as('anon', (q) => q('select * from public.users')))
  assert(how, 'anon could read profiles')
  return how
})

await test('A user can update their own name/phone/skill; updated_at refreshes', async () => {
  const before = (await admin.query('select updated_at from public.users where id = $1', [A])).rows[0].updated_at
  await sleep(20)
  const r = await as(A, (q) =>
    q(`update public.users set full_name = 'Ali K.', skill_level = 'advanced' where id = $1`, [A]))
  const after = (await admin.query('select full_name, skill_level, updated_at from public.users where id = $1', [A])).rows[0]
  assert(r.rowCount === 1 && after.full_name === 'Ali K.' && after.skill_level === 'advanced', JSON.stringify(after))
  assert(after.updated_at > before, 'updated_at did not change')
  return '1 row updated'
})

await test("A user cannot update another user's profile", async () => {
  const r = await as(A, (q) => q(`update public.users set full_name = 'Hacked' where id = $1`, [B]))
  const b = (await admin.query('select full_name from public.users where id = $1', [B])).rows[0]
  assert(r.rowCount === 0 && b.full_name === 'Sara Ahmed', `rowCount=${r.rowCount}, name=${b.full_name}`)
  return '0 rows updated, unchanged'
})

await test('A user cannot change their own email (column privilege)', () =>
  rejects(as(A, (q) => q(`update public.users set email = 'evil@x.com' where id = $1`, [A])), { code: '42501' }))

await test('A user cannot change their own id or created_at', async () => {
  const n1 = await rejects(as(A, (q) => q(`update public.users set id = gen_random_uuid() where id = $1`, [A])), { code: '42501' })
  await rejects(as(A, (q) => q(`update public.users set created_at = now() - interval '1 year' where id = $1`, [A])), { code: '42501' })
  return n1
})

await test('Anonymous visitors cannot update profiles', async () => {
  const r = await as('anon', (q) => q(`update public.users set full_name = 'x'`)).catch((e) => e)
  assert(r instanceof Error ? r.code === '42501' : r.rowCount === 0, 'anon update was not blocked')
  return r instanceof Error ? `rejected (${r.code})` : '0 rows'
})

await test('Profiles cannot be deleted through the API (own or others)', async () => {
  const res = [
    await blocked(as(A, (q) => q('delete from public.users where id = $1', [A]))),
    await blocked(as(A, (q) => q('delete from public.users where id = $1', [B]))),
    await blocked(as('anon', (q) => q('delete from public.users'))),
  ]
  const { rows } = await admin.query('select count(*)::int n from public.users where id in ($1, $2)', [A, B])
  assert(res.every(Boolean) && rows[0].n === 2, 'a profile was deleted')
  return `all 3 attempts blocked (${res.join(', ')}), profiles intact`
})

await test('A user cannot create a profile for someone else', () =>
  rejects(as(A, (q) =>
    q(`insert into public.users (id, full_name, email) values ($1, 'Fake', 'fake@x.com')`, [B])), { code: '42501' }))

await test('Profile fallback insert: own row only, email forced from Auth', async () => {
  const E = await createAuthUser('e@giki.edu.pk', { full_name: 'Player E' })
  await admin.query('delete from public.users where id = $1', [E]) // simulate a missing profile
  await as(E, (q) =>
    q(`insert into public.users (id, full_name, email) values ($1, 'Player E', 'spoofed@evil.com')`, [E]))
  const { rows } = await admin.query('select email from public.users where id = $1', [E])
  assert(rows[0].email === 'e@giki.edu.pk', `email was ${rows[0].email}`)
  return `stored email = ${rows[0].email}`
})

// =====================================================================
group('4. courts table — RLS (authenticated and unauthenticated)')
// =====================================================================
await test('Anonymous visitors can list active courts', async () => {
  const { rows } = await as('anon', (q) => q('select name from public.courts order by name'))
  assert(rows.length === 1 && rows[0].name === 'Court 1', JSON.stringify(rows))
  return rows.map((r) => r.name).join(', ')
})

await test('Logged-in users can list active courts', async () => {
  const { rows } = await as(A, (q) => q('select name from public.courts order by name'))
  assert(rows.length === 1 && rows[0].name === 'Court 1', JSON.stringify(rows))
  return rows.map((r) => r.name).join(', ')
})

await test('Deactivated Court 2 is hidden from everyone', async () => {
  const a = await as('anon', (q) => q('select 1 from public.courts where id = $1', [C3]))
  const u = await as(A, (q) => q('select 1 from public.courts where id = $1', [C3]))
  assert(a.rowCount === 0 && u.rowCount === 0, 'inactive court visible')
  return '0 rows for anon and authenticated'
})

for (const who of ['anon', 'authenticated']) {
  const id = who === 'anon' ? 'anon' : A
  await test(`${who}: cannot create a court`, () =>
    rejects(as(id, (q) => q(`insert into public.courts (name) values ('Rogue Court')`)), { code: '42501' }))

  await test(`${who}: cannot update a court`, async () => {
    const r = await as(id, (q) => q(`update public.courts set name = 'Renamed' where id = $1`, [C1])).catch((e) => e)
    const { rows } = await admin.query('select name from public.courts where id = $1', [C1])
    assert(rows[0].name === 'Court 1', 'court was renamed')
    return r instanceof Error ? `rejected (${r.code})` : `${r.rowCount} rows updated, unchanged`
  })

  await test(`${who}: cannot delete a court`, async () => {
    const how = await blocked(as(id, (q) => q('delete from public.courts where id = $1', [C1])))
    const { rows } = await admin.query('select count(*)::int n from public.courts where id = $1', [C1])
    assert(how && rows[0].n === 1, 'court was deleted')
    return `blocked (${how}), court intact`
  })
}

// =====================================================================
group('4b. Real-world rules: one court, Mon–Fri, Rs. 3,000')
// =====================================================================
await test('Court 1 is the only active court; Court 2 still exists (deactivated, not deleted)', async () => {
  const { rows } = await admin.query('select name, is_active from public.courts order by name')
  assert(JSON.stringify(rows) === JSON.stringify([{ name: 'Court 1', is_active: true }, { name: 'Court 2', is_active: false }]), JSON.stringify(rows))
  return 'Court 1 active · Court 2 inactive'
})

await test('Court 1: Mon–Fri, 07:00–23:00, 60-min slots, Rs. 3,000 per slot', async () => {
  const { rows } = await admin.query(`select open_days, open_time::text, close_time::text, slot_minutes, price_per_slot_pkr from public.courts where name = 'Court 1'`)
  const c = rows[0]
  assert(c.open_days.join() === '1,2,3,4,5' && c.open_time === '07:00:00' && c.close_time === '23:00:00' && c.slot_minutes === 60 && c.price_per_slot_pkr === 3000, JSON.stringify(c))
  return JSON.stringify(c)
})

await test('Price and open days are readable by the app (anon + authenticated)', async () => {
  for (const who of ['anon', A]) {
    const { rows } = await as(who, (q) => q('select price_per_slot_pkr, open_days from public.courts'))
    assert(rows.length === 1 && rows[0].price_per_slot_pkr === 3000, JSON.stringify(rows))
  }
  return 'Rs. 3,000 and Mon–Fri visible to both'
})

await test('Deactivated Court 2 cannot be booked', () => rejects(book(A, C3, slot(2, 10)), { hint: 'COURT_UNAVAILABLE' }))

await test('Saturday booking is rejected by the database', async () => {
  const sat = findSlotOn(6)
  if (!sat) return 'skipped: no Saturday inside the window right now'
  return `${sat}: ` + (await rejects(book(H, C1, sat), { code: '23514', hint: 'CLOSED_DAY' }))
})

await test('Sunday booking is rejected by the database', async () => {
  const sun = findSlotOn(7)
  if (!sun) return 'skipped: no Sunday inside the window right now'
  return `${sun}: ` + (await rejects(book(H, C1, sun), { code: '23514', hint: 'CLOSED_DAY' }))
})

await test('Weekend rule holds even for privileged roles (enforced by trigger)', async () => {
  const wk = findSlotOn(6) ?? findSlotOn(7)
  if (!wk) return 'skipped: no weekend day inside the window right now'
  return rejects(admin.query('insert into public.bookings (user_id, court_id, start_time) values ($1, $2, $3)', [H, C1, wk]), { hint: 'CLOSED_DAY' })
})

await test('Every weekday (Mon–Fri) inside the window accepts a booking', async () => {
  const booked = []
  for (let o = 1; o <= 7; o++) {
    const day = pktDay(o)
    if (isoDow(day) > 5) continue
    const start = `${day}T20:00:00+05:00`
    if (new Date(start).getTime() > Date.now() + 7 * 24 * 3600e3) continue
    await book(H, C1, start)
    booked.push(['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'][isoDow(day)])
  }
  assert(booked.length >= 4, `only ${booked.length} weekdays booked`)
  return `booked 20:00 on ${booked.join(', ')}`
})

await test('Opening hours: 07:00 first slot and 22:00 last slot are accepted', async () => {
  await book(H, C1, slot(1, 7))
  await book(H, C1, slot(2, 22))
  return `${slot(1, 7)} and ${slot(2, 22)}`
})

await test('Migration 5 is non-destructive and safe to re-run', async () => {
  const hist = await rawInsertBooking(G, C3, slot(-2, 10), slot(-2, 11)) // historical Court 2 booking
  const before = (await admin.query('select count(*)::int n from public.bookings')).rows[0].n
  await admin.query(readFileSync(join(root, 'migrations', '20261129000005_schedule_price_single_court.sql'), 'utf8'))
  const after = (await admin.query('select count(*)::int n from public.bookings')).rows[0].n
  const kept = (await admin.query('select count(*)::int n from public.bookings where id = $1', [hist])).rows[0].n
  const tables = (await admin.query(`select count(*)::int n from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`)).rows[0].n
  assert(before === after && kept === 1 && tables === 3, `before=${before} after=${after} kept=${kept} tables=${tables}`)
  return `${after} bookings before and after re-run, Court 2 history kept, 3 tables`
})

// Fixture: a second ACTIVE court, only for the cross-court rule tests below.
C2 = (await admin.query(`insert into public.courts (name) values ('Test Court B (fixture)') returning id`)).rows[0].id

// =====================================================================
group('5. bookings — creating (rules enforced in the database)')
// =====================================================================
let bookingA1, bookingA2, bookingB1

await test('A user can book a valid future slot; end_time and user_id filled by the server', async () => {
  bookingA1 = await book(A, C1, slot(1, 10))
  const mins = (new Date(bookingA1.end_time) - new Date(bookingA1.start_time)) / 60000
  assert(bookingA1.user_id === A && mins === 60 && bookingA1.status === 'confirmed', JSON.stringify(bookingA1))
  return `Court 1, ${slot(1, 10)} (60 min)`
})

await test('Double booking the same court + slot is rejected', () =>
  rejects(book(B, C1, slot(1, 10)), { code: '23P01', match: /bookings_no_court_overlap/ }))

await test('Same slot on a different court is allowed', async () => {
  bookingB1 = await book(B, C2, slot(1, 10))
  return `Court 2, ${slot(1, 10)}`
})

await test('A user cannot be on two courts at the same time', async () => {
  await book(A, C1, slot(3, 8)) // Court 2 is free at this time, so only the user rule can fire
  return rejects(book(A, C2, slot(3, 8)), { code: '23P01', match: /bookings_no_user_overlap/ })
})

await test('Overlap is blocked by the constraint itself, even with triggers off', () =>
  rejects(rawInsertBooking(B, C1, slot(1, 10, 30), slot(1, 11, 30)), { code: '23P01' }))

await test('Back-to-back slots (10:00-11:00 then 11:00-12:00) are allowed', async () => {
  // C books 11:00 on Court 1 right after A's 10:00
  await book(C, C1, slot(1, 11))
  return 'ok'
})

await test('Past slots are rejected', () => rejects(book(A, C1, slot(-1, 10)), { hint: 'IN_PAST' }))

await test('Slots more than 7 days ahead are rejected', () =>
  rejects(book(A, C1, slot(8, 10)), { hint: 'BEYOND_WINDOW' }))

await test('Last weekday inside the window is accepted', async () => {
  await book(A, C1, slot(6, 8))
  return slot(6, 8)
})

await test('Before opening (06:00 PKT) is rejected', () =>
  rejects(book(A, C1, slot(2, 6)), { hint: 'OUTSIDE_HOURS' }))

await test('Starting at closing time (23:00 PKT) is rejected', () =>
  rejects(book(A, C1, slot(2, 23)), { hint: 'OUTSIDE_HOURS' }))

await test('Last slot of the day (22:00-23:00 PKT) is accepted', async () => {
  await book(A, C2, slot(2, 22))
  return slot(2, 22)
})

await test('Off-grid start time (10:30) is rejected', () =>
  rejects(book(A, C1, slot(2, 10, 30)), { hint: 'NOT_ON_GRID' }))

await test('Non-60-minute duration is rejected', () =>
  rejects(book(A, C1, slot(2, 10), { end_time: slot(2, 11, 30) }), { hint: 'INVALID_DURATION' }))

await test('Inactive court cannot be booked (Court 2)', () =>
  rejects(book(A, C3, slot(2, 10)), { hint: 'COURT_UNAVAILABLE' }))

await test('Booking for another user is rejected', () =>
  rejects(book(A, C1, slot(3, 10), { user_id: B }), { code: '42501', hint: 'NOT_OWNER' }))

await test("Can't insert a booking as already 'cancelled' or with cancelled_at", async () => {
  await rejects(book(A, C1, slot(3, 10), { status: 'cancelled' }), { hint: 'INVALID_STATUS' })
  return rejects(book(A, C1, slot(3, 11), { cancelled_at: new Date().toISOString() }), { hint: 'INVALID_STATUS' })
})

await test('players must be 2-4 and notes at most 200 characters', async () => {
  await rejects(book(A, C1, slot(3, 10), { players: 5 }), { code: '23514', match: /bookings_players_range/ })
  return rejects(book(A, C1, slot(3, 10), { notes: 'x'.repeat(201) }), { code: '23514', match: /bookings_notes_length/ })
})

await test('Anonymous visitors cannot create bookings', () =>
  rejects(as('anon', (q) => q('insert into public.bookings (court_id, start_time) values ($1, $2)', [C1, slot(3, 10)]))))

await test('Daily limit: 2nd hour on the same day is accepted', async () => {
  bookingA2 = await book(A, C1, slot(1, 12))
  return `A now has 120 min on ${pktDay(wday(1))}`
})

await test('Daily limit: 3rd hour on the same Karachi day is rejected', () =>
  rejects(book(A, C2, slot(1, 15)), { hint: 'DAILY_LIMIT' }))

await test('Daily limit is per day: same user can book on another day', async () => {
  await book(A, C1, slot(3, 15))
  return slot(3, 15)
})

// =====================================================================
group('6. bookings — reading and get_booked_slots()')
// =====================================================================
await test('A user sees only their own bookings', async () => {
  const { rows } = await as(A, (q) => q('select user_id from public.bookings'))
  assert(rows.length > 0 && rows.every((r) => r.user_id === A), 'saw a booking that is not theirs')
  return `${rows.length} rows, all own`
})

await test("A user cannot read another user's booking by id", async () => {
  const { rows } = await as(A, (q) => q('select * from public.bookings where id = $1', [bookingB1.id]))
  assert(rows.length === 0, 'leaked another booking')
  return '0 rows'
})

await test('Anonymous visitors cannot read any bookings', async () => {
  const how = await blocked(as('anon', (q) => q('select * from public.bookings')))
  assert(how, 'anon could read bookings')
  return how
})

await test('get_booked_slots returns ONLY start_time and end_time (no user data)', async () => {
  const r = await as(A, (q) => q('select * from public.get_booked_slots($1, $2)', [C1, pktDay(wday(1))]))
  const cols = r.fields.map((f) => f.name).join(',')
  assert(cols === 'start_time,end_time', `columns: ${cols}`)
  // includes C's 11:00 booking, which A cannot see in the bookings table
  const starts = r.rows.map((x) => x.start_time.toISOString())
  assert(starts.includes(new Date(slot(1, 11)).toISOString()), 'other users\' taken slots missing')
  const json = JSON.stringify(r.rows)
  for (const id of [A, B, C]) assert(!json.includes(id), 'a user id leaked')
  return `columns=[${cols}], ${r.rows.length} taken slots, no ids`
})

await test('get_booked_slots uses exact Asia/Karachi day boundaries', async () => {
  const day = pktDay(5)
  const prev = pktDay(4)
  const next = pktDay(6)
  // Inserted raw (triggers off) so we can place bookings right on the midnight edges.
  await rawInsertBooking(G, C3, `${prev}T23:00:00+05:00`, `${day}T00:00:00+05:00`) // ends exactly at 00:00 -> excluded
  await rawInsertBooking(G, C3, `${day}T00:00:00+05:00`, `${day}T01:00:00+05:00`) // first hour -> included
  await rawInsertBooking(G, C3, `${day}T23:00:00+05:00`, `${next}T00:00:00+05:00`) // last hour -> included
  await rawInsertBooking(G, C3, `${next}T00:00:00+05:00`, `${next}T01:00:00+05:00`) // next day -> excluded
  const r = await as(A, (q) => q('select start_time from public.get_booked_slots($1, $2)', [C3, day]))
  const got = r.rows.map((x) => x.start_time.toISOString()).join(',')
  const want = [new Date(`${day}T00:00:00+05:00`), new Date(`${day}T23:00:00+05:00`)].map((d) => d.toISOString()).join(',')
  assert(got === want, `got ${got}, want ${want}`)
  // A naive UTC-day query would have returned a different set:
  const utc = await admin.query(
    `select count(*)::int n from public.bookings where court_id = $1 and start_time::date = $2::date`, [C3, day])
  return `PKT day ${day}: 2 slots (00:00, 23:00). Naive UTC-day filter would give ${utc.rows[0].n} different rows`
})

await test('get_booked_slots is denied to anonymous visitors', () =>
  rejects(as('anon', (q) => q('select * from public.get_booked_slots($1, $2)', [C1, pktDay(wday(1))])), { code: '42501' }))

await test("get_booked_slots is SECURITY DEFINER with a pinned empty search_path", async () => {
  const { rows } = await admin.query(
    `select prosecdef, proconfig from pg_proc where proname = 'get_booked_slots'`)
  assert(rows[0].prosecdef && rows[0].proconfig?.some((c) => /^search_path=("")?$/.test(c)), JSON.stringify(rows[0]))
  return JSON.stringify(rows[0])
})

// =====================================================================
group('7. bookings — cancelling (only status/cancelled_at may change)')
// =====================================================================
await test('A user can cancel their own upcoming booking; cancelled_at set by server', async () => {
  const r = await as(A, (q) =>
    q(`update public.bookings set status = 'cancelled' where id = $1 returning status, cancelled_at`, [bookingA2.id]))
  assert(r.rowCount === 1 && r.rows[0].status === 'cancelled' && r.rows[0].cancelled_at, JSON.stringify(r.rows))
  return `cancelled_at = ${r.rows[0].cancelled_at.toISOString()}`
})

await test('get_booked_slots no longer lists the cancelled slot', async () => {
  const r = await as(B, (q) => q('select start_time from public.get_booked_slots($1, $2)', [C1, pktDay(wday(1))]))
  const starts = r.rows.map((x) => x.start_time.toISOString())
  assert(!starts.includes(new Date(slot(1, 12)).toISOString()), 'cancelled slot still listed')
  return 'slot freed'
})

await test('A freed slot can be booked by someone else', async () => {
  await book(B, C1, slot(1, 12))
  return 'B booked Court 1 at 12:00'
})

await test('Cancelled bookings do not count toward the daily limit', async () => {
  await book(A, C2, slot(1, 16))
  return 'A booked a new 2nd hour on the same day'
})

for (const [col, val] of [
  ['start_time', slot(2, 8)],
  ['end_time', slot(1, 11)],
  ['court_id', C2],
  ['user_id', B],
  ['players', 2],
  ['notes', 'changed'],
  ['created_at', new Date().toISOString()],
  ['cancelled_at', new Date().toISOString()],
]) {
  await test(`Owner cannot change ${col} on their booking`, () =>
    rejects(as(A, (q) => q(`update public.bookings set ${col} = $1 where id = $2`, [val, bookingA1.id])), { code: '42501' }))
}

await test('Owner cannot change another field while cancelling (status + start_time)', () =>
  rejects(as(A, (q) =>
    q(`update public.bookings set status = 'cancelled', start_time = $1 where id = $2`, [slot(2, 8), bookingA1.id])), { code: '42501' }))

await test('Database-level guard: even a privileged role cannot edit booking fields', () =>
  rejects(admin.query(`update public.bookings set start_time = start_time + interval '1 hour' where id = $1`, [bookingA1.id]),
    { hint: 'IMMUTABLE_FIELDS' }))

await test('Database-level guard: privileged cancel still gets a server cancelled_at', async () => {
  const fake = '2000-01-01T00:00:00Z'
  const r = await admin.query(
    `update public.bookings set status = 'cancelled', cancelled_at = $1 where id = $2 returning cancelled_at`, [fake, bookingB1.id])
  assert(r.rows[0].cancelled_at.getUTCFullYear() !== 2000, 'client-supplied cancelled_at was kept')
  return 'cancelled_at overwritten with now()'
})

await test("A user cannot cancel another user's booking", async () => {
  const target = (await admin.query(
    `select id from public.bookings where user_id = $1 and status = 'confirmed' limit 1`, [B])).rows[0].id
  const r = await as(A, (q) => q(`update public.bookings set status = 'cancelled' where id = $1`, [target]))
  const { rows } = await admin.query('select status from public.bookings where id = $1', [target])
  assert(r.rowCount === 0 && rows[0].status === 'confirmed', 'other booking was cancelled')
  return '0 rows updated, still confirmed'
})

await test('A cancelled booking cannot be re-confirmed', async () => {
  const r = await as(A, (q) => q(`update public.bookings set status = 'confirmed' where id = $1`, [bookingA2.id]))
  const { rows } = await admin.query('select status from public.bookings where id = $1', [bookingA2.id])
  assert(r.rowCount === 0 && rows[0].status === 'cancelled', 'booking was re-confirmed')
  return '0 rows updated'
})

await test("Setting status to anything other than 'cancelled' is rejected", () =>
  rejects(as(A, (q) => q(`update public.bookings set status = 'confirmed' where id = $1`, [bookingA1.id]))))

await test('A booking that has already started cannot be cancelled', async () => {
  const past = await rawInsertBooking(A, C2, slot(-1, 10), slot(-1, 11))
  const r = await as(A, (q) => q(`update public.bookings set status = 'cancelled' where id = $1`, [past]))
  assert(r.rowCount === 0, 'past booking was cancelled')
  const n = await rejects(admin.query(`update public.bookings set status = 'cancelled' where id = $1`, [past]), { hint: 'ALREADY_STARTED' })
  return `user: 0 rows; privileged: ${n}`
})

await test('Anonymous visitors cannot cancel bookings', async () => {
  const r = await as('anon', (q) => q(`update public.bookings set status = 'cancelled'`)).catch((e) => e)
  assert(r instanceof Error ? r.code === '42501' : r.rowCount === 0, 'anon update not blocked')
  return r instanceof Error ? `rejected (${r.code})` : '0 rows'
})

// =====================================================================
group('8. bookings — deleting')
// =====================================================================
await test('Bookings cannot be deleted (own, others, anonymous)', async () => {
  const res = [
    await blocked(as(A, (q) => q('delete from public.bookings where id = $1', [bookingA1.id]))),
    await blocked(as(A, (q) => q('delete from public.bookings'))),
    await blocked(as('anon', (q) => q('delete from public.bookings'))),
  ]
  const { rows } = await admin.query('select count(*)::int n from public.bookings where id = $1', [bookingA1.id])
  assert(res.every(Boolean) && rows[0].n === 1, 'a booking was deleted')
  return `all 3 attempts blocked (${res.join(', ')}), booking intact`
})

await test('TRUNCATE (which ignores RLS) is refused for anon and authenticated', async () => {
  for (const who of ['anon', A]) {
    for (const t of ['users', 'courts', 'bookings']) {
      await rejects(as(who, (q) => q(`truncate public.${t} cascade`)), { code: '42501' })
    }
  }
  return 'permission denied on all 3 tables for both roles'
})

// =====================================================================
group('9. Concurrency (real parallel transactions)')
// =====================================================================
await test('Two users racing for the same slot: exactly one wins', async () => {
  const s = slot(4, 9)
  const c1 = await pool.connect()
  const c2 = await pool.connect()
  try {
    await c1.query('begin'); await setIdentity(c1, C)
    await c2.query('begin'); await setIdentity(c2, D)
    await c1.query('insert into public.bookings (court_id, start_time) values ($1, $2)', [C1, s])
    let c2done = false
    const p2 = c2.query('insert into public.bookings (court_id, start_time) values ($1, $2)', [C1, s])
      .then(() => { c2done = true; return null }, (e) => { c2done = true; return e })
    await sleep(300)
    const blocked = !c2done // the 2nd insert must be waiting on the 1st transaction
    await c1.query('commit')
    const e2 = await p2
    await c2.query('rollback')
    assert(blocked, 'second insert did not wait for the first transaction')
    assert(e2 && e2.code === '23P01', `second insert result: ${e2?.message ?? 'succeeded'}`)
    return 'second request waited, then failed with 23P01'
  } finally {
    c1.release(); c2.release()
  }
})

await test('One user firing 3 parallel bookings on one day: only 2 succeed (daily limit)', async () => {
  const hours = [12, 13, 14]
  const outcomes = await Promise.all(hours.map(async (h, i) => {
    const c = await pool.connect()
    try {
      await c.query('begin'); await setIdentity(c, F)
      await c.query('insert into public.bookings (court_id, start_time) values ($1, $2)', [i % 2 ? C2 : C1, slot(5, h)])
      await sleep(150)
      await c.query('commit')
      return 'ok'
    } catch (e) {
      await c.query('rollback').catch(() => {})
      return e.hint ?? e.code
    } finally {
      c.release()
    }
  }))
  const ok = outcomes.filter((o) => o === 'ok').length
  const { rows } = await admin.query(
    `select count(*)::int n from public.bookings where user_id = $1 and status = 'confirmed'
       and (start_time at time zone 'Asia/Karachi')::date = $2::date`, [F, pktDay(wday(5))])
  assert(ok === 2 && rows[0].n === 2 && outcomes.includes('DAILY_LIMIT'), `outcomes=${outcomes}, stored=${rows[0].n}`)
  return `outcomes: ${outcomes.join(', ')}`
})

// =====================================================================
group('10. Account deletion')
// =====================================================================
await test('Deleting an Auth account removes the profile and its bookings (cascade)', async () => {
  await admin.query('delete from auth.users where id = $1', [C])
  const u = await admin.query('select count(*)::int n from public.users where id = $1', [C])
  const b = await admin.query('select count(*)::int n from public.bookings where user_id = $1', [C])
  assert(u.rows[0].n === 0 && b.rows[0].n === 0, 'orphans left behind')
  return 'profile + bookings removed'
})

// ---------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------
admin.release()
await pool.end()

const passed = results.filter((r) => r.ok).length
const failed = results.length - passed
let current = ''
for (const r of results) {
  if (r.section !== current) {
    current = r.section
    console.log(`\n${current}`)
  }
  console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.note ? `\n        -> ${r.note}` : ''}`)
}
console.log(`\n${passed}/${results.length} passed, ${failed} failed  (PostgreSQL ${pgVersion}, PKT today ${pktToday()})`)

const md = [
  '# Database test results',
  '',
  `Run: ${new Date().toISOString()} · PostgreSQL ${pgVersion} · PKT today ${pktToday()}`,
  '',
  `**${passed}/${results.length} passed, ${failed} failed**`,
  '',
]
current = ''
for (const r of results) {
  if (r.section !== current) {
    current = r.section
    md.push('', `## ${current}`, '', '| Result | Test | Detail |', '|---|---|---|')
  }
  md.push(`| ${r.ok ? '✅ PASS' : '❌ FAIL'} | ${r.name} | ${String(r.note).replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`)
}
writeFileSync(join(here, 'RESULTS.md'), md.join('\n') + '\n')
process.exit(failed ? 1 : 0)
