import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { usePeriodText } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'
import { NotFound } from './NotFound.tsx'

/** An Authorization: its Label, and its Assignments and Exemptions. */
export function AuthorizationDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const authorization = useQuery(api.authorizations.get.queryOptions({ id }, { retry: false }))

  if (authorization.isError) return <NotFound />
  if (!authorization.data)
    return <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
  const { data } = authorization

  return (
    <>
      <PageHeader
        title={data.label}
        back={{ to: '/authorizations', label: t('nav.authorizations') }}
        details={`${t('authorizations.token')}: ${data.tokenValue} · ${t('authorizations.status')}: ${data.status ?? '–'}`}
      />
      <LabelForm
        // A reset or a sync changes what the field starts from.
        key={`${data.id}:${data.operatorLabel ?? ''}`}
        authorization={data}
      />
      <Entries authorizationId={data.id} entries={data.entries} />
    </>
  )
}

/**
 * The Operator's own text for the Label: one plain field. Where it replaces
 * a CitrineOS name, that name is shown with the way back to it.
 */
function LabelForm({
  authorization,
}: {
  authorization: {
    id: string
    operatorLabel: string | null
    citrineosName: string | null
    tokenValue: string
  }
}) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const [text, setText] = useState(authorization.operatorLabel ?? '')
  const setLabel = useMutation(api.authorizations.setLabel.mutationOptions())
  const replacesCitrineosName =
    authorization.operatorLabel !== null && authorization.citrineosName !== null

  return (
    <Card title={t('authorizations.label')} intro={t('authorizations.labelIntro')}>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          setLabel.mutate({ id: authorization.id, label: text })
        }}
      >
        <Field label={t('authorizations.ownLabel')}>
          {(id) => (
            <Input
              id={id}
              value={text}
              maxLength={200}
              placeholder={authorization.citrineosName ?? authorization.tokenValue}
              onChange={(event) => setText(event.target.value)}
            />
          )}
        </Field>
        {replacesCitrineosName && (
          <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-2">
            <span className="text-muted-foreground">
              {t('authorizations.citrineosNameHint', { name: authorization.citrineosName })}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={setLabel.isPending}
              onClick={() => setLabel.mutate({ id: authorization.id, label: '' })}
            >
              {t('authorizations.resetToCitrineosName')}
            </Button>
          </div>
        )}
        <div className="sm:col-span-2">
          <Button type="submit" disabled={setLabel.isPending}>
            {t('common.save')}
          </Button>
        </div>
        {setLabel.isError && (
          <div className="sm:col-span-2">
            <Notice tone="error">{failureText(setLabel.error)}</Notice>
          </div>
        )}
      </form>
    </Card>
  )
}

type Entry = {
  kind: 'assignment' | 'exemption'
  id: string
  validFrom: string
  validTo: string | null
  customerId: string | null
  customerName: string | null
}

/** The Assignments and Exemptions of the Authorization; Exemptions are managed here. */
function Entries({ authorizationId, entries }: { authorizationId: string; entries: Entry[] }) {
  const { t } = useTranslation()
  const periodText = usePeriodText()
  const failureText = useFailureText()
  /** The Exemption the form changes; without one it adds a new Exemption. */
  const [editing, setEditing] = useState<string>()
  const [validFrom, setValidFrom] = useState('')
  const [validTo, setValidTo] = useState('')
  const reset = () => {
    setEditing(undefined)
    setValidFrom('')
    setValidTo('')
  }
  const create = useMutation(api.exemptions.create.mutationOptions({ onSuccess: reset }))
  const update = useMutation(api.exemptions.update.mutationOptions({ onSuccess: reset }))
  const remove = useMutation(api.exemptions.delete.mutationOptions({ onSuccess: reset }))
  const deletion = useDeletion()
  const pending = create.isPending || update.isPending || remove.isPending
  const failure = editing ? update.error : create.error

  const edit = (entry: Entry) => {
    create.reset()
    update.reset()
    setEditing(entry.id)
    setValidFrom(entry.validFrom)
    setValidTo(entry.validTo ?? '')
  }

  return (
    <>
      <DataTable
        title={t('authorizations.entries')}
        intro={t('authorizations.entriesIntro')}
        empty={t('authorizations.noEntries')}
        columns={[
          { label: t('authorizations.kind') },
          { label: t('authorizations.customer') },
          { label: t('authorizations.period') },
        ]}
        rows={entries.map((entry) => ({
          key: entry.id,
          cells: [
            t(`authorizations.kinds.${entry.kind}`),
            entry.kind === 'assignment' ? (
              <Link key="customer" to={`/customers/${entry.customerId}`} className="underline">
                {entry.customerName}
              </Link>
            ) : (
              '–'
            ),
            periodText(entry),
          ],
          menu:
            entry.kind === 'exemption'
              ? {
                  of: periodText(entry),
                  items: [
                    {
                      label: t('exemptions.change'),
                      disabled: pending,
                      onSelect: () => edit(entry),
                    },
                    {
                      label: t('common.delete'),
                      destructive: true,
                      disabled: pending,
                      onSelect: () => {
                        create.reset()
                        update.reset()
                        deletion.ask({
                          label: t('exemptions.delete'),
                          text: t('exemptions.deleteConfirm', { period: periodText(entry) }),
                          act: () => remove.mutateAsync({ id: entry.id }),
                        })
                      },
                    },
                  ],
                }
              : undefined,
        }))}
      />

      <Card
        title={editing ? t('exemptions.edit') : t('exemptions.add')}
        intro={t('exemptions.intro')}
      >
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            const period = { validFrom, validTo: validTo || null }
            if (editing) update.mutate({ id: editing, ...period })
            else create.mutate({ authorizationId, ...period })
          }}
        >
          <Field label={t('exemptions.validFrom')}>
            {(id) => (
              <Input
                id={id}
                type="date"
                required
                value={validFrom}
                onChange={(event) => setValidFrom(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('exemptions.validTo')}>
            {(id) => (
              <Input
                id={id}
                type="date"
                value={validTo}
                min={validFrom || undefined}
                onChange={(event) => setValidTo(event.target.value)}
              />
            )}
          </Field>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={pending}>
              {editing ? t('common.save') : t('exemptions.add')}
            </Button>
            {editing && (
              <Button type="button" variant="outline" disabled={pending} onClick={reset}>
                {t('common.cancel')}
              </Button>
            )}
          </div>
          {failure && (
            <div className="sm:col-span-2">
              <Notice tone="error">{failureText(failure)}</Notice>
            </div>
          )}
        </form>
      </Card>
      {deletion.dialog}
    </>
  )
}
