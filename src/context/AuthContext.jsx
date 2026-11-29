import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import * as API from '../lib/API'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  // Restore the persisted session, then follow login / logout / refresh events.
  useEffect(() => {
    let active = true
    API.getSession().then(({ data }) => {
      if (!active) return
      setSession(data)
      setLoading(false)
    })
    const unsubscribe = API.onAuthChange((_event, s) => {
      setSession(s)
      setLoading(false)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const userId = session?.user?.id
  const refreshProfile = useCallback(async () => {
    if (!userId) {
      setProfile(null)
      return
    }
    const { data } = await API.getMyProfile()
    setProfile(data)
  }, [userId])

  useEffect(() => {
    void refreshProfile()
  }, [refreshProfile])

  const value = { session, user: session?.user ?? null, profile, setProfile, refreshProfile, loading }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
