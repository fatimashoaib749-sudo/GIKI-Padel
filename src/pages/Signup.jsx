import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, MailCheck } from 'lucide-react'
import AuthLayout from './AuthLayout'
import Spinner from '../components/Spinner'
import { useToast } from '../components/Toast'
import * as API from '../lib/API'

export const SKILLS = [
  ['beginner', 'Beginner'],
  ['intermediate', 'Intermediate'],
  ['advanced', 'Advanced'],
]

export function validateProfile({ fullName, phone }) {
  if (fullName.trim().length < 2) return 'Please enter your full name (at least 2 characters).'
  if (fullName.trim().length > 80) return 'Name must be 80 characters or fewer.'
  if (phone && !/^\+?[0-9][0-9 -]{6,19}$/.test(phone.trim())) return 'Phone number looks invalid. Use digits, spaces or dashes, e.g. +92 300 1234567.'
  return null
}

export default function Signup() {
  const [form, setForm] = useState({ fullName: '', email: '', password: '', phone: '', skillLevel: 'beginner' })
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [sentTo, setSentTo] = useState(null)
  const navigate = useNavigate()
  const toast = useToast()
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    const invalid =
      validateProfile(form) ||
      (!/^\S+@\S+\.\S+$/.test(form.email.trim()) && 'Please enter a valid email address.') ||
      (form.password.length < 6 && 'Password must be at least 6 characters.')
    if (invalid) return setError(invalid)
    setError(null)
    setLoading(true)
    const { data, error: err } = await API.signUp(form)
    setLoading(false)
    if (err) return setError(err)
    if (data.needsConfirmation) return setSentTo(form.email.trim())
    toast.success('Account created. Welcome to the court!')
    navigate('/dashboard', { replace: true })
  }

  if (sentTo) {
    return (
      <AuthLayout eyebrow="Almost there" title="Check your" accent="inbox.">
        <div className="glass rounded-3xl p-6 text-center">
          <MailCheck className="mx-auto h-10 w-10 text-lime" />
          <p className="mt-4 text-white">We sent a confirmation link to</p>
          <p className="font-mono text-lime">{sentTo}</p>
          <p className="mt-4 text-sm text-mist">Open it to activate your account, then sign in.</p>
          <Link to="/login" className="btn-primary mt-6 w-full">Go to sign in</Link>
        </div>
      </AuthLayout>
    )
  }

  const strength = Math.min(4, [/.{8,}/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(form.password)).length)

  return (
    <AuthLayout eyebrow="Join GIKI Padel" title="Get on" accent="court." subtitle="One account. Every court. Book in seconds.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="fullName">Full name</label>
          <input id="fullName" autoComplete="name" value={form.fullName} onChange={set('fullName')} className="field" placeholder="Ali Khan" maxLength={80} />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" value={form.email} onChange={set('email')} className="field" placeholder="you@giki.edu.pk" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <div className="relative">
            <input id="password" type={show ? 'text' : 'password'} autoComplete="new-password" value={form.password} onChange={set('password')} className="field pr-12" placeholder="At least 6 characters" />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-mist hover:text-white" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-1" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`h-1 rounded-full transition ${form.password && i < Math.max(1, strength) ? (strength >= 3 ? 'bg-lime' : 'bg-emerald-glow/60') : 'bg-white/10'}`} />
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="phone">Phone <span className="text-mist/60">(optional)</span></label>
          <input id="phone" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} className="field" placeholder="+92 300 1234567" />
        </div>
        <div>
          <span className="label">Skill level</span>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Skill level">
            {SKILLS.map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={form.skillLevel === v} onClick={() => setForm((f) => ({ ...f, skillLevel: v }))}
                className={`rounded-2xl border py-3 text-sm font-medium transition ${form.skillLevel === v ? 'border-lime bg-lime text-obsidian' : 'border-white/10 text-white hover:border-white/25'}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
        {error && <p className="rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">{error}</p>}
        <button type="submit" disabled={loading} className="btn-primary w-full !py-4">
          {loading ? <Spinner /> : <ArrowRight className="h-4 w-4" />} {loading ? 'Creating account…' : 'Create account'}
        </button>
      </form>
      <p className="mt-8 text-center text-sm text-mist">
        Already have an account? <Link to="/login" className="font-semibold text-lime hover:underline">Sign in</Link>
      </p>
    </AuthLayout>
  )
}
