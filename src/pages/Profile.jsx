import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Mail, Save } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Spinner, { PageLoader } from '../components/Spinner'
import { initials } from '../components/AppShell'
import { bookingState } from '../components/BookingCard'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import { SKILLS, validateProfile } from './Signup'
import * as API from '../lib/API'
import { formatLongDate } from '../lib/time'

export default function Profile() {
  const { profile, setProfile, refreshProfile } = useAuth()
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [stats, setStats] = useState(null)
  const toast = useToast()
  const navigate = useNavigate()

  useEffect(() => {
    if (!profile) refreshProfile()
  }, [profile, refreshProfile])

  useEffect(() => {
    if (profile) setForm({ fullName: profile.full_name, phone: profile.phone ?? '', skillLevel: profile.skill_level })
  }, [profile])

  useEffect(() => {
    API.listMyBookings().then(({ data }) => {
      const list = data ?? []
      const done = list.filter((b) => bookingState(b) === 'completed')
      setStats({
        total: list.filter((b) => b.status === 'confirmed').length,
        hours: done.reduce((s, b) => s + (new Date(b.end_time) - new Date(b.start_time)) / 3600000, 0),
        upcoming: list.filter((b) => bookingState(b) === 'upcoming').length,
      })
    })
  }, [])

  if (!profile || !form) return <PageLoader />

  const dirty = form.fullName !== profile.full_name || form.phone !== (profile.phone ?? '') || form.skillLevel !== profile.skill_level

  async function save(e) {
    e.preventDefault()
    const invalid = validateProfile(form)
    if (invalid) return setError(invalid)
    setError(null)
    setSaving(true)
    const { data, error: err } = await API.updateMyProfile({ full_name: form.fullName, phone: form.phone, skill_level: form.skillLevel })
    setSaving(false)
    if (err) return setError(err)
    setProfile(data)
    toast.success('Profile updated.')
  }

  async function signOut() {
    const { error: err } = await API.signOut()
    if (err) return toast.error(err)
    navigate('/')
  }

  return (
    <div>
      <PageHeader eyebrow="Account" title="Your" accent="profile." />
      <div className="grid gap-4 lg:grid-cols-12">
        <aside className="relative overflow-hidden rounded-[30px] border border-white/10 bg-gradient-to-br from-forest-800 to-obsidian p-6 lg:col-span-4">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-lime/10 blur-3xl" />
          <div className="relative">
            <div className="grid h-24 w-24 place-items-center rounded-[28px] bg-gradient-to-br from-lime to-emerald-glow text-3xl font-extrabold text-obsidian">
              {initials(profile.full_name)}
            </div>
            <h2 className="mt-5 text-2xl font-bold text-white">{profile.full_name}</h2>
            <p className="mt-1 flex items-center gap-2 text-sm text-mist"><Mail className="h-4 w-4" />{profile.email}</p>
            <p className="mt-1 text-xs text-mist">Member since {formatLongDate(profile.created_at)}</p>
            <span className="mt-4 inline-block rounded-full border border-lime/30 bg-lime/10 px-3 py-1 text-xs font-semibold capitalize text-lime">{profile.skill_level}</span>
            <div className="mt-6 grid grid-cols-3 gap-2">
              {[
                [stats?.total ?? '–', 'Bookings'],
                [stats ? stats.hours : '–', 'Hours played'],
                [stats?.upcoming ?? '–', 'Upcoming'],
              ].map(([v, l]) => (
                <div key={l} className="rounded-2xl bg-white/[0.05] p-3 text-center">
                  <p className="text-2xl font-extrabold text-white">{v}</p>
                  <p className="text-[10px] uppercase tracking-wider text-mist">{l}</p>
                </div>
              ))}
            </div>
            <button onClick={signOut} className="btn-ghost mt-6 w-full"><LogOut className="h-4 w-4" /> Sign out</button>
          </div>
        </aside>

        <form onSubmit={save} className="glass space-y-5 rounded-[30px] p-6 sm:p-8 lg:col-span-8" noValidate>
          <h2 className="text-lg font-bold text-white">Edit details</h2>
          <div>
            <label className="label" htmlFor="p-name">Full name</label>
            <input id="p-name" className="field" maxLength={80} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="p-email">Email</label>
            <input id="p-email" className="field cursor-not-allowed opacity-60" value={profile.email} disabled />
            <p className="mt-1.5 text-xs text-mist">Your email is your login and can't be changed here.</p>
          </div>
          <div>
            <label className="label" htmlFor="p-phone">Phone <span className="text-mist/60">(optional)</span></label>
            <input id="p-phone" type="tel" className="field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+92 300 1234567" />
          </div>
          <div>
            <span className="label">Skill level</span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Skill level">
              {SKILLS.map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={form.skillLevel === v} onClick={() => setForm({ ...form, skillLevel: v })}
                  className={`rounded-2xl border py-3 text-sm font-medium transition ${form.skillLevel === v ? 'border-lime bg-lime text-obsidian' : 'border-white/10 text-white hover:border-white/25'}`}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          {error && <p className="rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">{error}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" className="btn-ghost" disabled={!dirty || saving}
              onClick={() => setForm({ fullName: profile.full_name, phone: profile.phone ?? '', skillLevel: profile.skill_level })}>
              Reset
            </button>
            <button type="submit" className="btn-primary" disabled={!dirty || saving}>
              {saving ? <Spinner /> : <Save className="h-4 w-4" />} {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
