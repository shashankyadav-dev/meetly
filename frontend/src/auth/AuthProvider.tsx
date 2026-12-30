import {
  getAdditionalUserInfo,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { auth } from '../lib/firebase'
import { AuthContext, type AuthState } from './AuthContext'

/** Mirrors the Firebase session, which Firebase itself saves and refreshes. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const isSigningIn = useRef(false)
  const isLeaving = useRef(false)

  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        // Firebase reports the user before it tells signIn whether the account
        // is new, which decides where to go. So signIn sets the state itself.
        if (user && isSigningIn.current) return

        const left = isLeaving.current
        isLeaving.current = false
        setState((previous) => {
          if (user) {
            return { status: 'signed-in', userId: user.uid, isNewUser: false }
          }
          if (left) return { status: 'signed-out', reason: 'left' }
          const hadSession = previous.status === 'signed-in'
          return { status: 'signed-out', reason: hadSession ? 'ended' : 'none' }
        })
      }),
    [],
  )

  const signIn = useCallback(async () => {
    const google = new GoogleAuthProvider()
    // Otherwise Google silently reuses the last account after signing out.
    google.setCustomParameters({ prompt: 'select_account' })

    isSigningIn.current = true
    try {
      const result = await signInWithPopup(auth, google)
      const isNewUser = getAdditionalUserInfo(result)?.isNewUser ?? false
      setState({ status: 'signed-in', userId: result.user.uid, isNewUser })
    } catch (error) {
      // Another tab may have signed in while the Google window was open.
      const user = auth.currentUser
      if (!user) throw error
      setState({ status: 'signed-in', userId: user.uid, isNewUser: false })
    } finally {
      isSigningIn.current = false
    }
  }, [])

  const signOut = useCallback(async () => {
    isLeaving.current = true
    try {
      await firebaseSignOut(auth)
    } catch (error) {
      isLeaving.current = false
      throw error
    }
  }, [])

  const value = useMemo(
    () => ({ state, signIn, signOut }),
    [state, signIn, signOut],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
