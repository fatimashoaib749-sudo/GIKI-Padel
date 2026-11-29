import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarCheck2, Clock, MapPin, PartyPopper, Users, Wallet } from 'lucide-react'
import Modal from './Modal'
import Spinner from './Spinner'
import { useToast } from './Toast'
import * as API from '../lib/API'
import { formatLongDate, formatRange } from '../lib/time'
import { formatPKR, slotPrice } from '../lib/pricing'

export default function BookingConfirmModal({ open, onClose, court, slot, onBooked }) {
  const [players, setPlayers] = useState(4)
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [booked, setBooked] = useState(null)
  const toast = useToast()
  const navigate = useNavigate()

  useEffect(() => {
    if (open) {
      setPlayers(4)
      setNotes('')
      setBooked(null)
    }
  }, [open, slot])

  if (!court || !slot) return null
  const slotCount = Math.max(1, Math.round((slot.end - slot.start) / 60000 / (court.slot_minutes ?? 60)))
  const total = slotCount * slotPrice(court)

  async function confirm() {
    setSaving(true)
    const { data, error } = await API.createBooking({ courtId: court.id, startTime: slot.start, players, notes })
    setSaving(false)
    if (error) {
      toast.error(error)
      onBooked?.(null) // refresh the grid: the slot may have just been taken
      return
    }
    setBooked(data)
    onBooked?.(data)
  }

  if (booked) {
    return (
      <Modal open={open} onClose={onClose} title="You're on court">
        <div className="text-center">
          <div className="mx-auto mb-5 grid h-20 w-20 animate-float place-items-center rounded-full bg-lime text-obsidian shadow-[0_0_60px_-10px_rgb(212_255_58/0.8)]">
            <PartyPopper className="h-9 w-9" />
          </div>
          <p className="text-lg font-semibold text-white">{court.name}</p>
          <p className="mt-1 text-mist">
            {formatLongDate(slot.start)} · {formatRange(slot.start, slot.end)}
          </p>
          <p className="mt-3 font-mono text-sm text-lime">Total {formatPKR(total)}</p>
          <p className="mt-4 text-sm text-mist">Booking confirmed. Bring your racket and arrive five minutes early.</p>
          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <button className="btn-ghost" onClick={onClose}>Book another</button>
            <button className="btn-primary" onClick={() => navigate('/bookings')}>View my bookings</button>
          </div>
        </div>
      </Modal>
    )
  }

  return (
    <Modal open={open} onClose={saving ? undefined : onClose} title="Confirm booking">
      <div className="glass mb-6 space-y-3 rounded-2xl p-4 text-sm">
        <Row icon={MapPin} label="Court" value={court.name} />
        <Row icon={CalendarCheck2} label="Date" value={formatLongDate(slot.start)} />
        <Row icon={Clock} label="Time (PKT)" value={formatRange(slot.start, slot.end)} />
        <Row icon={Wallet} label="Price" value={`${formatPKR(slotPrice(court))} × ${slotCount} slot${slotCount > 1 ? 's' : ''}`} />
        <div className="chrome-line" />
        <div className="flex items-center justify-between gap-3">
          <span className="font-semibold text-white">Total</span>
          <span className="text-xl font-extrabold tracking-tight text-lime">{formatPKR(total)}</span>
        </div>
        <p className="text-[11px] text-mist">No online payment is taken in this app.</p>
      </div>

      <span className="label flex items-center gap-2"><Users className="h-3.5 w-3.5" /> Players</span>
      <div className="mb-5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Number of players">
        {[2, 3, 4].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={players === n}
            onClick={() => setPlayers(n)}
            className={`rounded-2xl border py-3 text-sm font-semibold transition ${
              players === n ? 'border-lime bg-lime text-obsidian' : 'border-white/10 text-white hover:border-white/25'
            }`}
          >
            {n} players
          </button>
        ))}
      </div>

      <label className="label" htmlFor="notes">Note (optional)</label>
      <textarea
        id="notes"
        rows={2}
        maxLength={200}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="e.g. Doubles with the hostel squad"
        className="field resize-none"
      />
      <p className="mt-1 text-right font-mono text-[11px] text-mist">{notes.length}/200</p>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <button className="btn-ghost" onClick={onClose} disabled={saving}>Back</button>
        <button className="btn-primary" onClick={confirm} disabled={saving}>
          {saving ? <Spinner /> : <CalendarCheck2 className="h-4 w-4" />}
          {saving ? 'Booking…' : 'Confirm booking'}
        </button>
      </div>
    </Modal>
  )
}

function Row({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-mist"><Icon className="h-4 w-4 text-emerald-glow" />{label}</span>
      <span className="text-right font-medium text-white">{value}</span>
    </div>
  )
}
