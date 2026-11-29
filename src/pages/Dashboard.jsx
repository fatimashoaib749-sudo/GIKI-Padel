import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, CalendarPlus, Clock, Users } from 'lucide-react'
import SlotFinder from '../components/SlotFinder'
import UsageMeter from '../components/UsageMeter'
import CourtCard from '../components/CourtCard'
import { bookingState } from '../components/BookingCard'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import * as API from '../lib/API'
import { IMAGES } from '../lib/images'
import { bookingPrice, formatPKR, totalFor } from '../lib/pricing'
import {
  bookingDays, DAILY_LIMIT_MINUTES, formatLongDate, formatMediumDate, formatRange, greeting, pktDate, relativeDayLabel, timeUntil,
} from '../lib/time'

export default function Dashboard() {
  const { profile } = useAuth()
  const toast = useToast()
  const [bookings, setBookings] = useState(null)
  const [courts, setCourts] = useState([])
  const days = useMemo(() => bookingDays(), [])

  useEffect(() => {
    API.listMyBookings().then(({ data, error }) => {
      if (error) toast.error(error)
      setBookings(data ?? [])
    })
    API.listCourts().then(({ data }) => setCourts(data ?? []))
  }, [toast])

  const upcoming = (bookings ?? []).filter((b) => ['upcoming', 'live'].includes(bookingState(b)))
  const next = upcoming[0]
  const usage = Object.fromEntries(days.map((d) => [d, 0]))
  for (const b of upcoming) {
    const d = pktDate(b.start_time)
    if (d in usage) usage[d] += (new Date(b.end_time) - new Date(b.start_time)) / 60000
  }
  const played = (bookings ?? []).filter((b) => bookingState(b) === 'completed').length
  const firstName = profile?.full_name?.split(' ')[0] ?? 'player'

  return (
    <div className="space-y-6">
      <header className="animate-rise">
        <p className="eyebrow">{formatLongDate(new Date())}</p>
        <h1 className="display mt-3 text-5xl text-white sm:text-7xl">
          {greeting()},<br className="sm:hidden" /> <span className="font-serif font-normal italic text-lime">{firstName}.</span>
        </h1>
      </header>

      {/* Bento */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Next game */}
        <section className="relative min-h-[300px] overflow-hidden rounded-[30px] border border-white/10 lg:col-span-8" aria-label="Next booking">
          <img src={IMAGES.hero} alt="" className="photo-tint absolute inset-0 h-full w-full object-cover object-right" />
          <div className="absolute inset-0 bg-gradient-to-r from-obsidian via-obsidian/75 to-obsidian/10" />
          <div className="relative flex h-full flex-col justify-between p-6 sm:p-8">
            {bookings === null ? (
              <div className="skeleton h-40 rounded-2xl" />
            ) : next ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="eyebrow !text-lime">Next game · {timeUntil(next.start_time)}</span>
                  <span className="rounded-full border border-lime/30 bg-lime/10 px-3 py-1 font-mono text-[11px] text-lime">CONFIRMED</span>
                </div>
                <div className="mt-10">
                  <p className="display text-5xl text-white sm:text-7xl">{next.court?.name}</p>
                  <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-chrome">
                    <span className="text-lg font-semibold text-white">{relativeDayLabel(pktDate(next.start_time))}</span>
                    <span className="flex items-center gap-1.5 font-mono"><Clock className="h-4 w-4 text-lime" />{formatRange(next.start_time, next.end_time)}</span>
                    <span className="flex items-center gap-1.5"><Users className="h-4 w-4 text-lime" />{next.players} players</span>
                    <span className="font-semibold text-lime">{formatPKR(bookingPrice(next))}</span>
                  </p>
                </div>
                <Link to="/bookings" className="mt-8 inline-flex w-fit items-center gap-2 text-sm font-semibold text-white hover:text-lime">
                  Manage booking <ArrowUpRight className="h-4 w-4" />
                </Link>
              </>
            ) : (
              <>
                <span className="eyebrow">No games scheduled</span>
                <div className="mt-8">
                  <p className="display text-5xl text-white sm:text-6xl">The court is <span className="font-serif font-normal italic text-lime">calling.</span></p>
                  <p className="mt-3 max-w-md text-chrome/80">You have nothing booked in the next seven days. Grab a slot before it's gone.</p>
                </div>
                <Link to="/book" className="btn-primary mt-8 w-fit"><CalendarPlus className="h-4 w-4" /> Book a court</Link>
              </>
            )}
          </div>
        </section>

        {/* Stats */}
        <section className="glass flex flex-col gap-6 rounded-[30px] p-6 lg:col-span-4" aria-label="Your stats">
          <div className="grid grid-cols-2 gap-3">
            <Stat value={bookings ? upcoming.length : '–'} label="Upcoming" />
            <Stat value={bookings ? played : '–'} label="Games played" />
          </div>
          <div className="flex items-baseline justify-between rounded-2xl bg-white/[0.04] px-4 py-3">
            <span className="text-xs text-mist">Upcoming total</span>
            <span className="text-lg font-extrabold tracking-tight text-lime">{bookings ? formatPKR(totalFor(upcoming).total) : '–'}</span>
          </div>
          <p className="-mt-3 text-[11px] text-mist">Rs. 3,000 per 60-min slot · Mon–Fri 07:00–23:00</p>
          <div className="chrome-line" />
          <div className="space-y-4">
            <p className="eyebrow">Daily allowance · 2h</p>
            <UsageMeter used={usage[days[0]] ?? 0} limit={DAILY_LIMIT_MINUTES} label="Today" />
            <UsageMeter used={usage[days[1]] ?? 0} limit={DAILY_LIMIT_MINUTES} label="Tomorrow" />
          </div>
          <Link to="/book" className="btn-primary mt-auto w-full">Book now <ArrowRight className="h-4 w-4" /></Link>
        </section>
      </div>

      <SlotFinder compact />

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Upcoming list */}
        <section className="glass rounded-[30px] p-6 lg:col-span-5" aria-labelledby="upcoming-title">
          <div className="mb-4 flex items-center justify-between">
            <h2 id="upcoming-title" className="text-lg font-bold text-white">Coming up</h2>
            <Link to="/bookings" className="text-xs text-mist hover:text-white">View all →</Link>
          </div>
          {bookings === null ? (
            <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="skeleton h-14 rounded-2xl" />)}</div>
          ) : upcoming.length === 0 ? (
            <p className="text-sm text-mist">Nothing yet. Your next bookings will show up here.</p>
          ) : (
            <ul className="divide-y divide-white/5">
              {upcoming.slice(0, 4).map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold text-white">{b.court?.name}</p>
                    <p className="text-xs text-mist">{formatMediumDate(b.start_time)}</p>
                  </div>
                  <span className="rounded-full bg-white/[0.06] px-3 py-1 font-mono text-xs text-chrome">{formatRange(b.start_time, b.end_time)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Courts */}
        <section className={`grid gap-4 lg:col-span-7 ${courts.length > 1 ? 'sm:grid-cols-2' : ''}`} aria-label="Court">
          {courts.map((c, i) => (
            <Link key={c.id} to={`/book?court=${c.id}`}>
              <CourtCard court={c} index={i} compact />
            </Link>
          ))}
        </section>
      </div>
    </div>
  )
}

function Stat({ value, label }) {
  return (
    <div className="rounded-2xl bg-white/[0.04] p-4">
      <p className="display text-4xl text-white">{value}</p>
      <p className="mt-1 text-xs text-mist">{label}</p>
    </div>
  )
}
