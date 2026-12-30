import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ChipGroup,
  DateOfBirthPicker,
  LocationPicker,
  PhotoUpload,
} from '../../../src/components/ui'
import type { Place } from '../../../src/api/places'

// The map needs real layout and network access, so browsers test it instead.
vi.mock('../../../src/components/ui/PlaceMap', () => ({ PlaceMap: () => null }))

describe('ChipGroup', () => {
  it('adds, removes and stops at the limit', () => {
    const onChange = vi.fn()
    render(
      <ChipGroup
        label="Interests"
        options={['Art', 'Books', 'Film']}
        value={['Art', 'Books']}
        max={2}
        onChange={onChange}
      />,
    )

    expect(screen.getByRole('button', { name: 'Film' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Art' }))
    expect(onChange).toHaveBeenCalledWith(['Books'])
  })
})

describe('DateOfBirthPicker', () => {
  const choose = (label: string, value: number | string) =>
    fireEvent.change(screen.getByRole('combobox', { name: label }), {
      target: { value: String(value) },
    })

  it('reports a date only once it is complete', () => {
    const onChange = vi.fn()
    render(<DateOfBirthPicker onChange={onChange} />)

    choose('Day', 7)
    choose('Month', 3)
    expect(onChange).toHaveBeenLastCalledWith(null)
    choose('Year', 1995)
    expect(onChange).toHaveBeenLastCalledWith('1995-03-07')
  })

  it('rejects people below the minimum age and says why', () => {
    const onChange = vi.fn()
    render(<DateOfBirthPicker onChange={onChange} />)

    choose('Day', 1)
    choose('Month', 1)
    choose('Year', new Date().getFullYear() - 10)

    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(screen.getByRole('group')).toHaveAccessibleDescription(
      'You must be at least 18 to use Meetly.',
    )
  })

  it('clears a day that does not exist in the chosen month', () => {
    const onChange = vi.fn()
    render(<DateOfBirthPicker onChange={onChange} />)

    choose('Day', 31)
    choose('Year', 1995)
    choose('Month', 4)

    expect(screen.getByRole('combobox', { name: 'Day' })).toHaveValue('')
    expect(onChange).toHaveBeenLastCalledWith(null)
  })
})

describe('LocationPicker', () => {
  const coordinates = { latitude: 18.52, longitude: 73.86 }
  const pune: Place = { id: '1', name: 'Pune', region: 'India', ...coordinates }
  const paris: Place = {
    id: '2',
    name: 'Paris',
    region: 'France',
    ...coordinates,
  }
  const findPlaceAt = vi.fn<() => Promise<Place | null>>()
  const getInput = () => screen.getByRole('combobox', { name: 'Location' })
  const type = (value: string) => {
    fireEvent.focus(getInput())
    fireEvent.change(getInput(), { target: { value } })
  }

  it('searches, then picks with the keyboard', async () => {
    const onChange = vi.fn()
    const search = vi.fn().mockResolvedValue([pune, paris])
    render(
      <LocationPicker
        search={search}
        findPlaceAt={findPlaceAt}
        onChange={onChange}
      />,
    )

    type('Pa')
    await screen.findByRole('option', { name: /Pune/ })
    fireEvent.keyDown(getInput(), { key: 'ArrowDown' })
    fireEvent.keyDown(getInput(), { key: 'ArrowDown' })
    fireEvent.keyDown(getInput(), { key: 'Enter' })

    expect(onChange).toHaveBeenLastCalledWith(paris)
    expect(getInput()).toHaveValue('Paris, France')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('withdraws the choice when the text is edited', async () => {
    const onChange = vi.fn()
    const search = vi.fn().mockResolvedValue([pune])
    render(
      <LocationPicker
        search={search}
        findPlaceAt={findPlaceAt}
        onChange={onChange}
      />,
    )

    type('Pu')
    fireEvent.click(await screen.findByRole('option', { name: /Pune/ }))
    expect(onChange).toHaveBeenLastCalledWith(pune)
    type('Pun')
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('ignores results of an outdated search', async () => {
    let finishFirst: (places: Place[]) => void = () => {}
    const search = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<Place[]>((resolve) => {
          finishFirst = resolve
        }),
      )
      .mockResolvedValueOnce([paris])
    render(
      <LocationPicker
        search={search}
        findPlaceAt={findPlaceAt}
        onChange={vi.fn()}
      />,
    )

    type('Pu')
    await vi.waitFor(() => expect(search).toHaveBeenCalledOnce())
    type('Pa')
    await screen.findByRole('option', { name: /Paris/ })
    finishFirst([pune])
    await Promise.resolve()

    expect(screen.queryByRole('option', { name: /Pune/ })).toBeNull()
  })

  it('explains empty results and failures', async () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const search = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('offline'))
    render(
      <LocationPicker
        search={search}
        findPlaceAt={findPlaceAt}
        onChange={vi.fn()}
      />,
    )

    type('Zz')
    expect(await screen.findByText(/No places found/)).toBeInTheDocument()
    type('Zzz')
    expect(await screen.findByText(/Couldn’t search/)).toBeInTheDocument()
    logError.mockRestore()
  })
})

describe('LocationPicker current position', () => {
  const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>()
  const mumbai: Place = {
    id: '3',
    name: 'Mumbai',
    region: 'India',
    latitude: 19.08,
    longitude: 72.88,
  }

  const renderPicker = (found: Place | null = mumbai) => {
    const onChange = vi.fn()
    const findPlaceAt = vi.fn().mockResolvedValue(found)
    render(
      <LocationPicker
        search={vi.fn()}
        findPlaceAt={findPlaceAt}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Locate me' }))
    return { onChange, findPlaceAt }
  }

  const succeed: Geolocation['getCurrentPosition'] = (onSuccess) =>
    onSuccess({
      coords: { latitude: 19.076_09, longitude: 72.877_43 },
    } as GeolocationPosition)

  beforeEach(() => {
    getCurrentPosition.mockReset()
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shares only a rounded position and picks the place found', async () => {
    getCurrentPosition.mockImplementation(succeed)
    const { onChange, findPlaceAt } = renderPicker()

    expect(await screen.findByDisplayValue('Mumbai, India')).toBeInTheDocument()
    expect(onChange).toHaveBeenLastCalledWith(mumbai)
    expect(findPlaceAt).toHaveBeenCalledWith(
      { latitude: 19.08, longitude: 72.88 },
      expect.any(AbortSignal),
    )
  })

  it('explains blocked access and offers search instead', async () => {
    getCurrentPosition.mockImplementation((_onSuccess, onError) =>
      onError?.({
        code: 1,
        PERMISSION_DENIED: 1,
        message: 'denied',
      } as GeolocationPositionError),
    )
    renderPicker()

    expect(await screen.findByText(/access is blocked/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Locate me' })).toBeEnabled()
  })

  it('says when no place is found', async () => {
    getCurrentPosition.mockImplementation(succeed)
    renderPicker(null)

    expect(
      await screen.findByText(/Couldn’t find your location/),
    ).toBeInTheDocument()
  })

  it('lets typing cancel a pending request', async () => {
    let finish = () => {}
    getCurrentPosition.mockImplementation((onSuccess, onError) => {
      finish = () => succeed(onSuccess, onError)
    })
    const { findPlaceAt } = renderPicker()

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'P' } })
    finish()
    await Promise.resolve()

    expect(findPlaceAt).not.toHaveBeenCalled()
    expect(screen.getByRole('combobox')).toHaveValue('P')
  })
})

describe('PhotoUpload', () => {
  const photo = (name: string, type = 'image/jpeg') =>
    new File(['x'], name, { type })
  const add = (...files: File[]) =>
    fireEvent.change(screen.getByLabelText(/Add photos/), { target: { files } })

  // jsdom does not implement object URLs.
  beforeEach(() => {
    let count = 0
    URL.createObjectURL = vi.fn(() => `blob:${++count}`)
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    Reflect.deleteProperty(URL, 'createObjectURL')
    Reflect.deleteProperty(URL, 'revokeObjectURL')
  })

  it('adds and removes photos, releasing their previews', () => {
    const onChange = vi.fn()
    const [first, second] = [photo('a.jpg'), photo('b.jpg')]
    const { unmount } = render(<PhotoUpload onChange={onChange} />)

    add(first, second)
    expect(onChange).toHaveBeenLastCalledWith([first, second])

    fireEvent.click(screen.getByRole('button', { name: 'Remove photo 1' }))
    expect(onChange).toHaveBeenLastCalledWith([second])
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:1')
    expect(screen.getByRole('group')).toHaveFocus()

    unmount()
    expect(URL.revokeObjectURL).toHaveBeenLastCalledWith('blob:2')
  })

  it('rejects wrong types and oversized files but keeps valid ones', () => {
    const onChange = vi.fn()
    const valid = photo('ok.png', 'image/png')
    const large = photo('large.jpg')
    Object.defineProperty(large, 'size', { value: 11 * 1024 * 1024 })
    render(<PhotoUpload onChange={onChange} />)

    add(photo('notes.pdf', 'application/pdf'), large, valid)

    expect(onChange).toHaveBeenCalledExactlyOnceWith([valid])
    expect(screen.getByText(/notes\.pdf isn’t/)).toHaveTextContent(
      'large.jpg is larger than 10 MB.',
    )
  })

  it('stops at the maximum', () => {
    render(<PhotoUpload max={2} onChange={vi.fn()} />)

    add(photo('a.jpg'), photo('b.jpg'), photo('c.jpg'))

    expect(screen.getAllByRole('img')).toHaveLength(2)
    expect(screen.getByText('You can add up to 2 photos.')).toBeInTheDocument()
    expect(screen.getByLabelText(/All photos added/)).toBeDisabled()
  })
})
