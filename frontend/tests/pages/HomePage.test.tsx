import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it, vi } from 'vitest'
import { fetchPhoto } from '../../src/api/photos'
import { fetchProfiles, type Profile } from '../../src/api/profiles'
import { HomePage } from '../../src/pages/HomePage'

vi.mock('../../src/api/profiles')
vi.mock('../../src/api/photos')

const profiles: Profile[] = [
  {
    id: 'user-1',
    isDemo: false,
    name: 'Aanya',
    age: 27,
    location: 'Mumbai, India',
    interests: ['Film', 'Books', 'Yoga', 'Chess'],
    bio: 'Film editor.',
    photo: { type: 'stored', photoId: 'photo-1' },
  },
  {
    id: 'demo-01',
    isDemo: true,
    name: 'Rohan',
    age: 29,
    location: 'Bengaluru, India',
    interests: [],
    bio: null,
    photo: { type: 'demo', url: '/demo-profiles/demo-01.svg' },
  },
]

const renderPage = () => render(<HomePage />, { wrapper: MemoryRouter })
const findCard = (name: RegExp) => screen.findByRole('article', { name })

function drag(card: HTMLElement, x: number, y = 0) {
  const pointer = { pointerId: 1, isPrimary: true, button: 0 }
  fireEvent.pointerDown(card, { ...pointer, clientX: 200, clientY: 200 })
  fireEvent.pointerMove(card, {
    ...pointer,
    clientX: 200 + x,
    clientY: 200 + y,
  })
  fireEvent.pointerUp(card, { ...pointer, clientX: 200 + x, clientY: 200 + y })
}

beforeEach(() => {
  // jsdom does not implement pointer capture.
  Element.prototype.setPointerCapture = () => {}
  // Neither does it implement object URLs, so the photo stays in loading.
  vi.mocked(fetchPhoto).mockReturnValue(new Promise(() => {}))
  vi.mocked(fetchProfiles).mockResolvedValue(profiles)
})

it('links to the own profile', async () => {
  renderPage()
  expect(screen.getByRole('link', { name: 'Your profile' })).toHaveAttribute(
    'href',
    '/profile',
  )
  expect(await findCard(/Aanya/)).toBeInTheDocument()
})

it('shows the details of each profile', async () => {
  renderPage()

  const card = within(await findCard(/Aanya/))
  expect(
    card.getByRole('heading', { name: 'Aanya, 27' }),
  ).toBeInTheDocument()
  expect(card.getByText('Mumbai, India')).toBeInTheDocument()
  expect(card.getByText('Film editor.')).toBeInTheDocument()
  expect(
    within(card.getByRole('list', { name: 'Interests' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['Film', 'Books', 'Yoga'])
  expect(screen.getAllByRole('article')).toHaveLength(2)
})

it('marks demo profiles only, and loads photos of users from the backend', async () => {
  renderPage()

  const user = await findCard(/Aanya/)
  const demo = screen.getByRole('article', { name: /Rohan/ })
  expect(within(user).queryByText('Demo profile')).toBeNull()
  expect(within(demo).getByText('Demo profile')).toBeInTheDocument()
  expect(demo.querySelector('img')).toHaveAttribute(
    'src',
    '/demo-profiles/demo-01.svg',
  )
  expect(fetchPhoto).toHaveBeenCalledExactlyOnceWith(
    'photo-1',
    expect.any(AbortSignal),
  )
})

it.each([
  [150, 'You liked Aanya.'],
  [-150, 'You unliked Aanya.'],
])('decides when dragged by %i px', async (distance, message) => {
  renderPage()

  drag(await findCard(/Aanya/), distance)

  expect(await screen.findByText(message)).toBeInTheDocument()
  expect(screen.queryByRole('article', { name: /Aanya/ })).toBeNull()
  expect(screen.getByRole('article', { name: /Rohan/ })).toBeInTheDocument()
})

it('gives and withdraws a green flag without leaving the profile', async () => {
  renderPage()
  const button = await screen.findByRole('button', {
    name: 'Green flag for Aanya',
  })

  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(button)
  expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getAllByRole('article')).toHaveLength(2)
})

it('ignores short drags and vertical scrolling', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  renderPage()
  const card = await findCard(/Aanya/)

  drag(card, 60)
  drag(card, 120, 300)
  vi.advanceTimersByTime(1000)

  expect(card).toBeInTheDocument()
  vi.useRealTimers()
})

it('ends with an empty state that can bring the profiles back', async () => {
  renderPage()

  fireEvent.click(await screen.findByRole('button', { name: /^Like Aanya/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Unlike Rohan/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'See them again' }))

  expect(await findCard(/Aanya/)).toBeInTheDocument()
})

it('offers a retry when loading fails', async () => {
  const logError = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(fetchProfiles).mockRejectedValueOnce(new Error('offline'))
  renderPage()

  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))

  expect(await findCard(/Aanya/)).toBeInTheDocument()
  logError.mockRestore()
})
