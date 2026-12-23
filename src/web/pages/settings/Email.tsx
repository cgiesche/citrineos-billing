import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { EditableCard, EditForm } from '@/components/EditForm'
import { Facts } from '@/components/Facts'
import { Field } from '@/components/Field'
import { NotLoaded } from '@/components/NotLoaded'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { useLanguage } from '@/lib/jurisdiction'
import { useFailureText } from '@/lib/refusal'
import { type Language, languages } from '../../../shared/i18n/index.ts'

type Signatures = Record<Language, string>
type EmailSettings = { replyTo: string; bcc: string; signatures: Signatures }

/**
 * The email settings of the Operator (spec sections 6 and 8): Reply-To, BCC
 * and one signature per language. With SMTP settings the page also offers
 * "Send test email" to the logged-in User; without them it says that the
 * instance is download-only.
 */
export function Email() {
  const { t } = useTranslation()
  const email = useQuery(api.deliveries.email.queryOptions())
  const operator = useQuery(api.operator.get.queryOptions())
  const settings = useQuery(api.deliveries.settings.queryOptions())
  const [editing, setEditing] = useState(false)
  const from = email.data
    ? `${operator.data?.companyName ?? ''} <${email.data.from}>`.trim()
    : undefined
  if (!settings.data) {
    return (
      <Card title={t('delivery.settings.title')}>
        <NotLoaded query={settings} />
      </Card>
    )
  }
  const { generatedSignatures, replyTo, bcc, signatures } = settings.data
  return (
    <>
      {email.data === null && (
        <div className="mb-6">
          <Notice tone="warning">{t('delivery.settings.downloadOnly')}</Notice>
        </div>
      )}
      <EditableCard
        title={t('delivery.settings.title')}
        intro={from ? t('delivery.settings.intro', { from }) : undefined}
        editing={editing}
        onEditing={setEditing}
        form={(close) => (
          <SettingsForm
            initial={{ replyTo, bcc, signatures }}
            generated={generatedSignatures}
            onClose={close}
          />
        )}
      >
        <Facts
          facts={[
            // Without one, replies go to the address the emails come from.
            { label: t('delivery.settings.replyTo'), value: replyTo || email.data?.from || '–' },
            { label: t('delivery.settings.bcc'), value: bcc || '–' },
            ...languages.map((language) => ({
              label: t(`delivery.settings.signatures.${language}`),
              value:
                signatures[language].trim() === '' ? (
                  <GeneratedSignature language={language} generated={generatedSignatures} />
                ) : (
                  <span lang={language} className="whitespace-pre-line">
                    {signatures[language]}
                  </span>
                ),
            })),
          ]}
        />
      </EditableCard>
      {email.data && !editing && <TestEmail />}
    </>
  )
}

/** The signature an email gets while the Operator has written none. */
function GeneratedSignature({
  language,
  generated,
}: {
  language: Language
  generated: Signatures | null
}) {
  const { t } = useTranslation()
  if (!generated) return '–'
  return (
    <div className="text-xs text-muted-foreground">
      <p>{t('delivery.settings.generated')}</p>
      <p lang={language} className="whitespace-pre-line">
        {generated[language]}
      </p>
    </div>
  )
}

function SettingsForm({
  initial,
  generated,
  onClose,
}: {
  initial: EmailSettings
  generated: Signatures | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  // What the User started from, even when the settings are read again meanwhile.
  const [before] = useState(initial)
  const [data, setData] = useState(initial)
  const save = useMutation(api.deliveries.saveSettings.mutationOptions({ onSuccess: onClose }))
  return (
    <EditForm
      submitLabel={t('delivery.settings.save')}
      changed={JSON.stringify(data) !== JSON.stringify(before)}
      pending={save.isPending}
      error={save.error}
      onCancel={onClose}
      onSubmit={() => save.mutate(data)}
    >
      <Field
        label={t('delivery.settings.replyTo')}
        optional
        hint={t('delivery.settings.replyToHint')}
      >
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
      <Field label={t('delivery.settings.bcc')} optional hint={t('delivery.settings.bccHint')}>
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
      {languages.map((language) => (
        <div key={language}>
          <Field
            label={t(`delivery.settings.signatures.${language}`)}
            hint={t('delivery.settings.signatureHint')}
          >
            {(id) => (
              <Textarea
                id={id}
                lang={language}
                maxLength={1500}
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
            <div className="mt-2">
              <GeneratedSignature language={language} generated={generated} />
            </div>
          )}
        </div>
      ))}
    </EditForm>
  )
}

/** "Send test email": one email to the logged-in User, and what the mail server said. */
function TestEmail() {
  const { t } = useTranslation()
  const language = useLanguage()
  const failureText = useFailureText()
  const test = useMutation(api.deliveries.sendTestEmail.mutationOptions())
  return (
    <Card
      title={t('delivery.settings.testTitle')}
      action={
        <Button
          variant="outline"
          size="sm"
          disabled={test.isPending}
          onClick={() => test.mutate({ language })}
        >
          {t('delivery.settings.test')}
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="text-sm">{t('delivery.settings.testIntro')}</p>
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
    </Card>
  )
}
