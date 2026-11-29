-- GIKI Padel — court data. Safe to run more than once (never overwrites).
-- GIKI has one padel court: Court 1, Monday–Friday 07:00–23:00, 60-minute
-- slots, PKR 3,000 per slot. Court 2 exists only as a deactivated record
-- (kept so historical bookings on it stay valid).
insert into public.courts (name, description, surface, open_time, close_time, slot_minutes, open_days, price_per_slot_pkr, is_active)
values
  ('Court 1', 'The GIKI padel court', 'outdoor', '07:00', '23:00', 60, '{1,2,3,4,5}', 3000, true),
  ('Court 2', 'Retired — not bookable', 'outdoor', '07:00', '23:00', 60, '{1,2,3,4,5}', 3000, false)
on conflict (name) do nothing;
