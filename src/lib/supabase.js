import { createClient } from '@supabase/supabase-js'

// Values come from .env (local) or Netlify environment variables (production).
// Only the public anon key belongs in the frontend; RLS protects the data.
// The Gemini key never touches the frontend: it lives in Supabase secrets.
const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isConfigured = Boolean(url && anonKey && !url.includes('your-project-ref'))

export const supabase = isConfigured
  ? createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null
