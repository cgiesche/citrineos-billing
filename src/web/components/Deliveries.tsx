import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/Badge'
import { Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, queryClient } from '@/lib/api'
import { useFormat } from '@/lib/format'
import type { IssuedDocument } from '@/lib/just-issued'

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
  const settings = useQuery(api.deliveries.settings.queryOptions())
  const [recipients, setRecipients] = useState(customerEmail ?? '')
  const send = useMutation(api.deliveries.send.mutationOptions())
  const addresses = addressesIn(recipients)

  return (
    <FormDialog
      title={t('delivery.dialog.title', { number })}
      submitLabel={t('delivery.dialog.sendNow')}
      closeLabel={t('delivery.dialog.close')}
      pending={send.isPending}
      disabled={addresses.length === 0}
      error={send.error}
      onClose={onClose}
      onSubmit={() => send.mutate({ ...document, recipients: addresses })}
    >
      {customerEmail === null && (
        <div className="sm:col-span-2">
          <Notice tone="warning">{t('delivery.dialog.noCustomerEmail')}</Notice>
        </div>
      )}
      <Field
        className="sm:col-span-2"
        label={t('delivery.dialog.recipients')}
        hint={t('delivery.dialog.recipientsHint')}
      >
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
      <DialogText>
        {t('delivery.dialog.attachment')}
        {settings.data?.bcc && ` ${t('delivery.dialog.bccNote', { address: settings.data.bcc })}`}
      </DialogText>
      {send.data && (
        <div className="sm:col-span-2">
          {send.data.outcome === 'accepted' ? (
            <Notice tone="success">{t('delivery.result.accepted')}</Notice>
          ) : (
            <Notice tone="error">
              {t('delivery.result.failed', { response: send.data.serverResponse ?? '' })}
            </Notice>
          )}
        </div>
      )}
    </FormDialog>
  )
}

/**
 * Sends an issued document by email, from the head of its page. It is the act
 * that stands out while the document is not yet sent. There is none on an
 * instance without SMTP settings, nor for a document that is not emailed.
 */
export function SendAct({ document, number }: { document: IssuedDocument; number: string }) {
  const { t } = useTranslation()
  const email = useQuery(api.deliveries.email.queryOptions())
  const { data } = useQuery(api.deliveries.of.queryOptions(document))
  const [sending, setSending] = useState(false)
  if (!email.data || !data || data.emailBlockedBy !== null) return null
  return (
    <>
      <Button variant={data.notYetSent ? 'default' : 'outline'} onClick={() => setSending(true)}>
        {t('delivery.send')}
      </Button>
      {sending && (
        <SendDialog
          document={document}
          number={number}
          customerEmail={data.customerEmail}
          onClose={() => setSending(false)}
        />
      )}
    </>
  )
}

/**
 * The Deliveries of an issued document (spec section 8): the explicit
 * "Download" and every attempt with what the mail server said. An emailed document is
 * "handed to the mail server", never "delivered".
 */
export function Deliveries({
  document,
  pdfPath,
}: {
  document: IssuedDocument
  /** Where the stored PDF is served. */
  pdfPath: string
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const email = useQuery(api.deliveries.email.queryOptions())
  const deliveries = useQuery(api.deliveries.of.queryOptions(document))
  const data = deliveries.data

  return (
    <DataTable
      title={t('delivery.title')}
      intro={t('delivery.intro')}
      query={deliveries}
      action={
        <>
          {data?.notYetSent && <Badge tone="warning">{t('delivery.notYetSent')}</Badge>}
          <Button asChild variant="outline">
            <a
              href={`${pdfPath}?download`}
              // The download is recorded by the time the browser has the file.
              onClick={() => setTimeout(() => queryClient.invalidateQueries(), 1500)}
            >
              {t('delivery.download')}
            </a>
          </Button>
        </>
      }
      empty={t('delivery.none')}
      columns={[
        { label: t('delivery.columns.time') },
        { label: t('delivery.columns.user') },
        { label: t('delivery.columns.channel') },
        { label: t('delivery.columns.recipients') },
        { label: t('delivery.columns.outcome') },
      ]}
      rows={(data?.deliveries ?? []).map((delivery) => ({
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
              <span className={delivery.outcome === 'failed' ? 'font-medium text-destructive' : ''}>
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
    >
      {email.data && data?.emailBlockedBy && (
        <p className="text-sm text-muted-foreground">
          {t(`delivery.blocked.${data.emailBlockedBy}`)}
        </p>
      )}
    </DataTable>
  )
}
