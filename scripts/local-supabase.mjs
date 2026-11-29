// =====================================================================
// LOCAL TEST BACKEND — NOT USED IN PRODUCTION.
//
// A tiny stand-in for the Supabase HTTP APIs (Auth, PostgREST subset,
// Edge Function) so the real frontend + API.js can be tested end-to-end
// on a local PostgreSQL with the REAL migrations, RLS and triggers.
// Every data request runs as the Supabase `anon` / `authenticated` role
// with the caller's JWT claims, exactly like PostgREST does.
//
// Usage:
//   TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres node scripts/local-supabase.mjs
//   then: npx vite --mode localtest   (uses .env.localtest -> http://localhost:54321)
// Optional: GEMINI_API_KEY=... to call real Gemini instead of the local stub model.
// =====================================================================
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { checkPrompt, findSlots, InputError, RESPONSE_SCHEMA, searchDays } from '../supabase/functions/slot-finder/logic.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:54329/postgres'
const DB = 'giki_padel_local'
const PORT = Number(process.env.PORT ?? 54321)
if (/supabase\.(co|com)/.test(ADMIN_URL)) throw new Error('Local test backend only.')

// ---------- database bootstrap ----------
const boot = new pg.Client({ connectionString: ADMIN_URL })
await boot.connect()
await boot.query(`drop database if exists ${DB} with (force)`)
await boot.query(`create database ${DB}`)
await boot.end()
const url = new URL(ADMIN_URL)
url.pathname = `/${DB}`
const pool = new pg.Pool({ connectionString: url.toString(), max: 10 })
for (const f of [
  'supabase/tests/supabase_shim.sql',
  'supabase/migrations/20261129000001_tables.sql',
  'supabase/migrations/20261129000002_rls.sql',
  'supabase/migrations/20261129000003_functions_triggers.sql',
  'supabase/migrations/20261129000004_grants.sql',
  'supabase/migrations/20261129000005_schedule_price_single_court.sql',
  'supabase/seed.sql',
]) await pool.query(readFileSync(join(root, f), 'utf8'))
console.log(`[local-supabase] database ${DB} ready`)

// ---------- auth (in-memory, local only) ----------
const passwords = new Map() // email -> { id, password }
const tokens = new Map() // access/refresh token -> user id
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')

async function authUser(id) {
  const { rows } = await pool.query('select id, email, raw_user_meta_data, created_at from auth.users where id = $1', [id])
  const u = rows[0]
  return u && { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, user_metadata: u.raw_user_meta_data, app_metadata: { provider: 'email' }, created_at: u.created_at }
}

async function session(id) {
  const user = await authUser(id)
  const exp = Math.floor(Date.now() / 1000) + 3600
  const access = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, email: user.email, role: 'authenticated', aud: 'authenticated', exp, iat: exp - 3600, session_id: randomUUID() })}.local`
  const refresh = randomUUID()
  tokens.set(access, id)
  tokens.set(`r:${refresh}`, id)
  return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refresh, user }
}

const callerId = (req) => tokens.get((req.headers.authorization ?? '').replace(/^Bearer /, '')) ?? null

// ---------- helpers ----------
function send(res, status, body, extra = {}) {
  res.writeHead(status, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Expose-Headers': 'Content-Range',
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...extra,
  })
  res.end(body === undefined ? undefined : JSON.stringify(body))
}
const readBody = (req) => new Promise((ok) => {
  let d = ''
  req.on('data', (c) => (d += c))
  req.on('end', () => ok(d ? JSON.parse(d) : {}))
})
const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error(`bad identifier ${s}`), { status: 400 })
  return `"${s}"`
}

/** Run fn(client) in a transaction as the caller (like PostgREST). */
async function asCaller(userId, fn) {
  const c = await pool.connect()
  try {
    await c.query('begin')
    await c.query(`set local role ${userId ? 'authenticated' : 'anon'}`)
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(userId ? { sub: userId, role: 'authenticated' } : { role: 'anon' })])
    const out = await fn(c)
    await c.query('commit')
    return out
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

function splitTop(s) {
  const out = []
  let depth = 0, cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

const EMBED_FK = { bookings: { courts: 'court_id', users: 'user_id' } }

function selectList(table, select = '*') {
  return splitTop(select.replace(/\s/g, '')).map((item) => {
    if (item === '*') return 'm.*'
    const em = item.match(/^(?:([a-z_]+):)?([a-z_]+)\((.*)\)$/)
    if (em) {
      const [, alias, target, cols] = em
      const fk = EMBED_FK[table]?.[target]
      if (!fk) throw Object.assign(new Error('unsupported embed'), { status: 400 })
      const inner = cols === '*' ? 'e.*' : splitTop(cols).map((c) => `e.${ident(c)}`).join(', ')
      return `(select row_to_json(x) from (select ${inner} from public.${ident(target)} e where e.id = m.${ident(fk)}) x) as ${ident(alias ?? target)}`
    }
    return `m.${ident(item)}`
  }).join(', ')
}

const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }
function whereClause(params, values) {
  const parts = []
  for (const [key, raw] of params) {
    if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(key)) continue
    const m = raw.match(/^(eq|neq|gt|gte|lt|lte|is)\.(.*)$/)
    if (!m) throw Object.assign(new Error(`unsupported filter ${raw}`), { status: 400 })
    if (m[1] === 'is') parts.push(`m.${ident(key)} is ${m[2] === 'null' ? 'null' : 'not null'}`)
    else { values.push(decodeURIComponent(m[2])); parts.push(`m.${ident(key)} ${OPS[m[1]]} $${values.length}`) }
  }
  return parts.length ? `where ${parts.join(' and ')}` : ''
}
function orderClause(order) {
  if (!order) return ''
  return 'order by ' + order.split(',').map((o) => {
    const [col, dir = 'asc'] = o.split('.')
    return `m.${ident(col)} ${dir === 'desc' ? 'desc' : 'asc'}`
  }).join(', ')
}

function pgError(res, e, userId) {
  const status = e.status ?? (['23505', '23P01'].includes(e.code) ? 409 : e.code === '42501' ? (userId ? 403 : 401) : 400)
  send(res, status, { code: e.code ?? 'PGRST000', message: e.message, details: e.detail ?? null, hint: e.hint ?? null })
}

function respondRows(req, res, rows, status = 200) {
  const wantsObject = (req.headers.accept ?? '').includes('vnd.pgrst.object')
  if (wantsObject) {
    if (rows.length !== 1) return send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null })
    return send(res, status, rows[0])
  }
  send(res, status, rows)
}

// ---------- local stand-in for Gemini ----------
async function callModel(system, user) {
  if (process.env.GEMINI_API_KEY) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.3, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA } }),
    })
    if (!r.ok) throw new Error(`Gemini ${r.status}`)
    const data = await r.json()
    return JSON.parse(data.candidates[0].content.parts.map((p) => p.text).join(''))
  }
  // Stub "model": crude keyword matching + one deliberately invented slot id,
  // so the validation layer is exercised in local tests.
  const request = user.split('PLAYER REQUEST')[1].toLowerCase()
  let lines = user.split('\n').filter((l) => /^S\d+ \|/.test(l))
  if (request.includes('tomorrow')) lines = lines.filter((l) => l.includes('(tomorrow)'))
  if (request.includes('evening')) lines = lines.filter((l) => Number(l.split('| ').pop().slice(0, 2)) >= 17)
  if (request.includes('morning')) lines = lines.filter((l) => Number(l.split('| ').pop().slice(0, 2)) < 12)
  if (request.includes('court 2')) lines = lines.filter((l) => l.includes('Court 2'))
  return {
    summary: `[local stub model] ${lines.length ? 'Here are free slots matching your request.' : 'Nothing matched exactly.'}`,
    suggestions: [{ slot_id: 'S99999', reason: 'invented id: must be dropped' }, ...lines.slice(0, 3).map((l) => ({ slot_id: l.split(' |')[0], reason: `Matches “${request.replace(/["\n]/g, '').trim().slice(0, 40)}”.` }))],
  }
}

// ---------- server ----------
http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`)
  const path = u.pathname
  if (req.method === 'OPTIONS') return send(res, 204)
  let userId = null
  try {
    userId = callerId(req)

    // ----- Auth -----
    if (path === '/auth/v1/signup' && req.method === 'POST') {
      const { email, password, data } = await readBody(req)
      if (!password || password.length < 6) return send(res, 422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' })
      if (passwords.has(email)) return send(res, 422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' })
      const { rows } = await pool.query('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id', [email, JSON.stringify(data ?? {})])
      passwords.set(email, { id: rows[0].id, password })
      return send(res, 200, await session(rows[0].id)) // local: auto-confirm
    }
    if (path === '/auth/v1/token' && req.method === 'POST') {
      const body = await readBody(req)
      if (u.searchParams.get('grant_type') === 'password') {
        const acc = passwords.get(body.email)
        if (!acc || acc.password !== body.password) return send(res, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
        return send(res, 200, await session(acc.id))
      }
      const id = tokens.get(`r:${body.refresh_token}`)
      if (!id) return send(res, 400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
      return send(res, 200, await session(id))
    }
    if (path === '/auth/v1/user' && req.method === 'GET') {
      if (!userId) return send(res, 401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' })
      return send(res, 200, await authUser(userId))
    }
    if (path === '/auth/v1/logout') {
      tokens.delete((req.headers.authorization ?? '').replace(/^Bearer /, ''))
      return send(res, 204)
    }

    // ----- Edge Function -----
    if (path === '/functions/v1/slot-finder' && req.method === 'POST') {
      if (!userId) return send(res, 401, { error: 'Please sign in to use the Slot Finder.' })
      let prompt
      try { prompt = checkPrompt((await readBody(req)).prompt) } catch (e) {
        return send(res, 400, { error: e instanceof InputError ? e.message : 'Invalid request body.' })
      }
      const now = new Date()
      const days = searchDays(now)
      const data = await asCaller(userId, async (c) => {
        const courts = (await c.query('select id, name, surface, open_time::text, close_time::text, slot_minutes, open_days, price_per_slot_pkr from public.courts order by name')).rows
        const takenByCourt = {}
        for (const ct of courts) {
          takenByCourt[ct.id] = []
          for (const d of days) {
            const r = await c.query('select start_time, end_time from public.get_booked_slots($1, $2)', [ct.id, d])
            takenByCourt[ct.id].push(...r.rows.map((x) => ({ start_time: x.start_time.toISOString(), end_time: x.end_time.toISOString() })))
          }
        }
        const mine = (await c.query(`select start_time, end_time from public.bookings where status = 'confirmed' and start_time >= $1`, [new Date(`${days[0]}T00:00:00+05:00`)])).rows
          .map((x) => ({ start_time: x.start_time.toISOString(), end_time: x.end_time.toISOString() }))
        return { courts, takenByCourt, mine }
      })
      const result = await findSlots({ prompt, courts: data.courts, takenByCourt: data.takenByCourt, myBookings: data.mine, now, callModel })
      return send(res, 200, result)
    }

    // ----- PostgREST subset -----
    const rpc = path.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)
    if (rpc && req.method === 'POST') {
      const args = await readBody(req)
      const keys = Object.keys(args)
      const rows = await asCaller(userId, (c) =>
        c.query(`select * from public.${ident(rpc[1])}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')})`, keys.map((k) => args[k])))
      return send(res, 200, rows.rows)
    }
    const tbl = path.match(/^\/rest\/v1\/([a-z_]+)$/)
    if (tbl) {
      const table = tbl[1]
      const params = [...u.searchParams.entries()]
      const select = u.searchParams.get('select') ?? '*'
      if (req.method === 'GET') {
        const values = []
        const sql = `select ${selectList(table, select)} from public.${ident(table)} m ${whereClause(params, values)} ${orderClause(u.searchParams.get('order'))}`
        const rows = await asCaller(userId, (c) => c.query(sql, values))
        return respondRows(req, res, rows.rows)
      }
      if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'DELETE') {
        const body = req.method === 'DELETE' ? {} : await readBody(req)
        const rows = await asCaller(userId, async (c) => {
          let ids
          if (req.method === 'POST') {
            const list = Array.isArray(body) ? body : [body]
            ids = []
            for (const row of list) {
              const keys = Object.keys(row)
              const r = await c.query(`insert into public.${ident(table)} (${keys.map(ident).join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, keys.map((k) => row[k]))
              ids.push(r.rows[0].id)
            }
          } else {
            const values = []
            const where = whereClause(params, values).replace(/m\./g, '')
            if (req.method === 'PATCH') {
              const keys = Object.keys(body)
              const sets = keys.map((k) => { values.push(body[k]); return `${ident(k)} = $${values.length}` })
              ids = (await c.query(`update public.${ident(table)} set ${sets.join(', ')} ${where} returning id`, values)).rows.map((r) => r.id)
            } else {
              ids = (await c.query(`delete from public.${ident(table)} ${where} returning id`, values)).rows.map((r) => r.id)
            }
          }
          if (!ids.length) return []
          return (await c.query(`select ${selectList(table, select)} from public.${ident(table)} m where m.id = any($1::uuid[])`, [ids])).rows
        })
        if (!(req.headers.prefer ?? '').includes('return=representation')) return send(res, req.method === 'POST' ? 201 : 204)
        return respondRows(req, res, rows, req.method === 'POST' ? 201 : 200)
      }
    }
    send(res, 404, { message: `Not found: ${req.method} ${path}` })
  } catch (e) {
    if (!e.code && !e.status) console.error(e)
    pgError(res, e, userId)
  }
}).listen(PORT, () => console.log(`[local-supabase] listening on http://localhost:${PORT}`))
