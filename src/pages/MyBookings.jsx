import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarPlus, Ticket } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import BookingCard, { bookingState } from '../components/BookingCard'
import Modal from '../components/Modal'
import Spinner from '../components/Spinner'
import { useToast } from '../components/Toast'
import * as API from '../lib/API'
import { formatLongDate, formatRange } from '../lib/time'
import { bookingPrice, formatPKR, totalFor } from '../lib/pricing'

const TABS = [
  ['upcoming', 'Upcoming'],
  ['past', 'Past'],
  ['cancelled', 'Cancelled'],
]

export default function MyBookings() {
  const [bookings, setBookings] = useState(null)
  const [tab, setTab] = useState('upcoming')
  const [toCancel, setToCancel] = useState(null)
  const [cancelling, setCancelling] = useState(false)
  const toast = useToast()

  const load = useCallback(async () => {
    const { data, error } = await API.listMyBookings()
    if (error) toast.error(error)
    setBookings(data ?? [])
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const groups = useMemo(() => {
    const g = { upcoming: [], past: [], cancelled: [] }
    for (const b of bookings ?? []) {
      const s = bookingState(b)
      if (s === 'cancelled') g.cancelled.push(b)
      else if (s === 'completed') g.past.push(b)
      else g.upcoming.push(b)
    }
    g.past.reverse()
    g.cancelled.reverse()
    return g
  }, [bookings])

  async function confirmCancel() {
    setCancelling(true)
    const { error } = await API.cancelBooking(toCancel.id)
    setCancelling(false)
    if (error) toast.error(error)
    else toast.success('Booking cancelled. The slot is free for others again.')
    setToCancel(null)
    load()
  }

  const list = groups[tab]
  const upcomingTotal = totalFor(groups.upcoming)

  return (
    <div>
      <PageHeader eyebrow="Your schedule" title="My" accent="bookings.">
        <Link to="/book" className="btn-primary"><CalendarPlus className="h-4 w-4" /> New booking</Link>
      </PageHeader>

      <div className="mb-6 inline-flex rounded-full border border-white/10 bg-white/[0.03] p-1" role="tablist" aria-label="Booking filter">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded-full px-4 py-2 text-sm font-medium transition sm:px-5 ${tab === k ? 'bg-white text-obsidian' : 'text-mist hover:text-white'}`}>
            {l} <span className="ml-1 font-mono text-xs opacity-60">{bookings ? groups[k].length : '·'}</span>
          </button>
        ))}
      </div>

      {bookings !== null && tab === 'upcoming' && upcomingTotal.slots > 0 && (
        <div className="glass mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[20px] px-5 py-4">
          <span className="text-sm text-mist">
            {upcomingTotal.slots} upcoming slot{upcomingTotal.slots > 1 ? 's' : ''} × {formatPKR(upcomingTotal.total / upcomingTotal.slots)}
          </span>
          <span className="text-lg font-extrabold tracking-tight text-white">
            Total <span className="text-lime">{formatPKR(upcomingTotal.total)}</span>
          </span>
        </div>
      )}

      {bookings === null ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-28 rounded-[24px]" />)}</div>
      ) : list.length === 0 ? (
        <div className="glass flex flex-col items-center rounded-[28px] px-6 py-16 text-center">
          <Ticket className="h-10 w-10 text-lime" />
          <p className="mt-4 text-xl font-bold text-white">
            {tab === 'upcoming' ? 'No upcoming games' : tab === 'past' ? 'No past games yet' : 'No cancelled bookings'}
          </p>
          <p className="mt-2 max-w-sm text-sm text-mist">
            {tab === 'upcoming' ? 'The court is waiting. Grab a weekday slot in the next seven days.' : 'Your history will show up here.'}
          </p>
          {tab === 'upcoming' && <Link to="/book" className="btn-primary mt-6">Book a court</Link>}
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((b, i) => <BookingCard key={b.id} booking={b} index={i} onCancel={setToCancel} />)}
        </div>
      )}

      <Modal open={Boolean(toCancel)} onClose={() => !cancelling && setToCancel(null)} title="Cancel this booking?">
        {toCancel && (
          <>
            <p className="text-mist">
              <span className="font-semibold text-white">{toCancel.court?.name}</span> on {formatLongDate(toCancel.start_time)},{' '}
              <span className="font-mono">{formatRange(toCancel.start_time, toCancel.end_time)}</span> ({formatPKR(bookingPrice(toCancel))}). The slot will be released to other players. This can't be undone.
            </p>
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              <button className="btn-ghost" onClick={() => setToCancel(null)} disabled={cancelling}>Keep booking</button>
              <button className="btn-danger" onClick={confirmCancel} disabled={cancelling}>
                {cancelling && <Spinner />} {cancelling ? 'Cancelling…' : 'Yes, cancel it'}
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  )
}
