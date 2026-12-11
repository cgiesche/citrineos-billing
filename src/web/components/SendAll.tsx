import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'
import { forgetIssued, useJustIssued } from '@/lib/just-issued'
import { useFailureText } from '@/lib/refusal'

/**
 * "Send all" (spec section 7.3): the documents just issued that are not yet
 * sent, behind a confirmation list with the recipient of each. A document of
 * a Customer without an email address is listed as download-only and
 * skipped. Nothing shows on an instance without SMTP settings, or while
 * nothing was just issued.
 */
export function SendAll() {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const cancellationInvoice = useCancellationInvoiceName()
  const documents = useJustIssued()
  const email = useQuery(api.deliveries.email.queryOptions())
  const enabled = Boolean(email.data) && documents.length > 0
  const list = useQuery(api.deliveries.sendAllList.queryOptions({ documents }, { enabled }))
  const [confirming, setConfirming] = useState(false)
  const sendAll = useMutation(
    api.deliveries.sendAll.mutationOptions({ onSettled: () => setConfirming(false) }),
  )

  if (!enabled) return null
  const covered = list.data ?? []
  const withRecipient = covered.filter((entry) => entry.recipient !== null)
  const typeName = (type: (typeof covered)[number]['type']) =>
    type === 'cancellationInvoice' ? cancellationInvoice : t(`run.kinds.${type}`)
  const count = (outcome: string) =>
    sendAll.data?.filter((result) => result.outcome === outcome).length ?? 0
  const failed = sendAll.data?.filter((result) => result.outcome === 'failed') ?? []

  return (
    <Card title={t('delivery.sendAll.title')} intro={t('delivery.sendAll.intro')}>
      {covered.length > 0 && (
        <ul className="mb-4 divide-y rounded-md border text-sm">
          {covered.map((entry) => (
            <li key={entry.id} className="flex flex-wrap justify-between gap-x-4 px-3 py-2">
              <Link
                to={`/${entry.kind === 'invoice' ? 'documents' : 'charging-receipts'}/${entry.id}`}
                className="font-medium underline"
              >
                {typeName(entry.type)} {entry.number}
              </Link>
              <span className="text-muted-foreground">
                {entry.customerName}: {entry.recipient ?? t('delivery.sendAll.downloadOnly')}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-3">
        {confirming ? (
          <>
            <Notice tone="warning">
              {t('delivery.sendAll.confirm', { count: withRecipient.length })}{' '}
              {withRecipient.map((entry) => `${entry.number} → ${entry.recipient}`).join(', ')}
            </Notice>
            <div className="flex flex-wrap gap-3">
              <Button disabled={sendAll.isPending} onClick={() => sendAll.mutate({ documents })}>
                {sendAll.isPending ? t('delivery.sendAll.sending') : t('delivery.sendAll.now')}
              </Button>
              <Button variant="outline" onClick={() => setConfirming(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={withRecipient.length === 0}
              onClick={() => {
                sendAll.reset()
                setConfirming(true)
              }}
            >
              {t('delivery.sendAll.action')}
            </Button>
            <Button variant="outline" onClick={forgetIssued}>
              {t('delivery.sendAll.forget')}
            </Button>
            {list.data && withRecipient.length === 0 && !sendAll.data && (
              <p className="text-sm text-muted-foreground">{t('delivery.sendAll.nothingToSend')}</p>
            )}
          </div>
        )}
        {sendAll.data && (
          <Notice tone={failed.length > 0 ? 'warning' : 'success'}>
            <p>
              {t('delivery.sendAll.done', {
                accepted: count('accepted'),
                failed: count('failed'),
                skipped: count('skipped'),
              })}
            </p>
            {failed.length > 0 && (
              <ul className="mt-1 list-disc pl-5">
                {failed.map((result) => (
                  <li key={result.id}>
                    {result.number}: {result.serverResponse}
                  </li>
                ))}
              </ul>
            )}
          </Notice>
        )}
        {(sendAll.isError || list.isError) && (
          <Notice tone="error">{failureText(sendAll.error ?? list.error)}</Notice>
        )}
      </div>
    </Card>
  )
}
