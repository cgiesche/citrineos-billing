import { useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/Card'
import { Button } from '@/components/ui/button'
import { useFailureText } from '@/lib/refusal'

/**
 * A modal dialog over the page, shown for as long as it is rendered. Escape
 * closes it like its own buttons do: through `onClose`. While it is `busy` it
 * stays open, so that what becomes of the act is seen.
 */
export function Dialog({
  title,
  busy = false,
  onClose,
  children,
}: {
  title: string
  busy?: boolean
  onClose: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const openedFrom = useRef<Element | null>(null)
  useEffect(() => {
    // Leaving the page takes it out of the top layer; closing it here would call `onClose`.
    if (ref.current && !ref.current.open) {
      openedFrom.current = document.activeElement
      ref.current.showModal()
    }
    return () => {
      // The browser gives the focus back only when the dialog closes, not when it is taken away.
      if (openedFrom.current instanceof HTMLElement) openedFrom.current.focus()
    }
  }, [])
  useEffect(() => {
    if (!busy) return
    // The focus is on nothing once the buttons are disabled, so the key is caught anywhere.
    const keepOpen = (event: KeyboardEvent) => event.key === 'Escape' && event.preventDefault()
    window.addEventListener('keydown', keepOpen)
    return () => window.removeEventListener('keydown', keepOpen)
  }, [busy])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => busy && event.preventDefault()}
      // React also reports the closing of a dialog within this one.
      onClose={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-lg border border-input bg-background text-foreground shadow-2xl backdrop:bg-black/50"
    >
      <h2 id={titleId} className="border-b px-5 py-3 text-base font-semibold tracking-tight">
        {title}
      </h2>
      <div className="p-5">{children}</div>
    </dialog>
  )
}

type ActProps = {
  title: string
  /** Names the act, on the button that does it. */
  submitLabel: string
  destructive?: boolean
  pending: boolean
  /** There is nothing to submit yet. */
  disabled?: boolean
  error?: unknown
  /** For a dialog that stays open after the act; without it the button says Cancel. */
  closeLabel?: string
  onClose: () => void
  children: React.ReactNode
}

/**
 * A dialog that holds one form: its fields as children, then what went wrong,
 * then Cancel and the one button that submits.
 */
export function FormDialog({
  title,
  submitLabel,
  destructive,
  pending,
  disabled,
  error,
  closeLabel,
  onClose,
  onSubmit,
  children,
}: ActProps & { onSubmit: () => void }) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  return (
    <Dialog title={title} busy={pending && !closeLabel} onClose={onClose}>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        {children}
        {error ? (
          <div className="sm:col-span-2">
            <Notice tone="error">{failureText(error)}</Notice>
          </div>
        ) : null}
        <div className="-mx-5 -mb-5 mt-1 flex flex-wrap justify-end gap-2 border-t bg-muted px-5 py-3 sm:col-span-2">
          <Button
            type="button"
            variant="outline"
            disabled={pending && !closeLabel}
            onClick={onClose}
          >
            {closeLabel ?? t('common.cancel')}
          </Button>
          <Button
            type="submit"
            variant={destructive ? 'destructive' : 'default'}
            disabled={pending || disabled}
          >
            {submitLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/** The text above the fields of a `FormDialog`, or all a `ConfirmDialog` says. */
export function DialogText({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground sm:col-span-2">{children}</p>
}

/** Asks once more before an act. The focus starts on Cancel, or on a field it holds. */
export function ConfirmDialog({
  onConfirm,
  children,
  ...act
}: ActProps & { onConfirm: () => void }) {
  return (
    <FormDialog {...act} onSubmit={onConfirm}>
      {children}
    </FormDialog>
  )
}
