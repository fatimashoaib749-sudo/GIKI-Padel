// Time helpers. The club runs on Pakistan Standard Time (UTC+5, no DST),
// regardless of the visitor's own device time zone.
export const TZ = 'Asia/Karachi'
const OFFSET_MS = 5 * 60 * 60 * 1000
export const DAILY_LIMIT_MINUTES = 120
export const WINDOW_DAYS = 7

/** 'YYYY-MM-DD' of the Karachi calendar day containing `date`. */
export function pktDate(date = new Date()) {
  return new Date(new Date(date).getTime() + OFFSET_MS).toISOString().slice(0, 10)
}

export function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Date for a Karachi wall-clock time, e.g. pktDateTime('2026-12-01', '18:00'). */
export function pktDateTime(ymd, hhmm) {
  return new Date(`${ymd}T${hhmm.slice(0, 5)}:00+05:00`)
}

/** [start, end) instants of a Karachi calendar day. */
export function dayBounds(ymd) {
  return { start: pktDateTime(ymd, '00:00'), end: pktDateTime(addDays(ymd, 1), '00:00') }
}

/** The bookable days shown in the calendar: today + next 6 days. */
export function bookingDays(count = WINDOW_DAYS) {
  const today = pktDate()
  return Array.from({ length: count }, (_, i) => addDays(today, i))
}

const toMinutes = (t) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}
const toHHMM = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`

/** ISO weekday of a Karachi date: 1 = Monday … 7 = Sunday. */
export function isoWeekday(ymd) {
  const d = new Date(`${ymd}T12:00:00Z`).getUTCDay()
  return d === 0 ? 7 : d
}

export const DEFAULT_OPEN_DAYS = [1, 2, 3, 4, 5] // Monday–Friday

/** Is the court open on this Karachi date? (Saturday/Sunday are closed.) */
export function isOpenDay(court, ymd) {
  const days = court?.open_days?.length ? court.open_days.map(Number) : DEFAULT_OPEN_DAYS
  return days.includes(isoWeekday(ymd))
}

const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
/** "Mon–Fri" for a contiguous range, otherwise "Mon, Wed, Fri". */
export function openDaysLabel(court) {
  const days = (court?.open_days?.length ? court.open_days.map(Number) : DEFAULT_OPEN_DAYS).slice().sort()
  const contiguous = days.every((d, i) => i === 0 || d === days[i - 1] + 1)
  if (contiguous && days.length > 2) return `${DAY_SHORT[days[0] - 1]}–${DAY_SHORT[days[days.length - 1] - 1]}`
  return days.map((d) => DAY_SHORT[d - 1]).join(', ')
}

/** All slots of a court on a given Karachi day: [{ start: Date, end: Date, label }]. Empty on closed days. */
export function courtSlots(court, ymd) {
  if (!isOpenDay(court, ymd)) return []
  const open = toMinutes(court.open_time)
  const close = toMinutes(court.close_time)
  const step = court.slot_minutes
  const slots = []
  for (let t = open; t + step <= close; t += step) {
    const start = pktDateTime(ymd, toHHMM(t))
    slots.push({ start, end: new Date(start.getTime() + step * 60000), label: toHHMM(t) })
  }
  return slots
}

export const isWithinWindow = (start) => {
  const now = Date.now()
  const t = new Date(start).getTime()
  return t > now && t <= now + WINDOW_DAYS * 24 * 3600e3
}

export const overlaps = (aStart, aEnd, bStart, bEnd) =>
  new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd)

const fmt = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...opts })
const fTime = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const fWeekday = fmt({ weekday: 'short' })
const fWeekdayLong = fmt({ weekday: 'long' })
const fDay = fmt({ day: '2-digit' })
const fMonth = fmt({ month: 'short' })
const fLong = fmt({ weekday: 'long', day: 'numeric', month: 'long' })
const fMedium = fmt({ weekday: 'short', day: 'numeric', month: 'short' })

export const formatTime = (d) => fTime.format(new Date(d))
export const formatRange = (s, e) => `${formatTime(s)} – ${formatTime(e)}`
export const formatWeekday = (d) => fWeekday.format(new Date(d))
export const formatWeekdayLong = (d) => fWeekdayLong.format(new Date(d))
export const formatDayNum = (d) => fDay.format(new Date(d))
export const formatMonth = (d) => fMonth.format(new Date(d))
export const formatLongDate = (d) => fLong.format(new Date(d))
export const formatMediumDate = (d) => fMedium.format(new Date(d))
/** For a 'YYYY-MM-DD' Karachi date. */
export const ymdToDate = (ymd) => pktDateTime(ymd, '12:00')

export function relativeDayLabel(ymd) {
  const today = pktDate()
  if (ymd === today) return 'Today'
  if (ymd === addDays(today, 1)) return 'Tomorrow'
  return formatWeekdayLong(ymdToDate(ymd))
}

/** "in 2 h 15 min", "in 3 days" */
export function timeUntil(d) {
  const ms = new Date(d).getTime() - Date.now()
  if (ms <= 0) return 'now'
  const mins = Math.round(ms / 60000)
  if (mins < 60) return `in ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `in ${hours} h ${mins % 60 ? `${mins % 60} min` : ''}`.trim()
  const days = Math.round(hours / 24)
  return `in ${days} day${days > 1 ? 's' : ''}`
}

export function greeting() {
  const h = Number(fmt({ hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}
