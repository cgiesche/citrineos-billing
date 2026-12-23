import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/Card'
import { ConfirmDialog } from '@/components/Dialog'
import { RowMenu } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { useDeletion } from '@/components/useDeletion'

/** A Draft in the pane beside the list of Drafts, and where the pane leads to. */
export type Pane = {
  id: string
  /** The list alone, once the Draft is gone. */
  list: string
  /** Once it is issued: on to the next Draft, or to the list after the last one. */
  onIssued: (number: string) => void
}

/** The acts of a Draft in the head of its page or pane: Issue, asked once more, and delete. */
export function DraftActs({
  title,
  customerName,
  blocked,
  issueTitle,
  issueWarning,
  issue,
  onIssue,
  onDelete,
}: {
  /** Names the Draft, for its menu. */
  title: string
  customerName: string
  /** Data is missing: it cannot be issued yet. */
  blocked: boolean
  issueTitle: string
  issueWarning: string
  issue: { isPending: boolean; error: unknown; reset: () => void }
  onIssue: () => void
  onDelete: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  const [confirming, setConfirming] = useState(false)
  const deletion = useDeletion()
  return (
    <>
      <Button
        disabled={blocked}
        onClick={() => {
          issue.reset()
          setConfirming(true)
        }}
      >
        {t('invoices.issue')}
      </Button>
      <RowMenu
        inHeader
        of={title}
        items={[
          {
            label: t('invoices.deleteDraft'),
            destructive: true,
            onSelect: () =>
              deletion.ask({
                label: t('invoices.deleteDraft'),
                text: t('invoices.deleteDraftConfirm', { name: customerName }),
                act: onDelete,
              }),
          },
        ]}
      />
      {confirming && (
        <ConfirmDialog
          title={issueTitle}
          submitLabel={t('invoices.issueNow')}
          pending={issue.isPending}
          error={issue.error}
          onClose={() => setConfirming(false)}
          onConfirm={onIssue}
        >
          <div className="sm:col-span-2">
            <Notice tone="warning">{issueWarning}</Notice>
          </div>
        </ConfirmDialog>
      )}
      {deletion.dialog}
    </>
  )
}
