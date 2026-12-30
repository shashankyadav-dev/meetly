import { useState } from 'react'
import { findPlaceAt, searchPlaces } from '../../api/places'
import {
  ChipGroup,
  DateOfBirthPicker,
  LocationPicker,
  PhotoUpload,
} from '../../components/ui'
import { ChatDemo } from './ChatDemo'
import { interests } from './samples'
import { Section } from './Section'

const ignoreChange = () => {}

function ChipGroupExample() {
  const [selected, setSelected] = useState(['Travel', 'Books'])

  return (
    <ChipGroup
      label="Interests"
      hint={`${selected.length} of 3 chosen.`}
      options={interests}
      max={3}
      value={selected}
      onChange={setSelected}
    />
  )
}

export function Pickers() {
  return (
    <>
      <Section
        title="Chip group"
        description="Choose several. Other options pause at the limit."
      >
        <ChipGroupExample />
      </Section>

      <Section
        title="Date of birth picker"
        description="Checks the date exists and the minimum age."
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <DateOfBirthPicker
            hint="You must be 18 or older."
            onChange={ignoreChange}
          />
          <DateOfBirthPicker
            label="With an error"
            error="Enter your date of birth."
            onChange={ignoreChange}
          />
        </div>
      </Section>

      <Section
        title="Location picker"
        description="Search for a place or use the current position, shown on a map."
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <LocationPicker
            hint="Your position is rounded to about 1 km."
            search={searchPlaces}
            findPlaceAt={findPlaceAt}
            onChange={ignoreChange}
          />
          <LocationPicker
            label="Disabled"
            disabled
            search={searchPlaces}
            findPlaceAt={findPlaceAt}
            onChange={ignoreChange}
          />
        </div>
      </Section>

      <Section
        title="Photo upload"
        description="JPG, PNG or WebP up to 10 MB. The first photo is the main one."
      >
        <PhotoUpload
          className="max-w-dialog"
          hint="Add up to 6 photos."
          onChange={ignoreChange}
        />
      </Section>

      <Section
        title="Chat pickers"
        description="A playable demo: quick replies, then each picker inside the conversation."
      >
        <ChatDemo />
      </Section>
    </>
  )
}
