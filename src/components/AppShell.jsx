import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { LayoutGrid, CalendarPlus, Ticket, UserRound, Sparkles, LogOut } from 'lucide-react'
import Logo from './Logo'
import { useAuth } from '../context/AuthContext'
import { useToast } from './Toast'
import * as API from '../lib/API'

const NAV = [
  { to: '/dashboard', label: 'Home', icon: LayoutGrid },
  { to: '/book', label: 'Book', icon: CalendarPlus },
  { to: '/finder', label: 'AI Finder', icon: Sparkles },
  { to: '/bookings', label: 'Bookings', icon: Ticket },
  { to: '/profile', label: 'Profile', icon: UserRound },
]

export function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'P'
}

export default function AppShell() {
  const { profile, user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  async function handleSignOut() {
    const { error } = await API.signOut()
    if (error) return toast.error(error)
    toast.success('Signed out. See you on court.')
    navigate('/')
  }

  return (
    <div className="min-h-screen pb-28 md:pb-12">
      <header className="sticky top-0 z-50 px-4 pt-4 sm:px-6">
        <div className="glass mx-auto flex max-w-6xl items-center justify-between gap-4 rounded-full py-2.5 pl-5 pr-2.5">
          <Logo to="/dashboard" />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                    isActive ? 'bg-white text-obsidian' : 'text-mist hover:bg-white/[0.06] hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <NavLink to="/profile" className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-lime to-emerald-glow text-sm font-bold text-obsidian" title={user?.email}>
              {initials(profile?.full_name)}
            </NavLink>
            <button onClick={handleSignOut} className="hidden h-10 w-10 place-items-center rounded-full border border-white/10 text-mist transition hover:border-white/25 hover:text-white sm:grid" aria-label="Sign out" title="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-12">
        <Outlet />
      </main>

      {/* Mobile tab bar */}
      <nav className="fixed inset-x-3 bottom-3 z-50 md:hidden" aria-label="Main mobile">
        <div className="glass-strong grid grid-cols-5 rounded-3xl p-1.5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 rounded-2xl py-2 text-[10px] font-medium transition ${
                  isActive ? 'bg-lime text-obsidian' : 'text-mist'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
