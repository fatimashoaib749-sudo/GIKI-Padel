// =====================================================================
// Supabase Edge Function: slot-finder  (Deno)
//
// POST /functions/v1/slot-finder   body: { "prompt": "tomorrow evening" }
// Auth: the caller's Supabase JWT (verify_jwt = true in config.toml, and
//       re-checked below). All reads use the CALLER's token, so RLS applies.
// Secret: GEMINI_API_KEY lives only in Supabase secrets:
//         npx supabase secrets set GEMINI_API_KEY=...
// The function never writes to the database and never books anything.
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2'
import { checkPrompt, findSlots, InputError, RESPONSE_SCHEMA, searchDays } from './logic.ts'
import type { Court, ModelReply, Range } from './logic.ts'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta'
// Optional override: npx supabase secrets set GEMINI_MODEL=<model-name>
const CONFIGURED_MODEL = Deno.env.get('GEMINI_MODEL') ?? null
let discoveredModels: string[] | null = null // ranked Flash models, cached per function instance
let lastModelUsed: string | null = null
const TOTAL_BUDGET_MS = 35000 // whole AI step, across fallbacks
const ATTEMPT_TIMEOUT_MS = 14000 // one model call

function corsHeaders(origin: string | null): Record<string, string> {
  // Optional allow-list, e.g. ALLOWED_ORIGINS=https://giki-padel.netlify.app,http://localhost:5173
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const allow = allowed.length === 0 ? '*' : origin && allowed.includes(origin) ? origin : allowed[0]
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

class GeminiHttpError extends Error {
  constructor(public status: number, model: string) {
    super(`Gemini ${model} HTTP ${status}`)
  }
}

/**
 * Ask Google which models this key can use and rank the "Flash" text models:
 * stable before preview, full Flash before Flash-Lite, newest first.
 * Avoids hard-coding model names that get retired.
 */
async function discoverFlashModels(key: string): Promise<string[]> {
  const res = await fetch(`${GEMINI_BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } })
  if (!res.ok) return []
  const data = await res.json()
  const names: string[] = (data?.models ?? [])
    .filter((m: { supportedGenerationMethods?: string[] }) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m: { name: string }) => String(m.name).replace(/^models\//, ''))
  const version = (n: string) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0)
  const flash = names
    .filter((n) => /flash/.test(n) && !/(image|tts|audio|live|embedding|robotics|computer-use|thinking|exp)/.test(n))
    .sort((a, b) =>
      Number(/preview/.test(a)) - Number(/preview/.test(b)) || // stable before preview
      Number(/lite/.test(a)) - Number(/lite/.test(b)) || // full Flash before Flash-Lite
      version(b) - version(a) || // newest first
      a.length - b.length)
  return flash.slice(0, 4)
}

/** Keep "thinking" minimal: picking slots from a list is a simple task and must be fast. */
function thinkingConfig(model: string): Record<string, unknown> | null {
  const v = Number(model.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0)
  if (v >= 3) return { thinkingLevel: 'low' }
  if (v >= 2.5) return { thinkingBudget: 0 }
  return null
}

async function generate(model: string, key: string, system: string, user: string, timeoutMs: number, withThinking = true): Promise<ModelReply> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const thinking = withThinking ? thinkingConfig(model) : null
    const res = await fetch(`${GEMINI_BASE}/models/${model}:generateContent`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 4096,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          ...(thinking ? { thinkingConfig: thinking } : {}),
        },
      }),
    })
    if (res.status === 400 && thinking) {
      // This model does not accept that thinking option: retry once without it.
      clearTimeout(timer)
      return await generate(model, key, system, user, timeoutMs, false)
    }
    if (!res.ok) {
      console.error(`gemini ${model} HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
      throw new GeminiHttpError(res.status, model)
    }
    const data = await res.json()
    const text = (data?.candidates?.[0]?.content?.parts ?? [])
      .filter((p: { thought?: boolean }) => !p.thought)
      .map((p: { text?: string }) => p.text ?? '')
      .join('')
    lastModelUsed = model
    return JSON.parse(text) as ModelReply
  } finally {
    clearTimeout(timer)
  }
}

async function callGemini(system: string, user: string): Promise<ModelReply> {
  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) throw new Error('GEMINI_API_KEY is not set')
  const deadline = Date.now() + TOTAL_BUDGET_MS
  if (!discoveredModels?.length) discoveredModels = await discoverFlashModels(key)
  const candidates = [...new Set([CONFIGURED_MODEL, ...discoveredModels].filter((m): m is string => Boolean(m)))]
  if (candidates.length === 0) throw new Error('Gemini HTTP 404: no Flash model available for this key')

  let lastError: unknown = null
  for (const model of candidates) {
    const remaining = deadline - Date.now()
    if (remaining < 3000) break
    try {
      return await generate(model, key, system, user, Math.min(ATTEMPT_TIMEOUT_MS, remaining))
    } catch (e) {
      lastError = e
      // Overloaded (429/5xx), retired (404/400), slow (timeout) or malformed reply:
      // move on to the next-best model. Auth problems (401/403) won't improve, so stop.
      if (e instanceof GeminiHttpError && (e.status === 401 || e.status === 403)) break
      console.error(`slot-finder: ${model} failed, trying next model`)
    }
  }
  throw lastError ?? new Error('Gemini request failed')
}

/** Short, non-sensitive reason code for a model failure (no message text, no key). */
function classifyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  const http = msg.match(/HTTP (\d{3})/)
  if (http) return `gemini_http_${http[1]}`
  if (e instanceof Error && e.name === 'AbortError') return 'gemini_timeout'
  if (e instanceof SyntaxError) return 'gemini_bad_json'
  if (/not set/.test(msg)) return 'missing_key'
  return 'gemini_error'
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('Origin'))
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, cors)

  const authHeader = req.headers.get('Authorization') ?? ''
  if (!authHeader.startsWith('Bearer ')) return json({ error: 'Please sign in to use the Slot Finder.' }, 401, cors)

  // Client acting AS THE CALLER: every query below is filtered by RLS.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userError } = await supabase.auth.getUser(authHeader.slice(7))
  if (userError || !userData?.user) return json({ error: 'Your session has expired. Please sign in again.' }, 401, cors)

  let prompt: string
  try {
    const body = await req.json()
    prompt = checkPrompt(body?.prompt)
  } catch (e) {
    return json({ error: e instanceof InputError ? e.message : 'Invalid request body.' }, 400, cors)
  }

  if (!Deno.env.get('GEMINI_API_KEY')) {
    return json({ error: 'The AI Slot Finder is not configured yet (missing GEMINI_API_KEY secret).' }, 503, cors)
  }

  try {
    const now = new Date()
    const days = searchDays(now)

    const { data: courts, error: courtsError } = await supabase
      .from('courts')
      .select('id, name, surface, open_time, close_time, slot_minutes, open_days, price_per_slot_pkr')
      .order('name')
    if (courtsError) throw courtsError

    const takenByCourt: Record<string, Range[]> = {}
    await Promise.all(
      (courts as Court[]).flatMap((c) =>
        days.map(async (day) => {
          const { data, error } = await supabase.rpc('get_booked_slots', { p_court_id: c.id, p_day: day })
          if (error) throw error
          takenByCourt[c.id] = [...(takenByCourt[c.id] ?? []), ...(data as Range[])]
        }),
      ),
    )

    const { data: mine, error: mineError } = await supabase
      .from('bookings')
      .select('start_time, end_time')
      .eq('status', 'confirmed')
      .gte('start_time', new Date(`${days[0]}T00:00:00+05:00`).toISOString())
    if (mineError) throw mineError

    let modelError: unknown = null
    const result: Record<string, unknown> = await findSlots({
      prompt,
      courts: courts as Court[],
      takenByCourt,
      myBookings: mine as Range[],
      now,
      callModel: async (system, user) => {
        try {
          return await callGemini(system, user)
        } catch (e) {
          // Logged server-side only (Supabase function logs). Never contains the API key,
          // which is sent in a header, not in the URL or body.
          console.error('slot-finder gemini error:', e instanceof Error ? e.message : String(e))
          modelError = e
          throw e
        }
      },
    })
    if (result.source === 'fallback' && modelError) result.fallback_reason = classifyError(modelError)
    if (result.source === 'ai') result.model = lastModelUsed
    return json(result, 200, cors)
  } catch (e) {
    console.error('slot-finder error', e)
    return json({ error: 'The Slot Finder could not read availability. Please try again.' }, 500, cors)
  }
})
