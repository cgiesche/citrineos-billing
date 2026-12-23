import { useEffect, useRef, useState } from 'react'

/** How long a User who types has to pause, in milliseconds. */
const pause = 250

/** Follows a value once it has stood still for a moment, so that not every key asks the server. */
export function useDebounced<T>(value: T): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), pause)
    return () => clearTimeout(timer)
  }, [value])
  return settled
}

/**
 * What is typed into a field whose value lives elsewhere, such as in the
 * address: shown at once, and handed on once the User pauses. A value that
 * changes from outside, by "back" or a reset, takes the place of the text.
 */
export function useTyped(value: string, onChange: (next: string) => void) {
  const [text, setText] = useState(value)
  /** What the field has handed on last. */
  const handedOn = useRef(value)
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef(onChange)
  useEffect(() => {
    latest.current = onChange
  })
  useEffect(() => {
    if (value === handedOn.current) return
    handedOn.current = value
    clearTimeout(waiting.current)
    setText(value)
  }, [value])
  useEffect(() => () => clearTimeout(waiting.current), [])
  const type = (typed: string) => {
    setText(typed)
    clearTimeout(waiting.current)
    waiting.current = setTimeout(() => {
      const next = typed.trim()
      if (next === handedOn.current) return
      handedOn.current = next
      latest.current(next)
    }, pause)
  }
  return [text, type] as const
}
