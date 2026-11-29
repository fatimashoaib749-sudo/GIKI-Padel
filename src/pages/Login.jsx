import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import AuthLayout from './AuthLayout'
import Spinner from '../components/Spinner'
import { useToast } from '../components/Toast'
import * as API from '../lib/API'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()

  async function submit(e) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    const { error: err } = await API.signIn({ email, password })
    setLoading(false)
    if (err) return setError(err)
    toast.success('Welcome back!')
    navigate(location.state?.from || '/dashboard', { replace: true })
  }

  return (
    <AuthLayout eyebrow="Welcome back" title="Sign" accent="in." subtitle="Pick up where you left off and get back on court.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field" placeholder="you@giki.edu.pk" />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <div className="relative">
            <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="field pr-12" placeholder="••••••••" />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-mist hover:text-white" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        {error && <p className="rounded-2xl border border-red-400/20 bg-red-500/10 px-4 py-3 text-sm text-red-200" role="alert">{error}</p>}
        <button type="submit" disabled={loading || !email || !password} className="btn-primary w-full !py-4">
          {loading ? <Spinner /> : <ArrowRight className="h-4 w-4" />} {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="mt-8 text-center text-sm text-mist">
        New here? <Link to="/signup" className="font-semibold text-lime hover:underline">Create an account</Link>
      </p>
    </AuthLayout>
  )
}
