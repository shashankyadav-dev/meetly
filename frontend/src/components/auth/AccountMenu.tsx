import { useState } from 'react'
import { useSignOut } from '../../hooks/useSignOut'
import { Button, Modal } from '../ui'
import { PersonIcon } from '../ui/icons'
import { AccountDetails } from './AccountDetails'
import { ErrorAlert } from './ErrorAlert'

/** Header button that opens the account details and sign-out. */
export function AccountMenu() {
  const { isSigningOut, failure, signOut } = useSignOut()
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Account"
        onClick={() => setOpen(true)}
      >
        <PersonIcon />
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Account"
        footer={
          <Button
            variant="secondary"
            loading={isSigningOut}
            onClick={() => void signOut()}
          >
            Sign out
          </Button>
        }
      >
        <AccountDetails />
        <ErrorAlert message={failure} />
      </Modal>
    </>
  )
}
