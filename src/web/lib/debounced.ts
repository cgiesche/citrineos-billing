import { useEffect, useRef, useState } from 'react'

/** Follows a value once it has stood still for a moment, so that not every key asks the server. */
export function useDebounced<T>(value: T): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 250)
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
  const settled = useDebounced(text)
  /** What the field has handed on last. */
  const handedOn = useRef(value)
  useEffect(() => {
    if (value === handedOn.current) return
    handedOn.current = value
    setText(value)
  }, [value])
  // biome-ignore lint/correctness/useExhaustiveDependencies: only what was typed is handed on
  useEffect(() => {
    const next = settled.trim()
    if (settled !== text || next === handedOn.current) return
    handedOn.current = next
    onChange(next)
  }, [settled])
  return [text, setText] as const
}
