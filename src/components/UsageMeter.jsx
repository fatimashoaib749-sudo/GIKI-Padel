export default function UsageMeter({ used = 0, limit = 120, label = 'Today' }) {
  const pct = Math.min(100, (used / limit) * 100)
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-xs">
        <span className="text-mist">{label}</span>
        <span className="font-mono text-white">
          {used / 60}h <span className="text-mist">/ {limit / 60}h</span>
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-white/[0.07]"
        role="progressbar"
        aria-label={`${label} usage`}
        aria-valuenow={used}
        aria-valuemin={0}
        aria-valuemax={limit}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-glow to-lime transition-[width] duration-700"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
