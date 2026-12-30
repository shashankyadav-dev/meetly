import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fetchAccount } from '../../src/api/account'
import { fetchPhoto } from '../../src/api/photos'
import { fetchProfileDetails } from '../../src/api/profileDetails'
import { AuthContext } from '../../src/auth/AuthContext'
import { ProfilePage } from '../../src/pages/ProfilePage'

vi.mock('../../src/api/account', () => ({ fetchAccount: vi.fn() }))
vi.mock('../../src/api/photos', () => ({ fetchPhoto: vi.fn() }))
vi.mock('../../src/api/profileDetails', () => ({
  fetchProfileDetails: vi.fn(),
}))

const signOut = vi.fn<() => Promise<void>>()
const revokeUrl = vi.fn()

const renderPage = () =>
  render(
    <AuthContext
      value={{
        state: { status: 'signed-in', userId: 'user-1', isNewUser: false },
        signIn: async () => {},
        signOut,
      }}
    >
      <ProfilePage />
    </AuthContext>,
    { wrapper: MemoryRouter },
  )

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // jsdom has no object URLs.
  URL.createObjectURL = () => 'blob:photo'
  URL.revokeObjectURL = revokeUrl
  vi.mocked(fetchAccount).mockResolvedValue({ uid: '1', email: 'a@b.test' })
  vi.mocked(fetchPhoto).mockResolvedValue(new Blob())
  vi.mocked(fetchProfileDetails).mockResolvedValue({
    answered: [
      { field: 'firstName', label: 'First name', type: 'text', text: 'Asha' },
      { field: 'dob', label: 'Date of birth', type: 'dateOfBirth', date: '1996-04-12' },
      { field: 'likes', label: 'Interests', type: 'list', items: ['Art', 'Yoga'] },
      { field: 'photos', label: 'Photos', type: 'photos', photoIds: ['a', 'b'] },
    ],
    open: [
      { field: 'food', label: 'Food', isOutdated: false },
      { field: 'job', label: 'Job', isOutdated: true },
    ],
  })
})

afterEach(() => vi.restoreAllMocks())

it('shows every answer, the photos and what is open', async () => {
  const { unmount } = renderPage()
  expect(screen.getByText('Loading your details…')).toBeInTheDocument()

  expect(await screen.findByText('Asha')).toBeInTheDocument()
  expect(screen.getByText(/^12 April 1996 \(\d+ years old\)$/)).toBeVisible()
  expect(screen.getByText('Yoga')).toBeInTheDocument()
  expect(screen.getByText('Not answered yet')).toBeInTheDocument()
  expect(screen.getByText('Needs a new answer')).toBeInTheDocument()
  expect(await screen.findAllByRole('img')).toHaveLength(2)
  expect(await screen.findByText('a@b.test')).toBeInTheDocument()

  unmount()
  expect(revokeUrl).toHaveBeenCalledTimes(2)
})

it('offers a retry when the details cannot be loaded', async () => {
  vi.mocked(fetchProfileDetails).mockRejectedValueOnce(new Error('offline'))
  renderPage()
  expect(await screen.findByText(/Couldn’t load your details/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Asha')).toBeInTheDocument()
})

it('keeps the details when one photo fails, and can load it again', async () => {
  vi.mocked(fetchPhoto).mockRejectedValueOnce(new Error('offline'))
  renderPage()
  const retry = await screen.findByRole('button', {
    name: 'Try again to load Photo 1',
  })
  expect(screen.getByText('Asha')).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Photo 2' })).toBeInTheDocument()
  fireEvent.click(retry)
  expect(await screen.findByRole('img', { name: 'Photo 1' })).toBeVisible()
})

it('reports a photo that cannot be displayed', async () => {
  renderPage()
  fireEvent.error(await screen.findByRole('img', { name: 'Photo 1' }))
  expect(await screen.findByText('Couldn’t load this photo.')).toBeVisible()
})

it('explains a failed sign-out and allows another try', async () => {
  signOut.mockRejectedValueOnce(new Error('offline'))
  renderPage()
  const button = screen.getByRole('button', { name: 'Sign out' })
  fireEvent.click(button)
  expect(await screen.findByText(/Couldn’t sign you out/)).toBeVisible()
  expect(button).not.toHaveAttribute('aria-busy')
  expect(await screen.findByText('Asha')).toBeInTheDocument()
})
