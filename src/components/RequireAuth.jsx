import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function RequireAuth({ children, role }) {
  const { session, profile, loading, authError, refreshProfile } = useAuth()

  if (loading) return <div className="min-h-screen flex items-center justify-center text-gray-400">Loading…</div>
  if (!session) return <Navigate to="/" replace />
  if (!profile && authError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-center px-4">
        <p className="text-gray-600 mb-4 max-w-sm">
          We couldn't load your profile. If your browser blocked a redirect, allow redirects for
          sil.org, then try again.
        </p>
        <button onClick={refreshProfile} className="text-brand underline text-sm">Try again</button>
      </div>
    )
  }
  if (role && profile?.role !== role && profile?.role !== 'admin') {
    return <Navigate to="/goals" replace />
  }

  return children
}
