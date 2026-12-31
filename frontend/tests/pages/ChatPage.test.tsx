import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  requestPriyaReply,
  type BioReview,
  type OptionsRequest,
  type PickerRequest,
  type PriyaReply,
} from '../../src/api/chat'
import { ApiError } from '../../src/api/client'
import { deleteProfilePhoto, uploadProfilePhoto } from '../../src/api/photos'
import { searchPlaces } from '../../src/api/places'
import {
  approveBio,
  completeProfile,
  fetchProfileStatus,
  saveBio,
  saveProfileAnswer,
} from '../../src/api/profile'
import { ProfileProvider } from '../../src/profile/ProfileProvider'
import { ChatPage } from '../../src/pages/ChatPage'

vi.mock('../../src/api/chat', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/api/chat')>()),
  requestPriyaReply: vi.fn(),
}))

vi.mock('../../src/api/profile')
vi.mock('../../src/components/auth/AccountMenu', () => ({
  AccountMenu: () => null,
}))
vi.mock('../../src/api/photos', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/api/photos')>()),
  uploadProfilePhoto: vi.fn(),
  deleteProfilePhoto: vi.fn(),
}))
vi.mock('../../src/api/places', () => ({
  searchPlaces: vi.fn(),
  findPlaceAt: vi.fn(),
}))

const fetchStatus = vi.mocked(fetchProfileStatus)
const incomplete = { isComplete: false, isCompleted: false }
const complete = { isComplete: true, isCompleted: false }
const completed = { isComplete: true, isCompleted: true }
const saveAnswer = vi.mocked(saveProfileAnswer)
const uploadPhoto = vi.mocked(uploadProfilePhoto)
const deletePhoto = vi.mocked(deleteProfilePhoto)
const requestReply = vi.mocked(requestPriyaReply)
const reply = (
  text: string,
  picker: PriyaReply['picker'] = null,
  bio: BioReview | null = null,
): PriyaReply => ({ text, picker, bio })
const greeting = 'Greeting from the API'

const getInput = () => screen.getByRole('textbox', { name: 'Message Priya' })
const getSendButton = () => screen.getByRole('button', { name: 'Send message' })
const getTexts = (call: number) =>
  requestReply.mock.calls[call]?.[0].map(({ text }) => text)
const type = (value: string) =>
  fireEvent.change(getInput(), { target: { value } })
const say = (text: string) => {
  type(text)
  fireEvent.click(getSendButton())
}
const renderPage = () =>
  render(
    <StrictMode>
      <MemoryRouter initialEntries={['/chat']}>
        <ProfileProvider>
          <Routes>
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/home" element={<h1>Discover</h1>} />
          </Routes>
        </ProfileProvider>
      </MemoryRouter>
    </StrictMode>,
  )

async function openChat(
  picker: PriyaReply['picker'] = null,
  bio: BioReview | null = null,
) {
  requestReply.mockResolvedValueOnce(reply(greeting, picker, bio))
  renderPage()
  await screen.findByText(greeting)
}

beforeEach(() => {
  requestReply.mockReset()
  saveAnswer.mockReset()
  vi.mocked(approveBio).mockReset()
  vi.mocked(saveBio).mockReset()
  vi.mocked(completeProfile).mockReset()
  fetchStatus.mockReset()
  fetchStatus.mockResolvedValue(incomplete)
  uploadPhoto.mockReset()
  deletePhoto.mockReset()
  // jsdom has no previews of files.
  URL.createObjectURL = () => 'blob:photo'
  URL.revokeObjectURL = () => {}
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

it('opens with a generated greeting, requested once', async () => {
  let resolveGreeting: (greeting: PriyaReply) => void = () => {}
  requestReply.mockReturnValue(
    new Promise((resolve) => {
      resolveGreeting = resolve
    }),
  )
  renderPage()

  expect(screen.getByText('typing')).toBeInTheDocument()
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  await waitFor(() => expect(requestReply).toHaveBeenCalledOnce())
  expect(getTexts(0)).toEqual([])

  await act(async () => resolveGreeting(reply(greeting)))
  expect(screen.getByText(greeting)).toBeInTheDocument()
  expect(screen.queryByText('typing')).not.toBeInTheDocument()
})

it('offers a retry when the greeting fails', async () => {
  requestReply.mockRejectedValueOnce(new ApiError(502, null))
  requestReply.mockResolvedValueOnce(reply(greeting))
  renderPage()

  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(greeting)).toBeInTheDocument()
})

it('sends a typed message with the conversation and shows the reply', async () => {
  await openChat()
  requestReply.mockResolvedValueOnce(reply('Lovely.'))

  type('  Hello  ')
  fireEvent.keyDown(getInput(), { key: 'Enter' })

  expect(screen.getByText('Hello')).toBeInTheDocument()
  expect(getInput()).toHaveValue('')
  expect(screen.getByText('typing')).toBeInTheDocument()
  expect(getTexts(1)).toEqual([greeting, 'Hello'])
  expect(await screen.findByText('Lovely.')).toBeInTheDocument()
})

it('blocks a second message, but keeps its draft, while Priya replies', async () => {
  await openChat()
  requestReply.mockReturnValue(new Promise(() => {}))
  type('First')
  const form = getInput().closest('form') as HTMLFormElement
  // Both submissions arrive before React can render in between.
  act(() => {
    form.requestSubmit()
    form.requestSubmit()
  })
  expect(screen.getAllByText('First')).toHaveLength(1)

  type('Second')
  expect(getSendButton()).toBeDisabled()
  fireEvent.keyDown(getInput(), { key: 'Enter' })

  expect(getInput()).toHaveValue('Second')
  expect(requestReply).toHaveBeenCalledTimes(2)
})

it('does not send blank text, Shift+Enter or input method confirmations', async () => {
  await openChat()
  type('   ')
  fireEvent.keyDown(getInput(), { key: 'Enter' })
  type('Hello')
  fireEvent.keyDown(getInput(), { key: 'Enter', shiftKey: true })
  fireEvent.keyDown(getInput(), { key: 'Enter', isComposing: true })
  fireEvent.keyDown(getInput(), { key: 'Enter', keyCode: 229 })

  expect(requestReply).toHaveBeenCalledOnce()
})

it('offers a retry when the reply fails, without repeating the message', async () => {
  await openChat()
  requestReply.mockRejectedValueOnce(new ApiError(504, null))
  requestReply.mockResolvedValueOnce(reply('Lovely.'))

  say('Hello')
  expect(await screen.findByText(/took too long/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

  expect(screen.queryByText(/took too long/)).not.toBeInTheDocument()
  expect(screen.getByRole('log')).toHaveFocus()
  expect(await screen.findByText('Lovely.')).toBeInTheDocument()
  expect(screen.getAllByText('Hello')).toHaveLength(1)
  expect(getTexts(2)).toEqual([greeting, 'Hello'])
})

it('leaves a refused message out of later requests', async () => {
  await openChat()
  requestReply.mockRejectedValueOnce(new ApiError(422, null))
  requestReply.mockResolvedValueOnce(reply('Better.'))

  say('Refused')
  expect(await screen.findByText(/differently/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()

  say('Polite')
  expect(await screen.findByText('Better.')).toBeInTheDocument()
  expect(getTexts(2)).toEqual([greeting, 'Polite'])
  expect(screen.getByText('Refused')).toBeInTheDocument()
})

const datePicker: PickerRequest = {
  field: 'dateOfBirth',
  label: 'Date of birth',
  inputMethod: 'date_picker',
  minAge: 21,
}
const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const chooseDate = (year = '1996') => {
  choose('Day', '12')
  choose('Month', '4')
  choose('Year', year)
}
const getContinue = () => screen.getByRole('button', { name: 'Continue' })

it('saves the answer of a picker and tells Priya', async () => {
  await openChat(datePicker)
  expect(screen.getByRole('log')).toHaveFocus()

  saveAnswer.mockResolvedValueOnce({ isSaved: true })
  requestReply.mockResolvedValueOnce(reply('Thank you.'))
  chooseDate()
  fireEvent.click(getContinue())
  fireEvent.click(getContinue())

  expect(await screen.findByText('Thank you.')).toBeInTheDocument()
  expect(saveAnswer).toHaveBeenCalledOnce()
  expect(saveAnswer.mock.calls[0]?.slice(0, 2)).toEqual([
    'dateOfBirth',
    '1996-04-12',
  ])
  expect(getTexts(1)).toEqual([greeting, '12 April 1996'])
  expect(screen.queryByLabelText('Day')).not.toBeInTheDocument()
  expect(getInput()).toBeEnabled()
})

it('lets the user type something else while a picker is open', async () => {
  await openChat(datePicker)
  requestReply.mockResolvedValueOnce(reply('Canberra.'))
  say('What is the capital of Australia?')

  expect(await screen.findByText('Canberra.')).toBeInTheDocument()
  expect(getTexts(1)).toEqual([greeting, 'What is the capital of Australia?'])
  expect(screen.queryByLabelText('Day')).not.toBeInTheDocument()
  expect(saveAnswer).not.toHaveBeenCalled()

  requestReply.mockResolvedValueOnce(reply('When were you born?', datePicker))
  say('Thanks')
  expect(await screen.findByLabelText('Day')).toBeInTheDocument()
})

it('sends nothing typed while a picker is saving, and keeps the draft', async () => {
  await openChat(datePicker)
  let finishSaving = (_result: { isSaved: boolean }) => {}
  saveAnswer.mockReturnValueOnce(
    new Promise((resolve) => {
      finishSaving = resolve
    }),
  )
  chooseDate()
  fireEvent.click(getContinue())
  type('One question')
  expect(getSendButton()).toBeDisabled()
  fireEvent.keyDown(getInput(), { key: 'Enter' })
  expect(requestReply).toHaveBeenCalledOnce()
  expect(saveAnswer.mock.calls[0]?.[2]?.aborted).toBe(false)

  requestReply.mockResolvedValueOnce(reply('Thank you.'))
  await act(async () => finishSaving({ isSaved: true }))
  expect(await screen.findByText('Thank you.')).toBeInTheDocument()
  expect(getTexts(1)).toEqual([greeting, '12 April 1996'])
  expect(getInput()).toHaveValue('One question')
  expect(getSendButton()).toBeEnabled()
})

it('does not interrupt a draft when a picker opens', async () => {
  await openChat()
  let finishReply = (_reply: PriyaReply) => {}
  requestReply.mockReturnValueOnce(
    new Promise((resolve) => {
      finishReply = resolve
    }),
  )
  say('Hi')
  getInput().focus()
  type('And also')
  await act(async () => finishReply(reply('When were you born?', datePicker)))
  expect(screen.getByLabelText('Day')).toBeInTheDocument()
  expect(getInput()).toHaveFocus()
  expect(getInput()).toHaveValue('And also')
})

it('uses the limits of the requirement in the picker', async () => {
  await openChat(datePicker)
  chooseDate(String(new Date().getFullYear() - 19))
  expect(screen.getByText(/at least 21/)).toBeInTheDocument()
  expect(getContinue()).toBeDisabled()
})

it('keeps the picker open and does not tell Priya when saving fails', async () => {
  await openChat(datePicker)
  chooseDate()

  saveAnswer.mockRejectedValueOnce(new ApiError(500, null))
  fireEvent.click(getContinue())
  expect(await screen.findByText(/Couldn’t save this/)).toBeInTheDocument()

  saveAnswer.mockResolvedValueOnce({ isSaved: false })
  fireEvent.click(getContinue())
  expect(await screen.findByText(/can’t be used/)).toBeInTheDocument()
  expect(requestReply).toHaveBeenCalledOnce()
  expect(screen.getByLabelText('Day')).toBeInTheDocument()
})

it('lets the user put a picker off, without saving anything', async () => {
  await openChat(datePicker)
  requestReply.mockResolvedValueOnce(reply('No problem.'))
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }))

  expect(await screen.findByText('No problem.')).toBeInTheDocument()
  expect(getTexts(1)).toEqual([greeting, 'Not now'])
  expect(saveAnswer).not.toHaveBeenCalled()
  expect(getInput()).toBeEnabled()
})

it('saves a searched place with its position', async () => {
  const pune = {
    name: 'Pune',
    region: 'Maharashtra, India',
    latitude: 18.52,
    longitude: 73.86,
  }
  vi.mocked(searchPlaces).mockResolvedValue([{ id: 'R1', ...pune }])
  await openChat({
    field: 'location',
    label: 'Location',
    inputMethod: 'location_picker',
  })
  saveAnswer.mockResolvedValueOnce({ isSaved: true })
  requestReply.mockResolvedValueOnce(reply('Nice city.'))

  fireEvent.focus(screen.getByRole('combobox'))
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Pune' } })
  fireEvent.click(await screen.findByRole('option'))
  fireEvent.click(getContinue())

  expect(await screen.findByText('Nice city.')).toBeInTheDocument()
  expect(saveAnswer.mock.calls[0]?.slice(0, 2)).toEqual(['location', pune])
  expect(getTexts(1)).toEqual([greeting, 'Pune, Maharashtra, India'])
})

it('searches for the place Priya passes on, but leaves the choice to the user', async () => {
  const bengaluru = {
    name: 'Bengaluru',
    region: 'Karnataka, India',
    latitude: 12.97,
    longitude: 77.59,
  }
  vi.mocked(searchPlaces).mockResolvedValue([{ id: 'R2', ...bengaluru }])
  await openChat({
    field: 'location',
    label: 'Location',
    inputMethod: 'location_picker',
    place: 'Bangalore',
  })
  expect(screen.getByRole('combobox')).toHaveValue('Bangalore')

  const option = await screen.findByRole('option')
  expect(vi.mocked(searchPlaces)).toHaveBeenLastCalledWith(
    'Bangalore',
    expect.any(AbortSignal),
  )
  expect(getContinue()).toBeDisabled()
  expect(saveAnswer).not.toHaveBeenCalled()

  saveAnswer.mockResolvedValueOnce({ isSaved: true })
  requestReply.mockResolvedValueOnce(reply('Nice city.'))
  fireEvent.click(option)
  fireEvent.click(getContinue())
  expect(await screen.findByText('Nice city.')).toBeInTheDocument()
  expect(saveAnswer.mock.calls[0]?.slice(0, 2)).toEqual(['location', bengaluru])
})

const photoPicker: PickerRequest = {
  field: 'photos',
  label: 'Profile photos',
  inputMethod: 'photo_upload',
  maxPhotos: 4,
}
const createPhoto = (name: string) => new File(['x'], name, { type: 'image/png' })
const choosePhotos = (...files: File[]) => {
  const input = document.querySelector('input[type=file]') as HTMLInputElement
  fireEvent.change(input, { target: { files } })
}
const getUploaded = () => uploadPhoto.mock.calls.map(([{ name }]) => name)

it('uploads the chosen photos in order before telling Priya', async () => {
  await openChat(photoPicker)
  expect(screen.getByText('0 of 4')).toBeInTheDocument()
  uploadPhoto.mockResolvedValueOnce('id-a').mockResolvedValueOnce('id-b')
  requestReply.mockResolvedValueOnce(reply('Great photos.'))

  choosePhotos(createPhoto('a.png'), createPhoto('b.png'))
  fireEvent.click(getContinue())
  fireEvent.click(getContinue())

  expect(await screen.findByText('Great photos.')).toBeInTheDocument()
  expect(getUploaded()).toEqual(['a.png', 'b.png'])
  expect(getTexts(1)).toEqual([greeting, 'I added 2 photos'])
})

it('turns typing off while photos are asked for, until they are skipped', async () => {
  await openChat(photoPicker)
  expect(getInput()).toBeDisabled()
  expect(getInput()).toHaveAttribute('placeholder', 'Add a photo or tap Skip')

  requestReply.mockResolvedValueOnce(reply('No problem.'))
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
  expect(await screen.findByText('No problem.')).toBeInTheDocument()
  expect(getTexts(1)?.at(-1)).toBe('Not now')
  expect(getInput()).toBeEnabled()
})

it('keeps a draft and moves the focus when typing is turned off', async () => {
  await openChat(null)
  let answer: (value: PriyaReply) => void = () => {}
  requestReply.mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve
    }),
  )
  fireEvent.change(getInput(), { target: { value: 'I am Asha' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
  getInput().focus()
  fireEvent.change(getInput(), { target: { value: 'My draft' } })
  answer(reply('Please add a photo.', photoPicker))

  expect(await screen.findByText('Please add a photo.')).toBeInTheDocument()
  expect(getInput()).toBeDisabled()
  expect(getInput()).toHaveValue('My draft')
  expect(screen.getByRole('log')).toHaveFocus()
})

it('continues a failed upload without storing photos twice', async () => {
  await openChat(photoPicker)
  uploadPhoto.mockResolvedValueOnce('id-a')
  uploadPhoto.mockRejectedValueOnce(new ApiError(503, null))
  choosePhotos(createPhoto('a.png'), createPhoto('b.png'))
  fireEvent.click(getContinue())
  expect(await screen.findByText(/Couldn’t save this/)).toBeInTheDocument()
  expect(requestReply).toHaveBeenCalledOnce()

  uploadPhoto.mockResolvedValueOnce('id-b')
  requestReply.mockResolvedValueOnce(reply('Great photos.'))
  fireEvent.click(getContinue())
  expect(await screen.findByText('Great photos.')).toBeInTheDocument()
  expect(getUploaded()).toEqual(['a.png', 'b.png', 'b.png'])
  expect(deletePhoto).not.toHaveBeenCalled()
})

it('names a refused photo, and deletes a stored one that is removed', async () => {
  await openChat(photoPicker)
  uploadPhoto.mockResolvedValueOnce('id-a')
  uploadPhoto.mockRejectedValueOnce(new ApiError(400, null))
  choosePhotos(createPhoto('a.png'), createPhoto('b.png'))
  fireEvent.click(getContinue())
  expect(await screen.findByText(/b\.png can’t be used/)).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Remove photo 2' }))
  fireEvent.click(screen.getByRole('button', { name: 'Remove photo 1' }))
  choosePhotos(createPhoto('c.png'))
  deletePhoto.mockResolvedValueOnce()
  uploadPhoto.mockResolvedValueOnce('id-c')
  requestReply.mockResolvedValueOnce(reply('Nice.'))
  fireEvent.click(getContinue())

  expect(await screen.findByText('Nice.')).toBeInTheDocument()
  expect(deletePhoto.mock.calls[0]?.[0]).toBe('id-a')
  expect(getUploaded()).toEqual(['a.png', 'b.png', 'c.png'])
  expect(getTexts(1)?.at(-1)).toBe('I added 1 photo')
})

it.each([
  [['adult', 'racy'], /b\.png seems to show nudity/],
  [['violence'], /b\.png seems to show violence/],
  [['racy'], /b\.png seems too revealing/],
  [['no_face'], /b\.png doesn’t seem to show a face/],
  [['document'], /b\.png seems to be a document/],
  [['screenshot'], /b\.png seems to be a screenshot/],
  [['meme'], /b\.png seems to be a meme/],
  [['unclear_face', 'possible_meme'], /b\.png doesn’t show a face clearly/],
  [['possible_weapon'], /b\.png may show a weapon/],
  [['possible_document'], /b\.png may be a document/],
  [['possible_screenshot'], /b\.png may be a screenshot/],
  [['possible_meme'], /b\.png may be a meme/],
  [['something new'], /b\.png doesn’t fit our photo rules/],
])('explains a photo rejected for %j, then takes another', async (reasons, text) => {
  await openChat(photoPicker)
  uploadPhoto.mockResolvedValueOnce('id-a')
  uploadPhoto.mockRejectedValueOnce(new ApiError(422, { error: { reasons } }))
  choosePhotos(createPhoto('a.png'), createPhoto('b.png'))
  fireEvent.click(getContinue())
  expect(await screen.findByText(text)).toBeInTheDocument()
  expect(requestReply).toHaveBeenCalledOnce()

  fireEvent.click(screen.getByRole('button', { name: 'Remove photo 2' }))
  choosePhotos(createPhoto('c.png'))
  uploadPhoto.mockResolvedValueOnce('id-c')
  requestReply.mockResolvedValueOnce(reply('Nice.'))
  fireEvent.click(getContinue())
  expect(await screen.findByText('Nice.')).toBeInTheDocument()
  expect(getUploaded()).toEqual(['a.png', 'b.png', 'c.png'])
  expect(deletePhoto).not.toHaveBeenCalled()
})

const bio: BioReview = { text: 'I hike.', maxLength: 500 }
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }))
const findDiscover = () => screen.findByRole('heading', { name: 'Discover' })

it('approves the bio shown, completes the profile and opens Discover', async () => {
  await openChat(null, bio)
  expect(getInput()).toBeEnabled()
  vi.mocked(approveBio).mockResolvedValueOnce(complete)
  fetchStatus.mockResolvedValue(complete)
  vi.mocked(completeProfile).mockResolvedValueOnce(completed)
  click('Use this bio')

  expect(await findDiscover()).toBeInTheDocument()
  expect(vi.mocked(approveBio).mock.calls[0]?.[0]).toBe('I hike.')
  expect(completeProfile).toHaveBeenCalledOnce()
  expect(requestReply).toHaveBeenCalledOnce()
})

it('opens Discover when a typed approval completes the profile', async () => {
  await openChat(null, bio)
  requestReply.mockResolvedValueOnce(reply('Complete!'))
  fetchStatus.mockResolvedValue(complete)
  vi.mocked(completeProfile).mockResolvedValueOnce(completed)
  say('We can use it')
  expect(await findDiscover()).toBeInTheDocument()
  expect(approveBio).not.toHaveBeenCalled()
})

it('continues with Priya when something is missing after the approval', async () => {
  await openChat(null, bio)
  vi.mocked(approveBio).mockResolvedValueOnce(incomplete)
  requestReply.mockResolvedValueOnce(reply('Now your photos.'))
  click('Use this bio')
  expect(await screen.findByText('Now your photos.')).toBeInTheDocument()
  expect(completeProfile).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'Use this bio' })).toBeNull()
})

it('saves an edited bio, and restores the suggestion on cancel', async () => {
  await openChat(null, bio)
  click('Edit')
  const getEditor = () => screen.getByRole('textbox', { name: 'Your bio' })
  expect(getEditor()).toHaveValue('I hike.')
  fireEvent.change(getEditor(), { target: { value: '  ' } })
  expect(screen.getByRole('button', { name: 'Save bio' })).toBeDisabled()
  click('Cancel')
  click('Edit')
  expect(getEditor()).toHaveValue('I hike.')

  fireEvent.change(getEditor(), { target: { value: ' I hike and read. ' } })
  vi.mocked(saveBio).mockRejectedValueOnce(new ApiError(500, null))
  click('Save bio')
  expect(await screen.findByText(/Couldn’t save this/)).toBeInTheDocument()

  vi.mocked(saveBio).mockResolvedValueOnce(incomplete)
  requestReply.mockResolvedValueOnce(reply('Nice words.'))
  click('Save bio')
  expect(await screen.findByText('Nice words.')).toBeInTheDocument()
  expect(vi.mocked(saveBio).mock.calls[1]?.[0]).toBe('I hike and read.')
  expect(approveBio).not.toHaveBeenCalled()
})

it('asks Priya for another bio without approving this one', async () => {
  await openChat(null, bio)
  requestReply.mockResolvedValueOnce(
    reply('And this?', null, { ...bio, text: 'Chess.' }),
  )
  click('Suggest another')
  expect(await screen.findByText('And this?')).toBeInTheDocument()
  expect(getTexts(1)?.at(-1)).toMatch(/different bio/)

  vi.mocked(approveBio).mockRejectedValueOnce(new ApiError(409, null))
  click('Use this bio')
  expect(await screen.findByText(/no longer current/)).toBeInTheDocument()
  expect(vi.mocked(approveBio).mock.calls[0]?.[0]).toBe('Chess.')
})

it('offers to check again when the profile could not be completed', async () => {
  await openChat(null, bio)
  vi.mocked(approveBio).mockResolvedValueOnce(complete)
  fetchStatus.mockResolvedValue(complete)
  vi.mocked(completeProfile).mockRejectedValueOnce(new ApiError(503, null))
  click('Use this bio')

  expect(await screen.findByText(/couldn’t be completed/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Use this bio' })).toBeNull()
  vi.mocked(completeProfile).mockResolvedValueOnce(completed)
  click('Check again')
  expect(await findDiscover()).toBeInTheDocument()
})

it('stays in the chat when the profile was completed before', async () => {
  fetchStatus.mockResolvedValue(completed)
  await openChat(null, bio)
  expect(
    await screen.findByRole('link', { name: 'Back to home' }),
  ).toBeInTheDocument()

  vi.mocked(approveBio).mockResolvedValueOnce(completed)
  requestReply.mockResolvedValueOnce(reply('Your bio is new.'))
  click('Use this bio')
  expect(await screen.findByText('Your bio is new.')).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Discover' })).toBeNull()
})

it('has no way to the profiles before the profile is completed', async () => {
  await openChat()
  await waitFor(() => expect(fetchStatus).toHaveBeenCalled())
  expect(screen.queryByRole('link', { name: 'Back to home' })).toBeNull()
})

const toChoice = (value: string, label: string, isExclusive = false) => ({
  value,
  label,
  isExclusive,
})
const genderOptions: OptionsRequest = {
  field: 'gender',
  label: 'Gender',
  inputMethod: 'single_select',
  choices: [toChoice('woman', 'Woman'), toChoice('non_binary', 'Non-binary')],
}
const dealBreakerOptions: OptionsRequest = {
  field: 'dealBreakers',
  label: 'Deal breakers',
  inputMethod: 'multi_select',
  choices: [
    toChoice('smoking', 'Smoking'),
    toChoice('drinking', 'Drinking'),
    toChoice('none', 'None', true),
  ],
}
const isPressed = (name: string) =>
  screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true'

it('saves a tapped option and tells Priya, while typing stays on', async () => {
  await openChat(genderOptions)
  expect(getInput()).toBeEnabled()
  saveAnswer.mockResolvedValueOnce({ isSaved: true })
  requestReply.mockResolvedValueOnce(reply('Thank you.'))
  click('Non-binary')

  expect(await screen.findByText('Thank you.')).toBeInTheDocument()
  expect(saveAnswer.mock.calls[0]?.slice(0, 2)).toEqual([
    'gender',
    'non_binary',
  ])
  expect(getTexts(1)).toEqual([greeting, 'Non-binary'])
  expect(screen.queryByRole('button', { name: 'Woman' })).toBeNull()
})

it('keeps the options when saving fails', async () => {
  await openChat(genderOptions)
  saveAnswer.mockRejectedValueOnce(new ApiError(500, null))
  click('Woman')
  expect(await screen.findByText(/Couldn’t save this/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Woman' })).toBeEnabled()
  expect(requestReply).toHaveBeenCalledOnce()
})

it('saves several options together, never mixed with an exclusive one', async () => {
  await openChat(dealBreakerOptions)
  expect(getContinue()).toBeDisabled()
  click('None')
  click('Smoking')
  expect(isPressed('None')).toBe(false)
  click('None')
  expect(isPressed('Smoking')).toBe(false)
  click('Smoking')
  click('Drinking')

  saveAnswer.mockResolvedValueOnce({ isSaved: true })
  requestReply.mockResolvedValueOnce(reply('Noted.'))
  fireEvent.click(getContinue())
  expect(await screen.findByText('Noted.')).toBeInTheDocument()
  expect(saveAnswer.mock.calls[0]?.slice(0, 2)).toEqual([
    'dealBreakers',
    ['smoking', 'drinking'],
  ])
  expect(getTexts(1)?.at(-1)).toBe('Smoking, Drinking')
})

it('sends selected options along with a typed answer', async () => {
  await openChat(dealBreakerOptions)
  click('Smoking')
  requestReply.mockResolvedValueOnce(reply('Noted.'))
  say('bad jokes')
  expect(await screen.findByText('Noted.')).toBeInTheDocument()
  expect(getTexts(1)?.at(-1)).toBe('Smoking, bad jokes')
  expect(saveAnswer).not.toHaveBeenCalled()
})
