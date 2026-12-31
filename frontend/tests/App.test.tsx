import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FirebaseError } from 'firebase/app'
import {
  getAdditionalUserInfo,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import { beforeEach, expect, it, vi } from 'vitest'
import { fetchAccount } from '../src/api/account'
import { fetchProfileStatus } from '../src/api/profile'
import { fetchProfileDetails } from '../src/api/profileDetails'
import { fetchProfiles } from '../src/api/profiles'
import { requestPriyaReply } from '../src/api/chat'
import App from '../src/App'

vi.mock('firebase/auth')
vi.mock('../src/api/account', () => ({ fetchAccount: vi.fn() }))
vi.mock('../src/api/chat', () => ({ requestPriyaReply: vi.fn() }))
vi.mock('../src/api/photos', () => ({
  uploadProfilePhoto: vi.fn(),
  deleteProfilePhoto: vi.fn(),
  fetchPhoto: vi.fn(),
}))
vi.mock('../src/api/profileDetails', () => ({ fetchProfileDetails: vi.fn() }))
vi.mock('../src/api/profile')
vi.mock('../src/api/profiles')
vi.mock('../src/lib/firebase', () => ({
  auth: { currentUser: null },
  getAuthToken: vi.fn(),
}))

let notifySession: (user: object | null) => void

const setSession = (user: object | null) => act(() => notifySession(user))
const goTo = (path: string) => window.history.replaceState(null, '', path)
const findTitle = (name: string) =>
  screen.findByRole('heading', { level: 1, name })
const getGoogleButton = () =>
  screen.getByRole('button', { name: 'Continue with Google' })

function open(path: string, user: object | null = null) {
  goTo(path)
  render(<App />)
  setSession(user)
}

/** Like Firebase, reports the session before the sign-in call finishes. */
function acceptSignIn(isNewUser: boolean) {
  vi.mocked(getAdditionalUserInfo).mockReturnValue({
    isNewUser,
    providerId: 'google.com',
    profile: null,
  })
  vi.mocked(signInWithPopup).mockImplementation(async () => {
    const user = { uid: 'user-1' }
    notifySession(user)
    return { user } as never
  })
}

const refuseSignIn = (code: string) =>
  vi.mocked(signInWithPopup).mockRejectedValue(new FirebaseError(code, ''))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(fetchProfileStatus).mockResolvedValue({
    isComplete: true,
    isCompleted: true,
  })
  vi.mocked(fetchProfiles).mockResolvedValue([
    {
      id: 'demo-01',
      isDemo: true,
      name: 'Aanya',
      age: 27,
      location: 'Mumbai, India',
      interests: [],
      bio: null,
      photo: { type: 'demo', url: '/demo-profiles/demo-01.svg' },
    },
  ])
  vi.mocked(requestPriyaReply).mockReturnValue(new Promise(() => {}))
  vi.mocked(onAuthStateChanged).mockImplementation((_auth, listener) => {
    notifySession = listener as typeof notifySession
    return () => {}
  })
})

it.each([
  ['/', 'Meetly'],
  ['/home', 'Meetly'],
  ['/design-system', 'Design system'],
  ['/unknown', 'Page not found'],
])('renders %s inside the main landmark when signed out', async (path, name) => {
  open(path)
  expect(screen.getByRole('main')).toContainElement(await findTitle(name))
})

it('shows neither the app nor sign-in while restoring the session', () => {
  goTo('/chat')
  render(<App />)
  expect(screen.getByRole('status')).toHaveTextContent('Loading…')
  expect(screen.queryByRole('heading')).not.toBeInTheDocument()
})

it('continues to the profiles with a saved session', async () => {
  open('/', {})
  expect(await findTitle('Discover')).toBeInTheDocument()
})

it.each([
  ['a new user', '/', true, 'Priya'],
  ['a new user who asked for another page', '/home', true, 'Priya'],
  ['a returning user', '/', false, 'Discover'],
  ['a returning user who asked for the chat', '/chat', false, 'Priya'],
])('takes %s to the right page', async (_who, path, isNewUser, title) => {
  acceptSignIn(isNewUser)
  open(path)
  fireEvent.click(getGoogleButton())
  expect(await findTitle(title)).toBeInTheDocument()
})

it('stays quiet when the user closes the Google window', async () => {
  refuseSignIn('auth/popup-closed-by-user')
  open('/')
  fireEvent.click(getGoogleButton())

  expect(getGoogleButton()).toHaveAttribute('aria-busy', 'true')
  await waitFor(() => expect(getGoogleButton()).not.toHaveAttribute('aria-busy'))
  expect(screen.getByRole('alert')).toBeEmptyDOMElement()
})

it('explains a blocked Google window', async () => {
  refuseSignIn('auth/popup-blocked')
  open('/')
  fireEvent.click(getGoogleButton())
  expect(await screen.findByText(/Allow pop-ups/)).toBeInTheDocument()
})

it('explains a session that ended by itself', async () => {
  open('/chat', {})
  setSession(null)
  expect(await findTitle('Meetly')).toBeInTheDocument()
  expect(screen.getByText(/Your session has ended/)).toBeInTheDocument()
})

it('shows the account and returns to the landing page on sign-out', async () => {
  vi.mocked(fetchAccount).mockResolvedValue({ uid: '1', email: 'a@b.test' })
  vi.mocked(signOut).mockImplementation(async () => notifySession(null))
  open('/chat', {})

  fireEvent.click(await screen.findByRole('button', { name: 'Account' }))
  expect(await screen.findByText('a@b.test')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

  expect(await findTitle('Meetly')).toBeInTheDocument()
  expect(screen.queryByText(/session has ended/)).not.toBeInTheDocument()
})

it('offers a retry when the account cannot be loaded', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(fetchAccount).mockRejectedValueOnce(new Error('offline'))
  vi.mocked(fetchAccount).mockResolvedValueOnce({ uid: '1', email: 'a@b.test' })
  open('/chat', {})

  fireEvent.click(await screen.findByRole('button', { name: 'Account' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))

  expect(await screen.findByText('a@b.test')).toBeInTheDocument()
})

it('returns from the chat to the profiles', async () => {
  open('/chat', {})
  fireEvent.click(await screen.findByRole('link', { name: 'Back to home' }))
  expect(await screen.findByRole('article', { name: 'Aanya, 27' })).toBeVisible()
})

it.each(['/', '/home', '/profile'])(
  'takes a user with an incomplete profile from %s to Priya',
  async (path) => {
    vi.mocked(fetchProfileStatus).mockResolvedValue({
      isComplete: false,
      isCompleted: false,
    })
    open(path, {})
    expect(await findTitle('Priya')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/chat')
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account' })).toBeInTheDocument()
  },
)

it('shows no profiles while the own profile cannot be checked', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(fetchProfileStatus).mockRejectedValueOnce(new Error('offline'))
  open('/home', {})
  expect(await screen.findByText(/Couldn’t load your profile/)).toBeVisible()
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await findTitle('Discover')).toBeInTheDocument()
})

it('checks the profile again when another account signs in', async () => {
  open('/home', { uid: 'completed-user' })
  expect(await findTitle('Discover')).toBeInTheDocument()

  // Firebase reports it here when the user switches accounts in another tab.
  vi.mocked(fetchProfileStatus).mockResolvedValue({
    isComplete: false,
    isCompleted: false,
  })
  setSession({ uid: 'incomplete-user' })
  expect(await findTitle('Priya')).toBeInTheDocument()
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
})

it('opens the own profile from the profiles, and leads back', async () => {
  vi.mocked(fetchAccount).mockResolvedValue({ uid: '1', email: 'a@b.test' })
  vi.mocked(fetchProfileDetails).mockResolvedValue({ answered: [], open: [] })
  open('/home', {})
  fireEvent.click(await screen.findByRole('link', { name: 'Your profile' }))
  expect(await findTitle('Your profile')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'Back to home' }))
  expect(await findTitle('Discover')).toBeInTheDocument()
})
