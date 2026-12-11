import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { Dialog } from '@/components/Dialog'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'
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

/** Says that the Customer is an Archived Customer, and restores it. */
export function ArchivedCustomerNotice({ customer }: { customer: Customer }) {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const restore = useMutation(api.customers.restore.mutationOptions())
  if (!customer.archivedAt) return null
  return (
    <div className="mb-6 space-y-2">
      <Notice tone="warning">
        <p>{t('removal.archived', { time: format.time(customer.archivedAt) })}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={restore.isPending}
            onClick={() => restore.mutate({ id: customer.id })}
          >
            {t('removal.restore')}
          </Button>
          <span className="text-xs">{t('removal.restoreHint')}</span>
        </div>
      </Notice>
      {restore.isError && <Notice tone="error">{failureText(restore.error)}</Notice>}
    </div>
  )
}

/**
 * Takes a Customer out of use: deletes one who never received a document,
 * archives one who did. What keeps it from being archived is listed, each
 * with a link to where it is billed or dismissed.
 */
export function CustomerRemoval({ customer }: { customer: Customer }) {
  const { t } = useTranslation()
  const format = useFormat()
  const navigate = useNavigate()
  const failureText = useFailureText()
  const [confirming, setConfirming] = useState(false)
  const remove = useMutation(
    api.customers.delete.mutationOptions({ onSuccess: () => navigate('/customers') }),
  )
  const archive = useMutation(
    api.customers.archive.mutationOptions({ onSuccess: () => setConfirming(false) }),
  )
  if (customer.archivedAt) return null
  const { removal } = customer
  const deleting = removal.kind === 'delete'
  const act = deleting ? remove : archive
  const blockedBy =
    removal.kind === 'archive' ? removal.blockedBy : { drafts: [], transactions: [] }
  const blocked = blockedBy.drafts.length > 0 || blockedBy.transactions.length > 0

  return (
    <Card
      title={deleting ? t('removal.deleteTitle') : t('removal.archiveTitle')}
      intro={deleting ? t('removal.deleteIntro') : t('removal.archiveIntro')}
    >
      {blocked && (
        <div className="mb-4">
          <Notice tone="warning">
            <p>{t('removal.blocked')}</p>
            <ul className="mt-1 list-disc pl-5">
              {blockedBy.drafts.map((draft) => (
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
              {blockedBy.transactions.map((transaction) => (
                <li key={transaction.id}>
                  <Link
                    className="underline"
                    to={`/transactions?condition=${transaction.condition}`}
                  >
                    {t('removal.transaction', {
                      time: format.time(transaction.startedAt),
                      condition: t(`transactions.conditions.${transaction.condition}`),
                    })}
                  </Link>
                </li>
              ))}
            </ul>
          </Notice>
        </div>
      )}
      <Button variant="outline" disabled={blocked} onClick={() => setConfirming(true)}>
        {deleting ? t('removal.delete') : t('removal.archive')}
      </Button>
      {confirming && (
        <Dialog
          title={deleting ? t('removal.deleteTitle') : t('removal.archiveTitle')}
          onClose={() => setConfirming(false)}
        >
          <p className="mb-4 text-sm text-muted-foreground">
            {deleting
              ? t('removal.deleteConfirm', { name: customer.name })
              : t('removal.archiveConfirm', { name: customer.name })}
          </p>
          <div className="flex gap-2">
            <Button disabled={act.isPending} onClick={() => act.mutate({ id: customer.id })}>
              {deleting ? t('removal.delete') : t('removal.archive')}
            </Button>
            <Button variant="outline" disabled={act.isPending} onClick={() => setConfirming(false)}>
              {t('common.cancel')}
            </Button>
          </div>
          {act.isError && (
            <div className="mt-4">
              <Notice tone="error">{failureText(act.error)}</Notice>
            </div>
          )}
        </Dialog>
      )}
    </Card>
  )
}
