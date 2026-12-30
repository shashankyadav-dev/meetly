import type { ReactNode } from 'react'

interface IconProps {
  /**
   * Adds a dark edge, so a white icon stays visible on any photo. Drawn as a
   * wider stroke because Safari misdraws CSS drop shadows on moving elements.
   */
  outlined?: boolean
}

function Icon({ outlined, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {outlined && (
        <g className="stroke-ink/70" strokeWidth="2.75">
          {children}
        </g>
      )}
      {children}
    </svg>
  )
}

export const CheckIcon = () => (
  <Icon>
    <path d="m3.5 8.5 3 3 6-7" />
  </Icon>
)

export const CloseIcon = ({ outlined }: IconProps) => (
  <Icon outlined={outlined}>
    <path d="m4 4 8 8m0-8-8 8" />
  </Icon>
)

export const BackIcon = () => (
  <Icon>
    <path d="M10 3 5 8l5 5" />
  </Icon>
)

export const SendIcon = () => (
  <Icon>
    <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
  </Icon>
)

export const ChevronDownIcon = () => (
  <Icon>
    <path d="m4 6 4 4 4-4" />
  </Icon>
)

export const CameraIcon = () => (
  <Icon>
    <path d="M2 5.5h2.5l1-2h5l1 2H14v7.5H2Z" />
    <circle cx="8" cy="9" r="2.25" />
  </Icon>
)

export const PinIcon = () => (
  <Icon>
    <path d="M8 14s4.5-4 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 10 8 14 8 14Z" />
    <circle cx="8" cy="6.5" r="1.5" />
  </Icon>
)

export const LocateIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="4.5" />
    <circle cx="8" cy="8" r="1" />
    <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2" />
  </Icon>
)

export const HeartIcon = ({ outlined }: IconProps) => (
  <Icon outlined={outlined}>
    <path d="M8 13.5S2.5 10.3 2.5 6.4A2.9 2.9 0 0 1 8 5a2.9 2.9 0 0 1 5.5 1.4c0 3.9-5.5 7.1-5.5 7.1Z" />
  </Icon>
)

export const FlagIcon = ({ outlined }: IconProps) => (
  <Icon outlined={outlined}>
    <path d="M4 14V2.5h8L10.2 6 12 9.5H4" />
  </Icon>
)

export const AlertIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="6" />
    <path d="M8 5v3.5M8 11v.01" />
  </Icon>
)

export const PersonIcon = () => (
  <Icon>
    <circle cx="8" cy="5" r="2.75" />
    <path d="M2.5 14a5.5 5.5 0 0 1 11 0" />
  </Icon>
)
