import { lazy, Suspense } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './components/Toast'
import { GuestRoute, ProtectedRoute } from './components/RouteGuards'
import AppShell from './components/AppShell'
import { PageLoader } from './components/Spinner'
import { isConfigured } from './lib/API'
import Landing from './pages/Landing'

const Login = lazy(() => import('./pages/Login'))
const Signup = lazy(() => import('./pages/Signup'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Book = lazy(() => import('./pages/Book'))
const MyBookings = lazy(() => import('./pages/MyBookings'))
const Profile = lazy(() => import('./pages/Profile'))
const Finder = lazy(() => import('./pages/Finder'))

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function NotFound() {
  return (
    <div className="grid min-h-[100svh] place-items-center px-6 text-center">
      <div>
        <p className="display text-[8rem] text-white/10">404</p>
        <h1 className="display -mt-6 text-4xl text-white">Out of <span className="font-serif font-normal italic text-lime">bounds.</span></h1>
        <p className="mt-3 text-mist">This page doesn't exist.</p>
        <Link to="/" className="btn-primary mt-8">Back to home</Link>
      </div>
    </div>
  )
}

function ConfigNotice() {
  if (isConfigured) return null
  return (
    <div className="fixed inset-x-0 top-0 z-[200] bg-lime px-4 py-2 text-center text-xs font-semibold text-obsidian">
      Supabase is not configured. Copy .env.example to .env and add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ScrollToTop />
          <ConfigNotice />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
              <Route path="/signup" element={<GuestRoute><Signup /></GuestRoute>} />
              <Route element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/book" element={<Book />} />
                <Route path="/bookings" element={<MyBookings />} />
                <Route path="/finder" element={<Finder />} />
                <Route path="/profile" element={<Profile />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
