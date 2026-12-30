import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'

export function useSignOut() {
  const { signOut } = useAuth()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [failure, setFailure] = useState<string>()

  const handleSignOut = async () => {
    setIsSigningOut(true)
    setFailure(undefined)
    try {
      await signOut()
    } catch (error) {
      console.error('Could not sign out', error)
      setFailure('Couldn’t sign you out. Please try again.')
      setIsSigningOut(false)
    }
  }

  return { isSigningOut, failure, signOut: handleSignOut }
}
