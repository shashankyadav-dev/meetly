import { createContext, useContext } from 'react'

export type AuthState =
  /** The saved session is still being restored. */
  | { status: 'loading' }
  /** isNewUser: this sign-in created the account. */
  | { status: 'signed-in'; userId: string; isNewUser: boolean }
  /**
   * `left`: the user chose to sign out. `ended`: the session stopped by itself,
   * for example because the account was disabled. `none`: no session was found.
   */
  | { status: 'signed-out'; reason: 'none' | 'left' | 'ended' }

export interface AuthContextValue {
  state: AuthState
  /** Opens Google's window. Creates the account on first use. */
  signIn: () => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
