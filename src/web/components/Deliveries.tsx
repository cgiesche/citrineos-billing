import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Dialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, queryClient } from '@/lib/api'
import { useFormat } from '@/lib/format'
import type { IssuedDocument } from '@/lib/just-issued'
import { useFailureText } from '@/lib/refusal'

/** The addresses a User typed into one field, separated by commas, semicolons or white space. */
const addressesIn = (text: string) =>
  text
    .split(/[,;\s]+/)
    .map((address) => address.trim())
    .filter((address) => address !== '')

/**
 * The send dialog: it starts with the Customer's address, which the User may
 * change or add to for this one send. What became of the attempt is shown in
 * the dialog, since a failure is a Delivery too and the User may send again.
 */
function SendDialog({
  document,
  number,
  customerEmail,
  onClose,
}: {
  document: IssuedDocument
  number: string
  customerEmail: string | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const settings = useQuery(api.deliveries.settings.queryOptions())
  const [recipients, setRecipients] = useState(customerEmail ?? '')
  const send = useMutation(api.deliveries.send.mutationOptions())
  const addresses = addressesIn(recipients)

  return (
    <Dialog title={t('delivery.dialog.title', { number })} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          send.mutate({ ...document, recipients: addresses })
        }}
      >
        {customerEmail === null && (
          <Notice tone="warning">{t('delivery.dialog.noCustomerEmail')}</Notice>
        )}
        <Field label={t('delivery.dialog.recipients')} hint={t('delivery.dialog.recipientsHint')}>
          {(id) => (
            <Input
              id={id}
              required
              autoComplete="off"
              value={recipients}
              onChange={(event) => setRecipients(event.target.value)}
            />
          )}
        </Field>
        <p className="text-sm text-muted-foreground">
          {t('delivery.dialog.attachment')}
          {settings.data?.bcc && ` ${t('delivery.dialog.bccNote', { address: settings.data.bcc })}`}
        </p>
        {send.data &&
          (send.data.outcome === 'accepted' ? (
            <Notice tone="success">{t('delivery.result.accepted')}</Notice>
          ) : (
            <Notice tone="error">
              {t('delivery.result.failed', { response: send.data.serverResponse ?? '' })}
            </Notice>
          ))}
        {send.isError && <Notice tone="error">{failureText(send.error)}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={send.isPending || addresses.length === 0}>
            {t('delivery.dialog.sendNow')}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('delivery.dialog.close')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

/**
 * The Deliveries of an issued document (spec section 8): the explicit
 * "Download", sending by email where the instance has SMTP settings, and
 * every attempt with what the mail server said. An emailed document is
 * "handed to the mail server", never "delivered".
 */
export function Deliveries({
  document,
  number,
  pdfPath,
}: {
  document: IssuedDocument
  number: string
  /** Where the stored PDF is served. */
  pdfPath: string
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const email = useQuery(api.deliveries.email.queryOptions())
  const deliveries = useQuery(api.deliveries.of.queryOptions(document))
  const [sending, setSending] = useState(false)
  const data = deliveries.data

  return (
    <Card title={t('delivery.title')} intro={t('delivery.intro')}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button asChild variant="outline">
          <a
            href={`${pdfPath}?download`}
            // The download is recorded by the time the browser has the file.
            onClick={() => setTimeout(() => queryClient.invalidateQueries(), 1500)}
          >
            {t('delivery.download')}
          </a>
        </Button>
        {email.data && data && data.emailBlockedBy === null && (
          <Button onClick={() => setSending(true)}>{t('delivery.send')}</Button>
        )}
        {data?.notYetSent && (
          <span className="rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900">
            {t('delivery.notYetSent')}
          </span>
        )}
      </div>
      {email.data && data?.emailBlockedBy && (
        <p className="mb-4 text-sm text-muted-foreground">
          {t(`delivery.blocked.${data.emailBlockedBy}`)}
        </p>
      )}
      {data && (
        <DataTable
          empty={t('delivery.none')}
          columns={[
            { label: t('delivery.columns.time') },
            { label: t('delivery.columns.user') },
            { label: t('delivery.columns.channel') },
            { label: t('delivery.columns.recipients') },
            { label: t('delivery.columns.outcome') },
          ]}
          rows={data.deliveries.map((delivery) => ({
            key: delivery.id,
            cells: [
              format.time(delivery.at),
              delivery.by,
              t(`delivery.channels.${delivery.channel}`),
              delivery.recipients ? (
                <>
                  {delivery.recipients.join(', ')}
                  {delivery.bcc && (
                    <span className="block text-xs text-muted-foreground">
                      {t('delivery.bcc', { address: delivery.bcc })}
                    </span>
                  )}
                </>
              ) : (
                '–'
              ),
              delivery.outcome ? (
                <>
                  <span
                    className={delivery.outcome === 'failed' ? 'font-medium text-destructive' : ''}
                  >
                    {t(`delivery.outcomes.${delivery.outcome}`)}
                  </span>
                  <span className="block break-all text-xs text-muted-foreground">
                    {delivery.serverResponse}
                  </span>
                  <span className="block break-all text-xs text-muted-foreground">
                    {delivery.messageId}
                  </span>
                </>
              ) : (
                '–'
              ),
            ],
          }))}
        />
      )}
      {sending && data && (
        <SendDialog
          document={document}
          number={number}
          customerEmail={data.customerEmail}
          onClose={() => setSending(false)}
        />
      )}
    </Card>
  )
}
