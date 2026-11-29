// =====================================================================
// API.js — the ONLY place the frontend talks to Supabase.
//
// Every function returns { data, error } where `error` is a friendly,
// human-readable string (or null). UI components never import supabase.
// Security is enforced by the database (RLS + constraints + triggers);
// the checks here only make the experience smoother.
// =====================================================================
import { supabase, isConfigured } from './supabase'
import { dayBounds, courtSlots, isOpenDay, isWithinWindow, overlaps, pktDate, DAILY_LIMIT_MINUTES } from './time'
import { slotPrice } from './pricing'

export { isConfigured }

// ---------------------------------------------------------------------
// Error handling
// ---------------------------------------------------------------------
const HINT_MESSAGES = {
  AUTH_REQUIRED: 'Please sign in to book a court.',
  NOT_OWNER: 'You can only make bookings for yourself.',
  INVALID_STATUS: 'New bookings must be confirmed.',
  COURT_UNAVAILABLE: 'This court is not available for booking.',
  INVALID_DURATION: 'Bookings must be exactly one slot long.',
  IN_PAST: 'That slot has already started. Pick a later time.',
  BEYOND_WINDOW: 'You can only book up to 7 days in advance.',
  OUTSIDE_HOURS: 'The court is open from 07:00 to 23:00 (Pakistan time).',
  CLOSED_DAY: 'The court is closed on weekends. It is open Monday to Friday.',
  NOT_ON_GRID: 'Bookings must start on the hour.',
  DAILY_LIMIT: 'You have reached the 2-hour daily limit for that day.',
  IMMUTABLE_FIELDS: 'Bookings can only be cancelled, not edited.',
  INVALID_TRANSITION: 'This booking can no longer be changed.',
  ALREADY_STARTED: 'You cannot cancel a booking that has already started.',
}

function friendly(error) {
  if (!error) return null
  if (typeof error === 'string') return error
  if (error.hint && HINT_MESSAGES[error.hint]) return HINT_MESSAGES[error.hint]
  const msg = error.message ?? ''
  if (error.code === '23P01') {
    return msg.includes('user_overlap')
      ? 'You already have a booking at that time on another court.'
      : 'Sorry, someone just booked that slot. Please choose another one.'
  }
  if (error.code === 'PGRST116') return 'That booking could not be found or can no longer be changed.'
  if (error.code === '42501') return 'You do not have permission to do that.'
  if (error.code === '23514') return 'Some of the details are not valid. Please check and try again.'
  if (/invalid login credentials/i.test(msg)) return 'Incorrect email or password.'
  if (/email not confirmed/i.test(msg)) return 'Please confirm your email first. Check your inbox for the link.'
  if (/user already registered/i.test(msg)) return 'An account with this email already exists. Try signing in.'
  if (/password should be at least/i.test(msg)) return 'Password must be at least 6 characters.'
  if (/email address .* is invalid/i.test(msg)) return 'That email address is not valid. Please use a real email address.'
  if (/email address not authorized/i.test(msg)) return 'Sign-ups are temporarily limited to approved emails. Please try again later.'
  if (/email rate limit/i.test(msg)) return 'Too many sign-up emails were sent recently. Please wait a few minutes and try again.'
  if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Please wait a minute and try again.'
  if (/failed to fetch|network/i.test(msg)) return 'Network error. Check your connection and try again.'
  return msg || 'Something went wrong. Please try again.'
}

const NOT_CONFIGURED = 'The app is not connected to Supabase yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'

async function run(fn) {
  if (!isConfigured) return { data: null, error: NOT_CONFIGURED }
  try {
    const { data, error } = await fn()
    return error ? { data: null, error: friendly(error) } : { data, error: null }
  } catch (e) {
    return { data: null, error: friendly(e) }
  }
}

const BOOKING_COLUMNS =
  'id, court_id, start_time, end_time, players, notes, status, created_at, cancelled_at, court:courts(name, surface, image_url, slot_minutes, price_per_slot_pkr)'

// ---------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------

/** Create an account. The database trigger creates the users profile row. */
export function signUp({ email, password, fullName, phone, skillLevel }) {
  return run(async () => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim(), phone: phone?.trim() || null, skill_level: skillLevel },
        emailRedirectTo: `${window.location.origin}/dashboard`,
      },
    })
    if (error) return { data: null, error }
    // When email confirmation is ON, Supabase returns no session yet.
    return { data: { user: data.user, needsConfirmation: !data.session }, error: null }
  })
}

export function signIn({ email, password }) {
  return run(() => supabase.auth.signInWithPassword({ email: email.trim(), password }))
}

export function signOut() {
  return run(() => supabase.auth.signOut())
}

export function getSession() {
  return run(async () => {
    const { data, error } = await supabase.auth.getSession()
    return { data: data?.session ?? null, error }
  })
}

/** Subscribe to login/logout/token-refresh events. Returns an unsubscribe function. */
export function onAuthChange(callback) {
  if (!isConfigured) return () => {}
  const { data } = supabase.auth.onAuthStateChange((event, session) => callback(event, session))
  return () => data.subscription.unsubscribe()
}

// ---------------------------------------------------------------------
// Profile (public.users)
// ---------------------------------------------------------------------
async function currentUserId() {
  const { data } = await supabase.auth.getSession()
  return data?.session?.user?.id ?? null
}

export function getMyProfile() {
  return run(async () => {
    const id = await currentUserId()
    if (!id) return { data: null, error: 'You are not signed in.' }
    return supabase.from('users').select('*').eq('id', id).maybeSingle()
  })
}

export function updateMyProfile({ full_name, phone, skill_level }) {
  return run(async () => {
    const id = await currentUserId()
    if (!id) return { data: null, error: 'You are not signed in.' }
    return supabase
      .from('users')
      .update({ full_name: full_name.trim(), phone: phone?.trim() || null, skill_level })
      .eq('id', id)
      .select('*')
      .single()
  })
}

// ---------------------------------------------------------------------
// Courts
// ---------------------------------------------------------------------
export function listCourts() {
  return run(() =>
    supabase
      .from('courts')
      .select('id, name, description, surface, image_url, open_time, close_time, slot_minutes, open_days, price_per_slot_pkr')
      .order('name'),
  )
}

// ---------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------

/** Taken time ranges on a court for one Karachi day (no user data). */
export function getBookedSlots(courtId, day) {
  return run(() => supabase.rpc('get_booked_slots', { p_court_id: courtId, p_day: day }))
}

/**
 * Every slot of a court on a day with its status (no slots on closed days):
 * 'available' | 'taken' | 'mine' | 'past' | 'clash' (you are on another court then)
 */
export function getAvailability(court, day) {
  return run(async () => {
    const price = slotPrice(court)
    if (!isOpenDay(court, day)) {
      return { data: { slots: [], closed: true, usedMinutes: 0, limitMinutes: DAILY_LIMIT_MINUTES, pricePerSlot: price }, error: null }
    }
    const { start, end } = dayBounds(day)
    const [taken, mine] = await Promise.all([
      supabase.rpc('get_booked_slots', { p_court_id: court.id, p_day: day }),
      supabase
        .from('bookings')
        .select('id, court_id, start_time, end_time')
        .eq('status', 'confirmed')
        .gte('start_time', start.toISOString())
        .lt('start_time', end.toISOString()),
    ])
    if (taken.error) return { data: null, error: taken.error }
    if (mine.error) return { data: null, error: mine.error }

    const slots = courtSlots(court, day).map((s) => {
      const own = mine.data.find((b) => b.court_id === court.id && overlaps(b.start_time, b.end_time, s.start, s.end))
      let status = 'available'
      if (own) status = 'mine'
      else if (!isWithinWindow(s.start)) status = 'past'
      else if (taken.data.some((t) => overlaps(t.start_time, t.end_time, s.start, s.end))) status = 'taken'
      else if (mine.data.some((b) => overlaps(b.start_time, b.end_time, s.start, s.end))) status = 'clash'
      return { ...s, status, bookingId: own?.id ?? null }
    })
    const usedMinutes = mine.data.reduce(
      (sum, b) => sum + (new Date(b.end_time) - new Date(b.start_time)) / 60000, 0)
    return { data: { slots, closed: false, usedMinutes, limitMinutes: DAILY_LIMIT_MINUTES, pricePerSlot: price }, error: null }
  })
}

// ---------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------

/** All of the signed-in user's bookings (RLS returns only their own). */
export function listMyBookings() {
  return run(() => supabase.from('bookings').select(BOOKING_COLUMNS).order('start_time', { ascending: true }))
}

export function createBooking({ courtId, startTime, players = 4, notes = '' }) {
  return run(() =>
    supabase
      .from('bookings')
      .insert({
        court_id: courtId,
        start_time: new Date(startTime).toISOString(),
        players,
        notes: notes.trim() || null,
      })
      .select(BOOKING_COLUMNS)
      .single(),
  )
}

/** Cancel = set status to 'cancelled'. The database sets cancelled_at itself. */
export function cancelBooking(bookingId) {
  return run(() =>
    supabase.from('bookings').update({ status: 'cancelled' }).eq('id', bookingId).select(BOOKING_COLUMNS).single(),
  )
}

/** Minutes booked (confirmed) per Karachi day, for the given days. */
export function getDailyUsage(days) {
  return run(async () => {
    const list = Array.isArray(days) ? days : [days]
    const from = dayBounds(list[0]).start
    const to = dayBounds(list[list.length - 1]).end
    const { data, error } = await supabase
      .from('bookings')
      .select('start_time, end_time')
      .eq('status', 'confirmed')
      .gte('start_time', from.toISOString())
      .lt('start_time', to.toISOString())
    if (error) return { data: null, error }
    const usage = Object.fromEntries(list.map((d) => [d, 0]))
    for (const b of data) {
      const d = pktDate(b.start_time)
      if (d in usage) usage[d] += (new Date(b.end_time) - new Date(b.start_time)) / 60000
    }
    return { data: { usage, limitMinutes: DAILY_LIMIT_MINUTES }, error: null }
  })
}

// ---------------------------------------------------------------------
// AI: Smart Slot Finder (Supabase Edge Function -> Gemini)
// ---------------------------------------------------------------------
export function askSlotFinder(prompt) {
  return run(async () => {
    const { data, error } = await supabase.functions.invoke('slot-finder', { body: { prompt } })
    if (error) {
      let message = 'The Slot Finder is unavailable right now. Please try again.'
      try {
        const body = await error.context?.json?.()
        if (body?.error) message = body.error
      } catch {
        /* keep default */
      }
      return { data: null, error: message }
    }
    return { data, error: null }
  })
}
