import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Sparkles, Wand2 } from 'lucide-react'
import Spinner from './Spinner'
import * as API from '../lib/API'
import { formatMediumDate, formatRange, pktDate, relativeDayLabel } from '../lib/time'
import { formatPKR, DEFAULT_PRICE_PER_SLOT_PKR } from '../lib/pricing'

const EXAMPLES = [
  'Tomorrow evening after 6pm',
  'Earliest free slot this week',
  'A morning game on Friday',
  'Two back-to-back hours on Friday',
]

export default function SlotFinder({ compact = false }) {
  const [prompt, setPrompt] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const navigate = useNavigate()

  async function ask(text = prompt) {
    const q = text.trim()
    if (q.length < 3) return setError('Tell the finder what you are looking for (at least 3 characters).')
    setPrompt(q)
    setLoading(true)
    setError(null)
    setResult(null)
    const { data, error: err } = await API.askSlotFinder(q)
    setLoading(false)
    if (err) return setError(err)
    setResult(data)
  }

  function book(s) {
    const params = new URLSearchParams({ court: s.court_id, date: pktDate(s.start_time), time: s.start_time })
    navigate(`/book?${params}`)
  }

  return (
    <section className="relative overflow-hidden rounded-[30px] border border-white/10 bg-gradient-to-br from-forest-800 via-forest-950 to-obsidian p-5 sm:p-8">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-lime/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 left-10 h-72 w-72 rounded-full bg-emerald-glow/10 blur-3xl" />

      <div className="relative">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-lime text-obsidian"><Sparkles className="h-5 w-5" /></span>
          <div>
            <p className="eyebrow">Gemini · Smart Slot Finder</p>
            <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">Describe your game. We'll find the court.</h2>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask()
          }}
          className="mt-6 flex flex-col gap-3 sm:flex-row"
        >
          <label htmlFor="finder-prompt" className="sr-only">What are you looking for?</label>
          <input
            id="finder-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            maxLength={300}
            placeholder="e.g. “Tomorrow after 5pm, an hour with friends”"
            className="field flex-1 !rounded-full !px-5"
          />
          <button type="submit" className="btn-primary shrink-0" disabled={loading}>
            {loading ? <Spinner /> : <Wand2 className="h-4 w-4" />}
            {loading ? 'Finding…' : 'Find slots'}
          </button>
        </form>

        {!result && !loading && (
          <div className="mt-4 flex flex-wrap gap-2">
            {EXAMPLES.slice(0, compact ? 2 : 4).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => ask(ex)}
                className="rounded-full border border-white/10 px-3.5 py-1.5 text-xs text-mist transition hover:border-lime/50 hover:text-white"
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        {loading && (
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {[0, 1, 2].map((i) => <div key={i} className="skeleton h-36 rounded-2xl" />)}
          </div>
        )}

        {error && <p className="mt-5 rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">{error}</p>}

        {result && (
          <div className="mt-6 animate-fade">
            <p className="mb-4 max-w-2xl text-sm leading-relaxed text-chrome">{result.summary}</p>
            {result.suggestions.length === 0 ? (
              <p className="text-sm text-mist">No matching free slots in the next 7 days. Try a different time.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {result.suggestions.map((s, i) => (
                  <article
                    key={`${s.court_id}-${s.start_time}`}
                    style={{ animationDelay: `${i * 80}ms` }}
                    className="glass flex animate-rise flex-col rounded-2xl p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] tracking-[0.2em] text-lime">PICK {String(i + 1).padStart(2, '0')}</span>
                      <span className="text-xs text-mist">{s.court_name}</span>
                    </div>
                    <p className="mt-3 text-lg font-bold text-white">{relativeDayLabel(pktDate(s.start_time))}</p>
                    <p className="font-mono text-sm text-chrome">{formatMediumDate(s.start_time)} · {formatRange(s.start_time, s.end_time)}</p>
                    <p className="mt-1 text-sm font-semibold text-lime">{formatPKR(s.price_pkr ?? DEFAULT_PRICE_PER_SLOT_PKR)}</p>
                    <p className="mt-3 flex-1 text-xs leading-relaxed text-mist">{s.reason}</p>
                    <button onClick={() => book(s)} className="btn-primary mt-4 !py-2.5">
                      Book this <ArrowRight className="h-4 w-4" />
                    </button>
                  </article>
                ))}
              </div>
            )}
            <button onClick={() => { setResult(null); setPrompt('') }} className="mt-4 text-xs text-mist underline-offset-4 hover:text-white hover:underline">
              Ask something else
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
