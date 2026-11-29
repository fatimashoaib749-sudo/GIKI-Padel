import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, CalendarDays, MousePointerClick, ShieldCheck, Sparkles, Timer, Trophy } from 'lucide-react'
import Logo, { BallMark } from '../components/Logo'
import CourtCard from '../components/CourtCard'
import { useAuth } from '../context/AuthContext'
import { formatPKR, DEFAULT_PRICE_PER_SLOT_PKR } from '../lib/pricing'
import { IMAGES } from '../lib/images'
import * as API from '../lib/API'

const TICKER = ['Book in seconds', 'Seven-day calendar', 'AI slot finder', 'Zero double bookings', 'Rs. 3,000 per hour', 'Mon — Fri · 07:00 — 23:00']

export default function Landing() {
  const { user } = useAuth()
  const [courts, setCourts] = useState(null)

  useEffect(() => {
    API.listCourts().then(({ data }) => setCourts(data ?? []))
  }, [])

  const primaryTo = user ? '/book' : '/signup'

  return (
    <div className="overflow-x-clip">
      {/* ===== Nav ===== */}
      <header className="fixed inset-x-0 top-0 z-50 px-4 pt-4 sm:px-6">
        <div className="glass mx-auto flex max-w-7xl items-center justify-between rounded-full py-2.5 pl-5 pr-2.5">
          <Logo />
          <nav className="hidden items-center gap-8 text-sm text-mist md:flex" aria-label="Sections">
            <a href="#courts" className="transition hover:text-white">The court</a>
            <a href="#how" className="transition hover:text-white">How it works</a>
            <a href="#ai" className="transition hover:text-white">AI Finder</a>
            <a href="#rules" className="transition hover:text-white">Fair play</a>
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <Link to="/dashboard" className="btn-primary !py-2.5">Dashboard <ArrowRight className="h-4 w-4" /></Link>
            ) : (
              <>
                <Link to="/login" className="hidden rounded-full px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/10 sm:block">Sign in</Link>
                <Link to="/signup" className="btn-primary !py-2.5">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ===== Hero ===== */}
      <section className="relative min-h-[100svh] pt-28 sm:pt-32">
        <div className="absolute inset-0 grid-bg [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        {/* Photo panel, asymmetric */}
        <div className="absolute right-0 top-0 h-[62svh] w-full [mask-image:linear-gradient(to_bottom,black_75%,transparent)] md:h-full md:w-[58%] md:[mask-image:none]">
          <img src={IMAGES.hero} alt="Two players in a padel rally" className="photo-tint h-full w-full object-cover md:[clip-path:polygon(18%_0,100%_0,100%_100%,0_100%)]" fetchPriority="high" />
          <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/50 to-transparent md:bg-gradient-to-r md:from-obsidian md:via-obsidian/30 md:to-transparent" />
          <div className="absolute inset-0 bg-emerald-900/20 mix-blend-color" />
        </div>

        <div className="relative mx-auto flex max-w-7xl flex-col px-4 sm:px-6">
          <div className="mt-[30svh] max-w-3xl md:mt-16">
            <p className="eyebrow animate-rise flex items-center gap-3">
              <span className="h-px w-10 bg-lime" /> GIKI Padel Court · Topi
            </p>
            <h1 className="display mt-6 animate-rise text-[clamp(4rem,14vw,11rem)] text-white [animation-delay:80ms]">
              <span className="chrome-text block">Own</span>
              <span className="block">the <span className="font-serif font-normal italic tracking-tight text-lime">court.</span></span>
            </h1>
            <p className="mt-6 max-w-xl animate-rise text-base leading-relaxed text-chrome/90 [animation-delay:160ms] sm:text-lg">
              Reserve the GIKI padel court in three taps. Live availability, a seven-day calendar and an AI that finds the slot that fits your day. Just <span className="whitespace-nowrap">{formatPKR(DEFAULT_PRICE_PER_SLOT_PKR)}</span> per hour.
            </p>
            <div className="mt-8 flex animate-rise flex-wrap gap-3 [animation-delay:240ms]">
              <Link to={primaryTo} className="btn-primary !px-7 !py-4 text-base">
                Book a court <ArrowRight className="h-5 w-5" />
              </Link>
              <a href="#courts" className="btn-ghost !px-7 !py-4 text-base">See the court</a>
            </div>
          </div>

          {/* Spec strip */}
          <dl className="mt-14 grid max-w-3xl animate-rise grid-cols-2 gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/10 [animation-delay:320ms] sm:grid-cols-4">
            {[
              ['Rs. 3,000', 'Per 60-min slot'],
              ['07—23', 'Mon – Fri'],
              ['Sat · Sun', 'Closed'],
              ['7 days', 'Booking window'],
            ].map(([v, l]) => (
              <div key={l} className="bg-obsidian/80 px-5 py-4 backdrop-blur">
                <dt className="eyebrow">{l}</dt>
                <dd className="mt-1 text-2xl font-extrabold tracking-tight text-white">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Floating ticket (illustrative) */}
        <div className="absolute bottom-24 right-10 hidden w-72 animate-float lg:block xl:right-24" aria-hidden="true">
          <div className="glass rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className="eyebrow !text-lime">Booking pass</span>
              <BallMark className="h-6 w-6" />
            </div>
            <p className="mt-4 text-3xl font-extrabold tracking-tight text-white">Court 1</p>
            <p className="font-mono text-sm text-chrome">18:00 — 19:00 PKT</p>
            <div className="chrome-line my-4" />
            <div className="flex justify-between text-xs text-mist">
              <span>4 players</span>
              <span className="text-lime">Rs. 3,000 · Confirmed ✓</span>
            </div>
          </div>
        </div>
      </section>

      {/* ===== Ticker ===== */}
      <div className="relative border-y border-white/10 bg-lime py-4 text-obsidian">
        <div className="flex w-max animate-marquee gap-10 whitespace-nowrap">
          {[...TICKER, ...TICKER, ...TICKER, ...TICKER].map((t, i) => (
            <span key={i} className="flex items-center gap-10 text-lg font-extrabold uppercase tracking-tight">
              {t} <span className="font-serif text-2xl font-normal italic">✦</span>
            </span>
          ))}
        </div>
      </div>

      {/* ===== Courts ===== */}
      <section id="courts" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-24 sm:px-6 sm:py-32">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <p className="eyebrow">01 — The court</p>
            <h2 className="display mt-4 text-5xl text-white sm:text-6xl">
              One court. <span className="font-serif font-normal italic text-lime">Zero</span> clashes.
            </h2>
            <p className="mt-5 text-mist">
              Every slot you see is live from the database. When it's yours, it's yours: the system makes double booking impossible. Open Monday to Friday, 07:00–23:00, at Rs. 3,000 per 60-minute slot.
            </p>
            <Link to={primaryTo} className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-white underline-offset-8 hover:underline">
              See availability <ArrowUpRight className="h-4 w-4 text-lime" />
            </Link>
          </div>
          <div className="grid gap-5 md:col-span-8">
            {courts === null
              ? <div className="skeleton h-72 rounded-[26px]" />
              : courts.length === 0
                ? <p className="text-mist sm:col-span-2">Courts will appear here once the app is connected to Supabase.</p>
                : courts.map((c, i) => (
                  <Link key={c.id} to={user ? `/book?court=${c.id}` : '/signup'}>
                    <CourtCard court={c} index={i} />
                  </Link>
                ))}
          </div>
        </div>
      </section>

      {/* ===== How it works ===== */}
      <section id="how" className="relative scroll-mt-24 border-t border-white/10 bg-forest-950/60">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-24 sm:px-6 sm:py-32 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="eyebrow">02 — How it works</p>
            <h2 className="display mt-4 text-5xl text-white sm:text-7xl">
              Three taps <br />to <span className="font-serif font-normal italic text-lime">game time.</span>
            </h2>
            <div className="relative mt-10 hidden h-80 overflow-hidden rounded-[28px] lg:block">
              <img src={IMAGES.rackets} alt="Padel rackets and balls on court" loading="lazy" className="photo-tint h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-obsidian/80 to-transparent" />
            </div>
          </div>
          <ol className="space-y-4 lg:col-span-7 lg:pt-24">
            {[
              [MousePointerClick, 'Open the court', 'One court, Court 1. Hours, open days and the Rs. 3,000 slot price are right on the card.'],
              [CalendarDays, 'Choose a weekday & slot', 'Swipe through the next seven days (Monday to Friday). Open slots glow green; booked ones are struck out.'],
              [Trophy, 'Confirm & play', 'Add your squad size, confirm, done. Plans changed? Cancel any time before kick-off.'],
            ].map(([Icon, title, text], i) => (
              <li key={title} className="glass card-hover group flex gap-5 rounded-[26px] p-6 sm:p-8">
                <span className="display text-6xl text-white/10 transition group-hover:text-lime sm:text-7xl">0{i + 1}</span>
                <div>
                  <h3 className="flex items-center gap-2 text-xl font-bold text-white"><Icon className="h-5 w-5 text-emerald-glow" />{title}</h3>
                  <p className="mt-2 text-mist">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ===== AI ===== */}
      <section id="ai" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-24 sm:px-6 sm:py-32">
        <div className="relative overflow-hidden rounded-[36px] border border-white/10 bg-gradient-to-br from-forest-800 via-forest-950 to-obsidian p-6 sm:p-12">
          <div className="pointer-events-none absolute -right-20 -top-20 h-96 w-96 rounded-full bg-lime/15 blur-3xl" />
          <div className="relative grid items-center gap-10 lg:grid-cols-2">
            <div>
              <p className="eyebrow flex items-center gap-2"><Sparkles className="h-3.5 w-3.5 text-lime" /> 03 — Powered by Gemini</p>
              <h2 className="display mt-4 text-5xl text-white sm:text-6xl">
                Just say <span className="font-serif font-normal italic text-lime">when.</span>
              </h2>
              <p className="mt-5 max-w-lg text-mist">
                Type “tomorrow after class” or “an early game on Friday”. The Smart Slot Finder reads the live calendar and suggests three
                slots that are genuinely free. Every suggestion is double-checked against real availability, and nothing is booked until you tap confirm.
              </p>
              <Link to={user ? '/finder' : '/signup'} className="btn-primary mt-8">
                Try the Slot Finder <Sparkles className="h-4 w-4" />
              </Link>
            </div>
            <div className="space-y-3" aria-hidden="true">
              <div className="ml-auto w-fit max-w-xs rounded-3xl rounded-br-md bg-white px-5 py-3 text-sm font-medium text-obsidian">
                Tomorrow evening, after 6pm 🎾
              </div>
              {[
                ['Court 1', '18:00 — 19:00', 'Right after your 6pm cut-off · Rs. 3,000'],
                ['Court 1', '19:00 — 20:00', 'An hour later if you need to warm up · Rs. 3,000'],
              ].map(([c, t, r], i) => (
                <div key={c} className="glass flex items-center gap-4 rounded-3xl p-4" style={{ marginLeft: `${i * 24}px` }}>
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-lime font-mono text-xs font-bold text-obsidian">0{i + 1}</span>
                  <div>
                    <p className="font-bold text-white">{c} · <span className="font-mono font-normal">{t}</span></p>
                    <p className="text-xs text-mist">{r}</p>
                  </div>
                </div>
              ))}
              <p className="pl-2 font-mono text-[11px] text-mist">Illustration · real suggestions come from live availability</p>
            </div>
          </div>
        </div>
      </section>

      {/* ===== Fair play ===== */}
      <section id="rules" className="mx-auto max-w-7xl scroll-mt-24 px-4 pb-24 sm:px-6 sm:pb-32">
        <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="eyebrow">04 — Fair play, built in</p>
            <h2 className="display mt-4 text-5xl text-white sm:text-6xl">Rules the <span className="font-serif font-normal italic text-lime">database</span> enforces.</h2>
          </div>
          <p className="max-w-sm text-mist">Not just the website. These rules live inside the database, so nobody can skip the queue.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [Timer, 'Mon–Fri', '07:00–23:00, one-hour slots. Weekends closed.'],
            [CalendarDays, '7 days', 'Book up to a week ahead, never further.'],
            [Trophy, '2 h / day', 'A daily cap so everyone gets court time.'],
            [ShieldCheck, '0 clashes', 'Overlapping bookings are impossible.'],
          ].map(([Icon, big, text]) => (
            <div key={big} className="glass card-hover rounded-[26px] p-6">
              <Icon className="h-6 w-6 text-lime" />
              <p className="display mt-8 text-4xl text-white">{big}</p>
              <p className="mt-2 text-sm text-mist">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ===== Final CTA ===== */}
      <section className="relative mx-4 mb-6 overflow-hidden rounded-[36px] sm:mx-6">
        <img src={IMAGES.action} alt="" loading="lazy" className="photo-tint absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-obsidian via-obsidian/80 to-obsidian/30" />
        <div className="relative mx-auto max-w-7xl px-6 py-24 sm:px-12 sm:py-32">
          <h2 className="display max-w-2xl text-5xl text-white sm:text-7xl">
            Your next rally <span className="font-serif font-normal italic text-lime">starts here.</span>
          </h2>
          <Link to={primaryTo} className="btn-primary mt-10 !px-8 !py-4 text-base">
            {user ? 'Book a court' : 'Create your free account'} <ArrowRight className="h-5 w-5" />
          </Link>
        </div>
      </section>

      <footer className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 text-xs text-mist sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Logo />
        <p>Built for Microsoft Club GIKI · Code2Launch. Photography from Unsplash.</p>
        <p className="font-mono">© {new Date().getFullYear()} GIKI Padel</p>
      </footer>
    </div>
  )
}
