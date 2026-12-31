import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getReplyProblem,
  requestPriyaReply,
  type BioReview,
  type ChatMessage,
  type PriyaReply,
  type ReplyProblem,
} from '../api/chat'
import { useCountdown } from './useCountdown'

const createMessage = (
  sender: ChatMessage['sender'],
  text: string,
): ChatMessage => ({ id: crypto.randomUUID(), sender, text })

/** Conversation with Priya, opened by her greeting. Kept in memory only. */
export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isReplying, setIsReplying] = useState(true)
  const [problem, setProblem] = useState<ReplyProblem | null>(null)
  /** What Priya's latest message asks for, until it is answered. */
  const [picker, setPicker] = useState<PriyaReply['picker']>(null)
  const [bio, setBio] = useState<BioReview | null>(null)
  // Set while a reply is awaited. State would be too late to stop a second
  // submission that arrives before the next render.
  const pendingRequest = useRef<AbortController>(null)
  // Shown, but not sent with later messages: one would get those refused too.
  const leftOutIds = useRef(new Set<string>())
  const { secondsLeft, start: startCountdown } = useCountdown()

  const requestReply = useCallback(async (history: ChatMessage[]) => {
    const request = new AbortController()
    pendingRequest.current = request
    setIsReplying(true)
    setProblem(null)
    setPicker(null)
    setBio(null)

    try {
      const sendable = history.filter(({ id }) => !leftOutIds.current.has(id))
      const reply = await requestPriyaReply(sendable, request.signal)
      if (request.signal.aborted) return
      setMessages([...history, createMessage('priya', reply.text)])
      setPicker(reply.picker)
      setBio(reply.bio)
    } catch (error) {
      if (request.signal.aborted) return
      console.error('Could not get a reply from Priya', error)
      const replyProblem = getReplyProblem(error)
      const lastMessage = history.at(-1)
      if (replyProblem.isLeftOut && lastMessage) {
        leftOutIds.current.add(lastMessage.id)
      }
      setProblem(replyProblem)
      startCountdown(replyProblem.retryAfterSeconds)
    }
    pendingRequest.current = null
    setIsReplying(false)
  }, [startCountdown])

  useEffect(() => {
    // Deferred, because in development React mounts twice and every greeting
    // is a paid request.
    const opening = setTimeout(() => void requestReply([]))
    return () => {
      clearTimeout(opening)
      pendingRequest.current?.abort()
    }
  }, [requestReply])

  const isWaiting = secondsLeft > 0

  /** Returns whether the message was accepted. */
  const send = (text: string): boolean => {
    const trimmedText = text.trim()
    if (!trimmedText || isReplying || isWaiting || pendingRequest.current) {
      return false
    }

    const history = [...messages, createMessage('user', trimmedText)]
    setMessages(history)
    void requestReply(history)
    return true
  }

  const retry = () => {
    if (isWaiting || pendingRequest.current) return
    // The user wants this one sent, whatever it was refused for.
    const lastMessage = messages.at(-1)
    if (lastMessage) leftOutIds.current.delete(lastMessage.id)
    void requestReply(messages)
  }

  const closeBio = () => setBio(null)

  return {
    messages,
    isReplying,
    problem,
    /** Until Priya can be asked again. Nothing is sent before. */
    secondsLeft,
    picker,
    bio,
    send,
    retry,
    closeBio,
  }
}
