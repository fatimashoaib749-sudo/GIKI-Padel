// Pricing helpers (display only — the app takes no payments).
// Every 60-minute slot costs PKR 3,000. The real value comes from
// courts.price_per_slot_pkr in the database; this is the fallback.
export const DEFAULT_PRICE_PER_SLOT_PKR = 3000
export const DEFAULT_SLOT_MINUTES = 60

/** "Rs. 3,000" */
export function formatPKR(amount) {
  return `Rs. ${Math.round(Number(amount) || 0).toLocaleString('en-US')}`
}

/** Price of one slot for a court (falls back to PKR 3,000). */
export function slotPrice(court) {
  const p = court?.price_per_slot_pkr
  return Number.isFinite(p) ? p : DEFAULT_PRICE_PER_SLOT_PKR
}

/** Number of slots a booking covers (1 for a normal 60-minute booking). */
export function slotsInBooking(booking, slotMinutes = DEFAULT_SLOT_MINUTES) {
  const minutes = (new Date(booking.end_time) - new Date(booking.start_time)) / 60000
  return Math.max(1, Math.round(minutes / slotMinutes))
}

/** Price of one booking: slots × price per slot. */
export function bookingPrice(booking) {
  return slotsInBooking(booking, booking.court?.slot_minutes ?? DEFAULT_SLOT_MINUTES) * slotPrice(booking.court)
}

/** Total for several bookings or slots: { slots, total } — 2 slots = Rs. 6,000. */
export function totalFor(bookings) {
  return bookings.reduce(
    (acc, b) => ({ slots: acc.slots + slotsInBooking(b), total: acc.total + bookingPrice(b) }),
    { slots: 0, total: 0 },
  )
}

/** Total for N slots on a court. */
export const priceForSlots = (count, court) => count * slotPrice(court)
