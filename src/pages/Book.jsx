import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import CourtCard from '../components/CourtCard'
import DateStrip from '../components/DateStrip'
import SlotGrid, { SlotLegend } from '../components/SlotGrid'
import UsageMeter from '../components/UsageMeter'
import BookingConfirmModal from '../components/BookingConfirmModal'
import { useToast } from '../components/Toast'
import * as API from '../lib/API'
import { bookingDays, DAILY_LIMIT_MINUTES, formatLongDate, isOpenDay, openDaysLabel, ymdToDate } from '../lib/time'
import { formatPKR, priceForSlots, slotPrice } from '../lib/pricing'

export default function Book() {
  const [params, setParams] = useSearchParams()
  const toast = useToast()
  const days = useMemo(() => bookingDays(), [])
  const [courts, setCourts] = useState(null)
  const [availability, setAvailability] = useState(null)
  const [usage, setUsage] = useState({})
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [picked, setPicked] = useState(null)
  const [refreshKey, setRefreshKey] = useState(0)

  const court = courts?.find((c) => c.id === params.get('court')) ?? courts?.[0] ?? null
  const firstOpenDay = days.find((d) => isOpenDay(court, d)) ?? days[0]
  const requested = params.get('date')
  const day = days.includes(requested) && isOpenDay(court, requested) ? requested : firstOpenDay
  const pendingTime = params.get('time')

  const update = useCallback(
    (patch) => {
      const next = new URLSearchParams(params)
      Object.entries(patch).forEach(([k, v]) => (v == null ? next.delete(k) : next.set(k, v)))
      setParams(next, { replace: true })
    },
    [params, setParams],
  )

  useEffect(() => {
    API.listCourts().then(({ data, error }) => {
      if (error) toast.error(error)
      setCourts(data ?? [])
    })
  }, [toast])

  // Weekly usage dots on the date strip
  useEffect(() => {
    API.getDailyUsage(days).then(({ data }) => data && setUsage(data.usage))
  }, [days, refreshKey])

  // Slots for the selected court + day
  useEffect(() => {
    if (!court) return
    let active = true
    setLoadingSlots(true)
    API.getAvailability(court, day).then(({ data, error }) => {
      if (!active) return
      setLoadingSlots(false)
      if (error) return toast.error(error)
      setAvailability(data)
    })
    return () => {
      active = false
    }
  }, [court, day, refreshKey, toast])

  // Re-check availability when the tab regains focus (someone may have booked meanwhile)
  useEffect(() => {
    const onFocus = () => setRefreshKey((k) => k + 1)
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  // Deep link from the AI Slot Finder: ?court=…&date=…&time=ISO
  useEffect(() => {
    if (!pendingTime || !availability || loadingSlots) return
    const target = availability.slots.find((s) => s.start.getTime() === new Date(pendingTime).getTime())
    const limitReached = availability.usedMinutes >= availability.limitMinutes
    if (target && target.status === 'available' && !limitReached) setPicked(target)
    else toast.error('That suggested slot is no longer available. Pick another one below.')
    update({ time: null })
  }, [pendingTime, availability, loadingSlots, toast, update])

  const used = availability?.usedMinutes ?? usage[day] ?? 0
  const price = slotPrice(court)
  const slotsBookedThisDay = Math.round(used / (court?.slot_minutes ?? 60))
  const limitReached = used >= DAILY_LIMIT_MINUTES
  const freeCount = availability?.slots.filter((s) => s.status === 'available').length ?? 0

  return (
    <div>
      <PageHeader eyebrow="Reserve" title="Book a" accent="court.">
        <div className="glass rounded-2xl px-5 py-3 text-right">
          <p className="eyebrow">Price per 60-min slot</p>
          <p className="text-2xl font-extrabold tracking-tight text-lime">{formatPKR(price)}</p>
        </div>
      </PageHeader>

      {/* Step 1: court */}
      <section aria-labelledby="step-court">
        <StepTitle n="01" id="step-court">Your court</StepTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          {courts === null
            ? [0, 1].map((i) => <div key={i} className="skeleton h-64 rounded-[26px]" />)
            : courts.map((c, i) => (
              <CourtCard key={c.id} court={c} index={i} compact selected={court?.id === c.id} onSelect={() => update({ court: c.id })} />
            ))}
          {courts?.length === 0 && <p className="text-mist">No courts available right now.</p>}
        </div>
      </section>

      {/* Step 2: date */}
      <section aria-labelledby="step-date" className="mt-12">
        <StepTitle n="02" id="step-date">
          Pick a day <span className="block text-sm font-normal text-mist sm:inline">· Open {openDaysLabel(court)}, closed Saturday & Sunday</span>
        </StepTitle>
        <DateStrip days={days} value={day} onChange={(d) => update({ date: d })} usage={usage} limit={DAILY_LIMIT_MINUTES} isOpen={(d) => isOpenDay(court, d)} />
      </section>

      {/* Step 3: slot */}
      <section aria-labelledby="step-slot" className="mt-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <StepTitle n="03" id="step-slot">
            Choose a time <span className="block text-sm font-normal text-mist sm:inline">· {formatLongDate(ymdToDate(day))} · Pakistan time</span>
          </StepTitle>
          <button onClick={() => setRefreshKey((k) => k + 1)} className="btn-ghost mb-5 !py-2 text-xs" aria-label="Refresh availability">
            <RefreshCw className={`h-3.5 w-3.5 ${loadingSlots ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="glass rounded-[28px] p-4 sm:p-6">
          <div className="mb-5 grid gap-5 md:grid-cols-[1fr_260px] md:items-center">
            <div className="space-y-2">
              <SlotLegend />
              <p className="text-xs text-mist">
                Each slot <span className="font-semibold text-white">{formatPKR(price)}</span>
                {slotsBookedThisDay > 0 && (
                  <> · You have {slotsBookedThisDay} slot{slotsBookedThisDay > 1 ? 's' : ''} this day ={' '}
                    <span className="font-semibold text-lime">{formatPKR(priceForSlots(slotsBookedThisDay, court))}</span></>
                )}
              </p>
            </div>
            <UsageMeter used={used} label="Your hours this day" />
          </div>
          {limitReached && (
            <p className="mb-4 rounded-2xl border border-lime/20 bg-lime/10 px-4 py-3 text-sm text-lime">
              You've used your 2 hours for this day. Pick another day, or cancel a booking to free up time.
            </p>
          )}
          {!availability || (loadingSlots && !availability) ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 12 }, (_, i) => <div key={i} className="skeleton h-[68px] rounded-2xl" />)}
            </div>
          ) : (
            <>
              <SlotGrid slots={availability.slots} onPick={setPicked} limitReached={limitReached} />
              {availability.closed && (
                <p className="mt-2 text-sm text-mist">The court is closed on weekends. Please pick a day from Monday to Friday.</p>
              )}
              {freeCount === 0 && !limitReached && !availability.closed && (
                <p className="mt-4 text-sm text-mist">No open slots left on this day. Please try another weekday.</p>
              )}
            </>
          )}
        </div>
      </section>

      <BookingConfirmModal
        open={Boolean(picked)}
        court={court}
        slot={picked}
        onClose={() => setPicked(null)}
        onBooked={(b) => {
          setRefreshKey((k) => k + 1)
          if (!b) setPicked(null)
        }}
      />
    </div>
  )
}

function StepTitle({ n, id, children }) {
  return (
    <h2 id={id} className="mb-5 flex items-baseline gap-3 text-xl font-bold tracking-tight text-white">
      <span className="font-mono text-xs text-lime">{n}</span>
      <span>{children}</span>
    </h2>
  )
}
