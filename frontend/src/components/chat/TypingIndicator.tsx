/** Place inside a MessageBubble while a reply is on its way. */
export function TypingIndicator() {
  return (
    <span className="flex h-6 items-center gap-1.5">
      <span className="sr-only">typing</span>
      {[0, 200, 400].map((delay) => (
        <span
          key={delay}
          aria-hidden="true"
          className="size-1.5 animate-typing rounded-full bg-accent"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  )
}
