import { formatDayNum, formatMonth, formatWeekday, pktDate, ymdToDate } from '../lib/time'

/** Seven-day strip. Days for which isOpen(day) is false (weekends) are shown as Closed and cannot be picked. */
export default function DateStrip({ days, value, onChange, usage = {}, limit = 120, isOpen = () => true }) {
  const today = pktDate()
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
      <div className="grid min-w-[560px] grid-cols-7 gap-2 sm:min-w-0" role="radiogroup" aria-label="Choose a date">
        {days.map((d) => {
          const date = ymdToDate(d)
          const active = d === value
          const open = isOpen(d)
          const used = usage[d] ?? 0
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={active}
              aria-disabled={!open}
              disabled={!open}
              title={open ? undefined : 'Closed on weekends'}
              onClick={() => open && onChange(d)}
              className={`flex flex-col items-center rounded-2xl border px-2 py-3 transition duration-200 ${
                !open
                  ? 'cursor-not-allowed border-white/5 bg-transparent text-mist/40'
                  : active
                    ? 'border-lime bg-lime text-obsidian shadow-[0_15px_40px_-15px_rgb(212_255_58/0.7)]'
                    : 'border-white/10 bg-white/[0.03] text-white hover:border-white/25 hover:bg-white/[0.06]'
              }`}
            >
              <span className={`font-mono text-[10px] tracking-[0.18em] ${active && open ? 'text-obsidian/70' : open ? 'text-mist' : ''}`}>
                {d === today ? 'TODAY' : formatWeekday(date).toUpperCase()}
              </span>
              <span className={`mt-1 text-2xl font-extrabold tracking-tight ${!open ? 'line-through decoration-white/20' : ''}`}>{formatDayNum(date)}</span>
              <span className={`text-[11px] ${active && open ? 'text-obsidian/70' : open ? 'text-mist' : ''}`}>{formatMonth(date)}</span>
              {open ? (
                <span className="mt-2 flex gap-1" title={`${used / 60} of ${limit / 60} hours booked`}>
                  {Array.from({ length: limit / 60 }, (_, i) => (
                    <span
                      key={i}
                      className={`h-1 w-3 rounded-full ${
                        i < used / 60 ? (active ? 'bg-obsidian' : 'bg-lime') : active ? 'bg-obsidian/20' : 'bg-white/15'
                      }`}
                    />
                  ))}
                </span>
              ) : (
                <span className="mt-1.5 text-[9px] font-semibold uppercase tracking-[0.16em]">Closed</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
