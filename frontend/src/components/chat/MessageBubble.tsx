import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { Avatar } from '../ui'

interface MessageBubbleProps {
  sender: 'priya' | 'user'
  /** First of consecutive messages by one sender: adds space and the avatar. */
  startsGroup?: boolean
  children: ReactNode
}

/** One chat message. Render inside a list. */
export function MessageBubble({
  sender,
  startsGroup = true,
  children,
}: MessageBubbleProps) {
  const isUser = sender === 'user'

  return (
    <li
      className={cn(
        'relative flex gap-3 transition duration-300 starting:translate-y-2 starting:opacity-0',
        startsGroup ? 'mt-6 first:mt-0' : 'mt-1.5',
        isUser && 'justify-end',
      )}
    >
      {!isUser && (
        <span aria-hidden="true" className="w-8 shrink-0">
          {startsGroup && <Avatar name="Priya" size="sm" />}
        </span>
      )}
      <div
        className={cn(
          'max-w-[85%] min-w-0 rounded-lg px-4 py-2.5 wrap-anywhere whitespace-pre-wrap sm:max-w-[75%]',
          isUser
            ? 'bg-accent-strong text-surface'
            : 'border border-line bg-surface shadow-sm',
        )}
      >
        <span className="sr-only">{isUser ? 'You: ' : 'Priya: '}</span>
        {children}
      </div>
    </li>
  )
}
