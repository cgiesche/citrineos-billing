import { Pencil } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useBlocker } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { ConfirmDialog, DialogText } from '@/components/Dialog'
import { Button } from '@/components/ui/button'
import { useFailureText } from '@/lib/refusal'

/** Starts the edit of the block in whose head it stands. */
export function EditButton(props: { ref?: React.Ref<HTMLButtonElement>; onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <Button variant="outline" size="sm" {...props}>
      <Pencil /> {t('common.edit')}
    </Button>
  )
}

/**
 * A block that shows its data until the User starts to edit; then it turns
 * into its form as a whole (spec section 14.4).
 */
export function EditableCard({
  title,
  intro,
  editing,
  onEditing,
  form,
  children,
}: {
  title: string
  intro?: string
  /** Held by the page, which opens no other edit meanwhile. */
  editing: boolean
  onEditing: (editing: boolean) => void
  /** The form, an `EditForm`; `close` goes back to the data. */
  form: (close: () => void) => React.ReactNode
  /** The data as values. */
  children: React.ReactNode
}) {
  const edit = useRef<HTMLButtonElement>(null)
  const edited = useRef(false)
  useEffect(() => {
    // The form took the focus with it.
    if (!editing && edited.current) edit.current?.focus()
    edited.current = editing
  }, [editing])
  return (
    <Card
      title={title}
      intro={intro}
      action={!editing && <EditButton ref={edit} onClick={() => onEditing(true)} />}
    >
      {editing ? form(() => onEditing(false)) : children}
    </Card>
  )
}

/**
 * A long form in the page: its fields as children, then what went wrong, then
 * the one button that saves and Cancel. Leaving the page asks first once
 * something is changed.
 */
export function EditForm({
  submitLabel,
  changed,
  pending,
  error,
  onCancel,
  onSubmit,
  children,
}: {
  /** Names what is saved. */
  submitLabel: string
  changed: boolean
  pending: boolean
  error: unknown
  onCancel: () => void
  onSubmit: () => void
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => ref.current?.querySelector<HTMLElement>('input, textarea, select')?.focus(), [])
  return (
    <>
      <form
        ref={ref}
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
        <div className="flex flex-wrap gap-2 border-t pt-4 sm:col-span-2">
          <Button type="submit" disabled={pending}>
            {submitLabel}
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
      <LeaveGuard changed={changed} saving={pending} />
    </>
  )
}

/** Asks before a changed form is left, by a link, the history or the browser itself. */
function LeaveGuard({ changed, saving }: { changed: boolean; saving: boolean }) {
  const { t } = useTranslation()
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      changed && currentLocation.pathname !== nextLocation.pathname,
  )
  useEffect(() => {
    if (!changed) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [changed])
  // While it is being saved nobody knows yet whether anything would be lost.
  if (blocker.state !== 'blocked' || saving) return null
  return (
    <ConfirmDialog
      title={t('common.leave.title')}
      submitLabel={t('common.leave.discard')}
      closeLabel={t('common.leave.stay')}
      destructive
      pending={false}
      onClose={() => blocker.reset()}
      onConfirm={() => blocker.proceed()}
    >
      <DialogText>{t('common.leave.text')}</DialogText>
    </ConfirmDialog>
  )
}
