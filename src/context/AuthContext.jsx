import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { resolveProfile } from '../lib/auth'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined) // undefined = loading
  const [profile, setProfile] = useState(null)
  const [authError, setAuthError] = useState(null)
  // getSession().then() and onAuthStateChange both fire for the same new
  // session on initial load; without this guard they'd call loadProfile
  // for the same user concurrently and race resolve_profile()'s inserts.
  const loadedUserId = useRef(null)

  async function loadProfile(user) {
    if (loadedUserId.current === user.id) return
    loadedUserId.current = user.id
    try {
      setProfile(await resolveProfile(user))
      setAuthError(null)
    } catch (err) {
      loadedUserId.current = null
      setAuthError(err)
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      if (session?.user) loadProfile(session.user)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (session?.user) {
        loadProfile(session.user)
      } else {
        setProfile(null)
        setAuthError(null)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function refreshProfile() {
    const { data: { session: s } } = await supabase.auth.getSession()
    if (s?.user) loadProfile(s.user)
  }

  const loading = session === undefined || (session !== null && profile === null && authError === null)

  return (
    <AuthContext.Provider value={{ session, profile, loading, authError, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
