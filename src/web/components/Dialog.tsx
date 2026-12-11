import { useEffect, useId, useRef } from 'react'

/**
 * A modal dialog over the page, shown for as long as it is rendered. Escape
 * closes it like its own buttons do: through `onClose`.
 */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    // Leaving the page takes it out of the top layer; closing it here would call `onClose`.
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-lg border bg-background p-5 text-foreground backdrop:bg-black/40"
    >
      <h2 id={titleId} className="mb-4 text-base font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </dialog>
  )
}
