// Run: node --test src/lib/pricing.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bookingPrice, formatPKR, priceForSlots, slotPrice, slotsInBooking, totalFor } from './pricing.js'

const hour = (h) => ({ start_time: `2026-12-01T${h}:00:00+05:00`, end_time: `2026-12-01T${String(Number(h) + 1).padStart(2, '0')}:00:00+05:00`, court: { price_per_slot_pkr: 3000, slot_minutes: 60 } })

test('Rs. formatting', () => {
  assert.equal(formatPKR(3000), 'Rs. 3,000')
  assert.equal(formatPKR(6000), 'Rs. 6,000')
  assert.equal(formatPKR(0), 'Rs. 0')
})
test('one 60-minute slot = Rs. 3,000', () => {
  assert.equal(slotsInBooking(hour('10')), 1)
  assert.equal(bookingPrice(hour('10')), 3000)
  assert.equal(slotPrice(null), 3000, 'fallback when court data is missing')
})
test('2 slots = Rs. 6,000, 3 slots = Rs. 9,000', () => {
  assert.deepEqual(totalFor([hour('10'), hour('11')]), { slots: 2, total: 6000 })
  assert.deepEqual(totalFor([hour('10'), hour('11'), hour('15')]), { slots: 3, total: 9000 })
  assert.equal(priceForSlots(2, { price_per_slot_pkr: 3000 }), 6000)
  assert.deepEqual(totalFor([]), { slots: 0, total: 0 })
})
test('a booking without court data (retired court) still prices at Rs. 3,000', () => {
  assert.equal(bookingPrice({ ...hour('10'), court: null }), 3000)
})
