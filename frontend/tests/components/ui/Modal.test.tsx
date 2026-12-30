import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Modal } from '../../../src/components/ui'

function renderModal(open: boolean) {
  const onClose = vi.fn()
  const modal = (isOpen: boolean) => (
    <Modal open={isOpen} onClose={onClose} title="Invite">
      <p>Content</p>
    </Modal>
  )
  const { rerender } = render(modal(open))
  return { onClose, setOpen: (isOpen: boolean) => rerender(modal(isOpen)) }
}

it('opens and closes with the open prop', () => {
  const { setOpen } = renderModal(false)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  setOpen(true)
  expect(screen.getByRole('dialog', { name: 'Invite' })).toBeVisible()

  setOpen(false)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('asks to close from the close button, Escape and the backdrop', () => {
  const { onClose } = renderModal(true)
  const dialog = screen.getByRole('dialog')

  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(onClose).toHaveBeenCalledTimes(1)

  const cancel = createEvent('cancel', dialog, { cancelable: true })
  fireEvent(dialog, cancel)
  expect(cancel.defaultPrevented).toBe(true)
  expect(onClose).toHaveBeenCalledTimes(2)

  fireEvent.pointerDown(dialog)
  fireEvent.click(dialog)
  expect(onClose).toHaveBeenCalledTimes(3)
})

it('stays open for clicks inside and drags that end on the backdrop', () => {
  const { onClose } = renderModal(true)
  const content = screen.getByText('Content')

  fireEvent.pointerDown(content)
  fireEvent.click(content)
  fireEvent.pointerDown(content)
  fireEvent.click(screen.getByRole('dialog'))

  expect(onClose).not.toHaveBeenCalled()
})
