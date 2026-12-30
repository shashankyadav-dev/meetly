import { useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { getSignInProblem } from '../../auth/authErrors'
import { Button } from '../ui'
import { ErrorAlert } from './ErrorAlert'
import { GoogleIcon } from './GoogleIcon'

/** Signs in, or signs up on first use. The routes then leave this page. */
export function GoogleSignInButton() {
  const { signIn } = useAuth()
  const [submitting, setSubmitting] = useState(false)
  const [problem, setProblem] = useState<string>()

  const handleClick = async () => {
    setSubmitting(true)
    setProblem(undefined)
    try {
      await signIn()
    } catch (error) {
      setProblem(getSignInProblem(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex w-full flex-col gap-3 text-left">
      <ErrorAlert message={problem} />
      <Button
        variant="secondary"
        loading={submitting}
        onClick={() => void handleClick()}
      >
        <GoogleIcon />
        Continue with Google
      </Button>
    </div>
  )
}
