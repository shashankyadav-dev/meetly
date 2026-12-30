import { useRef, useState, type PointerEvent } from 'react'

export type SwipeDirection = 'left' | 'right'

const DRAG_START_PX = 10
const SWIPE_DISTANCE_PX = 100

/**
 * Horizontal drag gesture for touch and mouse. The element needs
 * `touch-pan-y`, which leaves vertical scrolling to the browser.
 */
export function useSwipe(onSwipe: (direction: SwipeDirection) => void) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const [offset, setOffset] = useState(0)
  const [isDragging, setIsDragging] = useState(false)

  const reset = () => {
    start.current = null
    setIsDragging(false)
    setOffset(0)
  }

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (!event.isPrimary || event.button !== 0) return
      start.current = { x: event.clientX, y: event.clientY }
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!start.current || !event.isPrimary) return
      const x = event.clientX - start.current.x
      const y = event.clientY - start.current.y

      if (!isDragging) {
        if (Math.abs(x) < DRAG_START_PX || Math.abs(x) < Math.abs(y)) return
        // Captured only now, so ordinary clicks still reach the buttons.
        event.currentTarget.setPointerCapture(event.pointerId)
        setIsDragging(true)
      }
      setOffset(x)
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (!event.isPrimary) return
      const distance =
        isDragging && start.current ? event.clientX - start.current.x : 0
      reset()
      if (Math.abs(distance) >= SWIPE_DISTANCE_PX) {
        onSwipe(distance > 0 ? 'right' : 'left')
      }
    },
    onPointerCancel: reset,
    // Without capture, a release outside the element would go unnoticed.
    onPointerLeave: () => {
      if (!isDragging) start.current = null
    },
  }

  return { offset, isDragging, handlers }
}
