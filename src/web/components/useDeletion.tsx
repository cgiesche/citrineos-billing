import { useState } from 'react'
import { Notice } from '@/components/Card'
import { ConfirmDialog, DialogText } from '@/components/Dialog'

type Deletion = {
  /** Names the act: the title of the dialog and its button. */
  label: string
  /** What goes, and what that means. */
  text: string
  warning?: React.ReactNode
  act: () => Promise<unknown>
}

/**
 * Asks before every deletion (spec section 14.4): `ask` opens the dialog, and
 * only its button deletes. It stays open with the reason when the deletion
 * is refused. `dialog` has to be rendered.
 */
export function useDeletion(): { ask: (deletion: Deletion) => void; dialog: React.ReactNode } {
  const [asked, setAsked] = useState<Deletion>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>()
  const ask = (deletion: Deletion) => {
    setError(undefined)
    setAsked(deletion)
  }
  const confirm = async ({ act }: Deletion) => {
    setPending(true)
    setError(undefined)
    try {
      await act()
      setAsked(undefined)
    } catch (failure) {
      setError(failure)
    } finally {
      setPending(false)
    }
  }
  return {
    ask,
    dialog: asked && (
      <ConfirmDialog
        title={asked.label}
        submitLabel={asked.label}
        destructive
        pending={pending}
        error={error}
        onClose={() => setAsked(undefined)}
        onConfirm={() => confirm(asked)}
      >
        <DialogText>{asked.text}</DialogText>
        {asked.warning && (
          <div className="sm:col-span-2">
            <Notice tone="warning">{asked.warning}</Notice>
          </div>
        )}
      </ConfirmDialog>
    ),
  }
}
