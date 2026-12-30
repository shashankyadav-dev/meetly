import { useState, type ReactNode } from 'react'
import type { ProfileDetail, ProfileDetails } from '../../api/profileDetails'
import { formatDateOfBirth } from '../../lib/dateOfBirth'
import { Badge, Card } from '../ui'
import { StoredPhoto } from './StoredPhoto'

/** Everything the user has answered, and what is still open. */
export function OwnProfile({ details }: { details: ProfileDetails }) {
  return (
    <Card>
      <dl className="divide-y divide-line">
        {details.answered.map((detail) => (
          <Row key={detail.field} label={detail.label}>
            <Answer detail={detail} />
          </Row>
        ))}
        {details.open.map(({ field, label, isOutdated }) => (
          <Row key={field} label={label}>
            <span className="text-ink-secondary">
              {isOutdated ? 'Needs a new answer' : 'Not answered yet'}
            </span>
          </Row>
        ))}
      </dl>
    </Card>
  )
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="py-4 first:pt-0 last:pb-0">
    <dt className="text-sm text-ink-secondary">{label}</dt>
    <dd className="mt-1 wrap-anywhere whitespace-pre-line">{children}</dd>
  </div>
)

function Answer({ detail }: { detail: ProfileDetail }) {
  switch (detail.type) {
    case 'text':
      return detail.text
    case 'dateOfBirth':
      return <DateOfBirth date={detail.date} />
    case 'list':
      return (
        <ul className="flex flex-wrap gap-2 pt-1">
          {detail.items.map((item) => (
            <li key={item} className="flex min-w-0">
              <Badge>{item}</Badge>
            </li>
          ))}
        </ul>
      )
    case 'photos':
      return (
        <ul className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3 sm:gap-3">
          {detail.photoIds.map((photoId, index) => (
            <li
              key={photoId}
              className="relative aspect-3/4 overflow-hidden rounded-md border border-line bg-canvas"
            >
              <StoredPhoto photoId={photoId} alt={`Photo ${index + 1}`} />
              {index === 0 && (
                <span className="absolute bottom-1.5 left-1.5 flex">
                  <Badge className="bg-surface">Main</Badge>
                </span>
              )}
            </li>
          ))}
        </ul>
      )
  }
}

function DateOfBirth({ date }: { date: string }) {
  const [today] = useState(() => new Date())
  return formatDateOfBirth(date, today)
}
