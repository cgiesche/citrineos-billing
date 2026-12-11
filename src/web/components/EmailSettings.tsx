import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useLanguage } from '@/lib/jurisdiction'
import { useFailureText } from '@/lib/refusal'

type Settings = { replyTo: string; bcc: string; signatures: { de: string; en: string } }

const textArea =
  'min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'

/**
 * The email settings of the Operator (spec sections 6 and 8): Reply-To, BCC
 * and one signature per language. With SMTP settings the card also offers
 * "Send test email" to the logged-in User; without them it says that the
 * instance is download-only.
 */
export function EmailSettings() {
  const { t } = useTranslation()
  const email = useQuery(api.deliveries.email.queryOptions())
  const operator = useQuery(api.operator.get.queryOptions())
  const settings = useQuery(api.deliveries.settings.queryOptions())
  const from = email.data
    ? `${operator.data?.companyName ?? ''} <${email.data.from}>`.trim()
    : undefined

  return (
    <Card
      title={t('delivery.settings.title')}
      intro={from ? t('delivery.settings.intro', { from }) : undefined}
    >
      {email.data === null && (
        <div className="mb-4">
          <Notice tone="warning">{t('delivery.settings.downloadOnly')}</Notice>
        </div>
      )}
      {settings.data ? (
        <SettingsForm initial={settings.data} generated={settings.data.generatedSignatures} />
      ) : (
        <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
      )}
      {email.data && <TestEmail />}
    </Card>
  )
}

function SettingsForm({
  initial,
  generated,
}: {
  initial: Settings
  generated: Settings['signatures'] | null
}) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const [data, setData] = useState<Settings>({
    replyTo: initial.replyTo,
    bcc: initial.bcc,
    signatures: initial.signatures,
  })
  const save = useMutation(api.deliveries.saveSettings.mutationOptions())

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(data)
      }}
    >
      <Field label={t('delivery.settings.replyTo')} hint={t('delivery.settings.replyToHint')}>
        {(id) => (
          <Input
            id={id}
            type="email"
            maxLength={200}
            value={data.replyTo}
            onChange={(event) => setData({ ...data, replyTo: event.target.value })}
          />
        )}
      </Field>
      <Field label={t('delivery.settings.bcc')} hint={t('delivery.settings.bccHint')}>
        {(id) => (
          <Input
            id={id}
            type="email"
            maxLength={200}
            value={data.bcc}
            onChange={(event) => setData({ ...data, bcc: event.target.value })}
          />
        )}
      </Field>
      {(['de', 'en'] as const).map((language) => (
        <div key={language}>
          <Field
            label={t(`delivery.settings.signatures.${language}`)}
            hint={t('delivery.settings.signatureHint')}
          >
            {(id) => (
              <textarea
                id={id}
                lang={language}
                maxLength={1500}
                className={textArea}
                value={data.signatures[language]}
                onChange={(event) =>
                  setData({
                    ...data,
                    signatures: { ...data.signatures, [language]: event.target.value },
                  })
                }
              />
            )}
          </Field>
          {generated && data.signatures[language].trim() === '' && (
            <div className="mt-2 text-xs text-muted-foreground">
              <p>{t('delivery.settings.generated')}</p>
              <p className="whitespace-pre-line">{generated[language]}</p>
            </div>
          )}
        </div>
      ))}
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={save.isPending}>
          {t('common.save')}
        </Button>
        {save.isSuccess && (
          <span className="text-sm text-muted-foreground">{t('common.saved')}</span>
        )}
      </div>
      {save.isError && (
        <div className="sm:col-span-2">
          <Notice tone="error">{failureText(save.error)}</Notice>
        </div>
      )}
    </form>
  )
}

/** "Send test email": one email to the logged-in User, and what the mail server said. */
function TestEmail() {
  const { t } = useTranslation()
  const language = useLanguage()
  const failureText = useFailureText()
  const test = useMutation(api.deliveries.sendTestEmail.mutationOptions())

  return (
    <div className="mt-5 space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={test.isPending}
          onClick={() => test.mutate({ language })}
        >
          {t('delivery.settings.test')}
        </Button>
        <p className="text-sm text-muted-foreground">{t('delivery.settings.testIntro')}</p>
      </div>
      {test.data &&
        (test.data.accepted ? (
          <Notice tone="success">
            {t('delivery.settings.testAccepted', { recipient: test.data.recipient })}
          </Notice>
        ) : (
          <Notice tone="error">
            {t('delivery.settings.testFailed', { response: test.data.serverResponse })}
          </Notice>
        ))}
      {test.isError && <Notice tone="error">{failureText(test.error)}</Notice>}
    </div>
  )
}
