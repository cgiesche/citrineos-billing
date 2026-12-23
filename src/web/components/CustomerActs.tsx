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

type Offered = 'delete' | 'archive' | 'restore'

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
  const [asking, setAsking] = useState<Offered>()
  const close = () => setAsking(undefined)
  const remove = useMutation(
    api.customers.delete.mutationOptions({ onSuccess: () => navigate('/customers') }),
  )
  const archive = useMutation(api.customers.archive.mutationOptions({ onSuccess: close }))
  const restore = useMutation(api.customers.restore.mutationOptions({ onSuccess: close }))
  const { removal, name } = customer
  /** What it is now; the dialog keeps to what it was opened for while the act changes this. */
  const offered: Offered = customer.archivedAt
    ? 'restore'
    : removal.kind === 'delete'
      ? 'delete'
      : 'archive'
  const acts = {
    restore: {
      act: restore,
      label: t('removal.restore'),
      text: t('removal.restoreConfirm', { name }),
      intro: t('removal.restoreHint'),
    },
    delete: {
      act: remove,
      label: t('removal.delete'),
      text: t('removal.deleteConfirm', { name }),
      intro: t('removal.deleteIntro'),
    },
    archive: {
      act: archive,
      label: t('removal.archive'),
      text: t('removal.archiveConfirm', { name }),
      intro: t('removal.archiveIntro'),
    },
  }
  const asked = asking && acts[asking]
  const blockedBy =
    asking === 'archive' &&
    removal.kind === 'archive' &&
    removal.blockedBy.drafts.length + removal.blockedBy.transactions.length > 0 &&
    removal.blockedBy
  return {
    items: [
      {
        label: t('customerDataExport.download'),
        note: t('customerDataExport.note'),
        download: `/files/customers/${customer.id}/customer-data.zip`,
      },
      {
        label: acts[offered].label,
        destructive: offered === 'delete',
        onSelect: () => {
          acts[offered].act.reset()
          setAsking(offered)
        },
      },
    ],
    dialog: !asked ? null : blockedBy ? (
      <Dialog title={asked.label} onClose={close}>
        <div className="space-y-4">
          <Notice tone="warning">
            <p>{t('removal.blocked')}</p>
            <Blockers customerId={customer.id} {...blockedBy} />
          </Notice>
          <Button type="button" variant="outline" onClick={close}>
            {t('common.close')}
          </Button>
        </div>
      </Dialog>
    ) : (
      <ConfirmDialog
        title={asked.label}
        submitLabel={asked.label}
        destructive={asking === 'delete'}
        pending={asked.act.isPending}
        error={asked.act.error}
        onClose={close}
        onConfirm={() => asked.act.mutate({ id: customer.id })}
      >
        <DialogText>{asked.text}</DialogText>
        <DialogText>{asked.intro}</DialogText>
      </ConfirmDialog>
    ),
  }
}

/** What keeps a Customer from being archived, each with a link to where it is billed or dismissed. */
function Blockers({
  customerId,
  drafts,
  transactions,
}: { customerId: string } & Extract<Removal, { kind: 'archive' }>['blockedBy']) {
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
          <Link
            className="underline"
            to={`/customers/${customerId}/transactions?period=all&condition=${transaction.condition}`}
          >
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
