import { Lock, Star } from 'lucide-react'

const STYLES = {
  available:
    'border-emerald-glow/25 bg-emerald-glow/[0.06] text-white hover:border-lime hover:bg-lime hover:text-obsidian hover:shadow-[0_10px_30px_-10px_rgb(212_255_58/0.6)] cursor-pointer',
  limit: 'border-white/10 bg-white/[0.02] text-mist/70 cursor-not-allowed',
  taken: 'border-white/5 bg-white/[0.02] text-mist/40 line-through decoration-white/20 cursor-not-allowed',
  past: 'border-transparent bg-transparent text-mist/25 cursor-not-allowed',
  clash: 'border-white/5 bg-white/[0.02] text-mist/40 cursor-not-allowed',
  mine: 'border-lime/60 bg-lime/10 text-lime cursor-default',
}

const LABEL = { available: 'Open', taken: 'Booked', past: 'Closed', mine: 'Yours', clash: 'Busy', limit: 'Limit' }

export function SlotLegend() {
  const items = [
    ['Available', 'bg-emerald-glow/50'],
    ['Your booking', 'bg-lime'],
    ['Booked / unavailable', 'bg-white/15'],
  ]
  return (
    <div className="flex flex-wrap gap-4 text-xs text-mist">
      {items.map(([l, c]) => (
        <span key={l} className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${c}`} />
          {l}
        </span>
      ))}
    </div>
  )
}

export default function SlotGrid({ slots, onPick, limitReached }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      {slots.map((s, i) => {
        const status = s.status === 'available' && limitReached ? 'limit' : s.status
        const clickable = status === 'available'
        return (
          <button
            key={s.label}
            type="button"
            disabled={!clickable}
            onClick={() => clickable && onPick(s)}
            style={{ animationDelay: `${i * 18}ms` }}
            className={`flex animate-rise flex-col items-start rounded-2xl border px-3.5 py-3 text-left transition duration-200 ${STYLES[status]}`}
            aria-label={`${s.label} ${LABEL[status]}`}
          >
            <span className="font-mono text-base font-medium tracking-tight">{s.label}</span>
            <span className="mt-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.16em] opacity-80">
              {status === 'mine' && <Star className="h-3 w-3 fill-current" />}
              {status === 'limit' && <Lock className="h-3 w-3" />}
              {LABEL[status]}
            </span>
          </button>
        )
      })}
    </div>
  )
}
