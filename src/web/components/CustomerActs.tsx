import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Notice } from '@/components/Card'
import { ConfirmDialog, Dialog, DialogText } from '@/components/Dialog'
import type { RowMenuItem } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import type { TransactionCondition } from '../../shared/conditions.ts'

type Removal =
  | { kind: 'delete' }
  | {
      kind: 'archive'
      blockedBy: {
        drafts: {
          kind: 'invoice' | 'chargingReceipt'
          id: string
          period: { from: string; to: string }
        }[]
        transactions: { id: string; startedAt: string; condition: TransactionCondition }[]
      }
    }

type Customer = { id: string; name: string; archivedAt: string | null; removal: Removal }

/** Says that the Customer is an Archived Customer. */
export function ArchivedCustomerNotice({ archivedAt }: { archivedAt: string | null }) {
  const { t } = useTranslation()
  const format = useFormat()
  if (!archivedAt) return null
  return (
    <div className="mb-6">
      <Notice tone="warning">{t('removal.archived', { time: format.time(archivedAt) })}</Notice>
    </div>
  )
}

/**
 * The acts on a Customer as a whole, for the menu of its page: the export of
 * its data, which an Archived Customer has too, and taking it out of use or
 * back. One who never received a document is deleted, one who did is
 * archived. `dialog` has to be rendered.
 */
export function useCustomerActs(customer: Customer): {
  items: RowMenuItem[]
  dialog: React.ReactNode
} {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const close = () => setAsking(false)
  const remove = useMutation(
    api.customers.delete.mutationOptions({ onSuccess: () => navigate('/customers') }),
  )
  const archive = useMutation(api.customers.archive.mutationOptions({ onSuccess: close }))
  const restore = useMutation(api.customers.restore.mutationOptions({ onSuccess: close }))
  const { removal, name } = customer
  const blocked =
    removal.kind === 'archive' &&
    removal.blockedBy.drafts.length + removal.blockedBy.transactions.length > 0
  const offered = customer.archivedAt
    ? {
        act: restore,
        label: t('removal.restore'),
        text: t('removal.restoreConfirm', { name }),
        intro: t('removal.restoreHint'),
      }
    : removal.kind === 'delete'
      ? {
          act: remove,
          label: t('removal.delete'),
          text: t('removal.deleteConfirm', { name }),
          intro: t('removal.deleteIntro'),
          destructive: true,
        }
      : {
          act: archive,
          label: t('removal.archive'),
          text: t('removal.archiveConfirm', { name }),
          intro: t('removal.archiveIntro'),
        }
  return {
    items: [
      {
        label: t('customerDataExport.download'),
        note: t('customerDataExport.note'),
        download: `/files/customers/${customer.id}/customer-data.zip`,
      },
      {
        label: offered.label,
        destructive: offered.destructive,
        onSelect: () => {
          offered.act.reset()
          setAsking(true)
        },
      },
    ],
    dialog: !asking ? null : removal.kind === 'archive' && !customer.archivedAt && blocked ? (
      <Dialog title={offered.label} onClose={close}>
        <div className="space-y-4">
          <Notice tone="warning">
            <p>{t('removal.blocked')}</p>
            <Blockers {...removal.blockedBy} />
          </Notice>
          <Button type="button" variant="outline" onClick={close}>
            {t('common.close')}
          </Button>
        </div>
      </Dialog>
    ) : (
      <ConfirmDialog
        title={offered.label}
        submitLabel={offered.label}
        destructive={offered.destructive}
        pending={offered.act.isPending}
        error={offered.act.error}
        onClose={close}
        onConfirm={() => offered.act.mutate({ id: customer.id })}
      >
        <DialogText>{offered.text}</DialogText>
        <DialogText>{offered.intro}</DialogText>
      </ConfirmDialog>
    ),
  }
}

/** What keeps a Customer from being archived, each with a link to where it is billed or dismissed. */
function Blockers({ drafts, transactions }: Extract<Removal, { kind: 'archive' }>['blockedBy']) {
  const { t } = useTranslation()
  const format = useFormat()
  return (
    <ul className="mt-1 max-h-80 list-disc overflow-y-auto pl-5">
      {drafts.map((draft) => (
        <li key={draft.id}>
          <Link
            className="underline"
            to={
              draft.kind === 'invoice'
                ? `/invoicing-run/${draft.id}`
                : `/invoicing-run/charging-receipts/${draft.id}`
            }
          >
            {t(`removal.drafts.${draft.kind}`, {
              period: `${format.day(draft.period.from)} – ${format.day(draft.period.to)}`,
            })}
          </Link>
        </li>
      ))}
      {transactions.map((transaction) => (
        <li key={transaction.id}>
          <Link className="underline" to={`/transactions?condition=${transaction.condition}`}>
            {t('removal.transaction', {
              time: format.time(transaction.startedAt),
              condition: t(`transactions.conditions.${transaction.condition}`),
            })}
          </Link>
        </li>
      ))}
    </ul>
  )
}
