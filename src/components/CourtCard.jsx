import { Check, Clock, Sun, Warehouse } from 'lucide-react'
import { courtImage } from '../lib/images'
import { openDaysLabel } from '../lib/time'
import { formatPKR, slotPrice } from '../lib/pricing'

export default function CourtCard({ court, index = 0, selected = false, onSelect, compact = false }) {
  const Surface = court.surface === 'indoor' ? Warehouse : Sun
  const Tag = onSelect ? 'button' : 'div'
  return (
    <Tag
      type={onSelect ? 'button' : undefined}
      onClick={onSelect ? () => onSelect(court) : undefined}
      aria-pressed={onSelect ? selected : undefined}
      className={`group relative block w-full overflow-hidden rounded-[26px] border text-left transition duration-300 ${
        selected
          ? 'border-lime shadow-[0_0_0_1px_var(--color-lime),0_30px_60px_-30px_rgb(212_255_58/0.5)]'
          : 'border-white/10 hover:border-white/25'
      } ${onSelect ? 'cursor-pointer hover:-translate-y-1' : ''}`}
    >
      <div className={`relative ${compact ? 'h-36' : 'h-52 sm:h-60'}`}>
        <img
          src={courtImage(court, index)}
          alt=""
          loading="lazy"
          className="photo-tint absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/40 to-emerald-900/10" />
        <span className="absolute left-4 top-4 font-mono text-[11px] tracking-[0.2em] text-white/80">
          {String(index + 1).padStart(2, '0')} / COURT
        </span>
        {selected && (
          <span className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-lime text-obsidian">
            <Check className="h-4 w-4" strokeWidth={3} />
          </span>
        )}
        <div className="absolute inset-x-4 bottom-4">
          <h3 className="display text-3xl text-white sm:text-4xl">{court.name}</h3>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-forest-950/80 px-4 py-3.5 text-xs text-mist">
        <span className="flex items-center gap-1.5 capitalize">
          <Surface className="h-3.5 w-3.5 text-emerald-glow" />
          {court.surface}
        </span>
        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-emerald-glow" />
          {openDaysLabel(court)} · {court.open_time.slice(0, 5)}–{court.close_time.slice(0, 5)}
        </span>
        <span className="font-mono">{court.slot_minutes} MIN</span>
        <span className="ml-auto rounded-full bg-lime/15 px-2.5 py-0.5 font-semibold text-lime">
          {formatPKR(slotPrice(court))} <span className="font-normal text-lime/70">/ slot</span>
        </span>
      </div>
    </Tag>
  )
}
