import { Clock, Users, X } from 'lucide-react'
import { formatDayNum, formatMonth, formatRange, formatWeekday, timeUntil } from '../lib/time'
import { bookingPrice, formatPKR } from '../lib/pricing'

export function bookingState(b) {
  if (b.status === 'cancelled') return 'cancelled'
  if (new Date(b.end_time) <= new Date()) return 'completed'
  if (new Date(b.start_time) <= new Date()) return 'live'
  return 'upcoming'
}

const BADGE = {
  upcoming: 'bg-lime/15 text-lime border-lime/30',
  live: 'bg-emerald-glow/20 text-emerald-glow border-emerald-glow/40',
  completed: 'bg-white/5 text-mist border-white/10',
  cancelled: 'bg-red-500/10 text-red-300 border-red-400/20',
}

export default function BookingCard({ booking, onCancel, index = 0 }) {
  const state = bookingState(booking)
  const canCancel = state === 'upcoming'
  return (
    <article
      style={{ animationDelay: `${index * 50}ms` }}
      className={`glass group flex animate-rise flex-col gap-4 rounded-[24px] p-4 transition duration-300 hover:border-white/20 sm:flex-row sm:items-center sm:p-5 ${
        state === 'cancelled' ? 'opacity-60' : ''
      }`}
    >
      <div className="flex items-center gap-4 sm:contents">
        <div
          className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl ${
            state === 'upcoming' ? 'bg-lime text-obsidian' : 'bg-white/[0.06] text-white'
          }`}
        >
          <span className="font-mono text-[10px] tracking-[0.18em] opacity-70">{formatWeekday(booking.start_time).toUpperCase()}</span>
          <span className="text-3xl font-extrabold leading-none tracking-tight">{formatDayNum(booking.start_time)}</span>
          <span className="text-[11px] opacity-70">{formatMonth(booking.start_time)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-lg font-bold text-white">{booking.court?.name ?? 'Retired court'}</h3>
            <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] ${BADGE[state]}`}>
              {state}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-mist">
            <span className="flex items-center gap-1.5 font-mono"><Clock className="h-3.5 w-3.5" />{formatRange(booking.start_time, booking.end_time)}</span>
            <span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" />{booking.players} players</span>
            <span className={`font-semibold ${state === 'cancelled' ? 'text-mist line-through' : 'text-white'}`}>{formatPKR(bookingPrice(booking))}</span>
            {state === 'upcoming' && <span className="text-emerald-glow">Starts {timeUntil(booking.start_time)}</span>}
          </div>
          {booking.notes && <p className="mt-2 truncate text-sm italic text-mist/80">“{booking.notes}”</p>}
        </div>
      </div>
      {canCancel && onCancel && (
        <button onClick={() => onCancel(booking)} className="btn-danger w-full sm:w-auto">
          <X className="h-4 w-4" /> Cancel
        </button>
      )}
    </article>
  )
}
