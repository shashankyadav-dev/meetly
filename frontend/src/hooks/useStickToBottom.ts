import { useCallback, useEffect, useRef } from 'react'

const BOTTOM_TOLERANCE_PX = 32

/**
 * Keeps a scroll container at its end when the content grows or the container
 * shrinks (such as when the on-screen keyboard opens), unless the user has
 * scrolled up to read. Attach both refs and onScroll.
 */
export function useStickToBottom() {
  const containerRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const isStuck = useRef(true)
  const lastScrollTop = useRef(0)

  const scrollToBottom = useCallback(() => {
    const container = containerRef.current
    if (!container) return
    container.scrollTop = container.scrollHeight
    // Recorded here because the scroll event arrives later, and must not be
    // mistaken for the user moving.
    lastScrollTop.current = container.scrollTop
    isStuck.current = true
  }, [])

  useEffect(() => {
    const container = containerRef.current
    const content = contentRef.current
    if (!container || !content) return

    const observer = new ResizeObserver(() => {
      if (isStuck.current) scrollToBottom()
    })
    observer.observe(container)
    observer.observe(content)
    return () => observer.disconnect()
  }, [scrollToBottom])

  const onScroll = () => {
    const container = containerRef.current
    if (!container) return
    const { scrollTop, scrollHeight, clientHeight } = container
    // Distance alone cannot mean "scrolled up", because content may have grown
    // since the last scroll. Only upward movement counts.
    if (scrollHeight - scrollTop - clientHeight <= BOTTOM_TOLERANCE_PX) {
      isStuck.current = true
    } else if (scrollTop < lastScrollTop.current) {
      isStuck.current = false
    }
    lastScrollTop.current = scrollTop
  }

  return { containerRef, contentRef, onScroll, scrollToBottom }
}
