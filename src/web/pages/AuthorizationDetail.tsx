import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { Card } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { DialogText, FormDialog } from '@/components/Dialog'
import { EditButton } from '@/components/EditForm'
import { ExemptionDialog } from '@/components/ExemptionDialog'
import { Facts } from '@/components/Facts'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { usePeriodText, useToday } from '@/lib/format'
import { isGone, PageNotLoaded } from './PageNotLoaded.tsx'

/** An Authorization: its Label, and its Assignments and Exemptions. */
export function AuthorizationDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const authorization = useQuery(api.authorizations.get.queryOptions({ id }, { retry: false }))
  const [editing, setEditing] = useState(false)

  if (!authorization.data || isGone(authorization)) return <PageNotLoaded query={authorization} />
  const { data } = authorization

  return (
    <>
      <PageHeader
        title={data.label}
        back={{ to: '/authorizations', label: t('nav.authorizations') }}
      />
      <Card
        title={t('authorizations.label')}
        intro={t('authorizations.labelIntro')}
        action={<EditButton onClick={() => setEditing(true)} />}
      >
        <Facts
          facts={[
            { label: t('authorizations.label'), value: data.label },
            data.operatorLabel !== null && {
              label: t('authorizations.citrineosName'),
              value: data.citrineosName ?? '–',
            },
            { label: t('authorizations.token'), value: data.tokenValue },
            { label: t('authorizations.status'), value: data.status ?? '–' },
          ]}
        />
      </Card>
      <Entries authorization={data} />
      {editing && <LabelDialog authorization={data} onClose={() => setEditing(false)} />}
    </>
  )
}

/**
 * The Operator's own text for the Label: one plain field. Where it replaces
 * a CitrineOS name, that name is shown with the way back to it, which like
 * any other change holds once it is saved.
 */
function LabelDialog({
  authorization,
  onClose,
}: {
  authorization: {
    id: string
    operatorLabel: string | null
    citrineosName: string | null
    tokenValue: string
  }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(authorization.operatorLabel ?? '')
  const save = useMutation(api.authorizations.setLabel.mutationOptions({ onSuccess: onClose }))
  const { citrineosName } = authorization
  return (
    <FormDialog
      title={t('authorizations.changeLabel')}
      submitLabel={t('authorizations.saveLabel')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => save.mutate({ id: authorization.id, label: text })}
    >
      <DialogText>{t('authorizations.labelIntro')}</DialogText>
      <Field
        label={t('authorizations.ownLabel')}
        optional
        hint={
          citrineosName === null
            ? undefined
            : t('authorizations.citrineosNameHint', { name: citrineosName })
        }
        className="sm:col-span-2"
      >
        {(id) => (
          <Input
            id={id}
            value={text}
            maxLength={200}
            placeholder={citrineosName ?? authorization.tokenValue}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      {authorization.operatorLabel !== null && citrineosName !== null && (
        <div className="sm:col-span-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={save.isPending || text === ''}
            onClick={() => setText('')}
          >
            {t('authorizations.resetToCitrineosName')}
          </Button>
        </div>
      )}
    </FormDialog>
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

/**
 * The Assignments and Exemptions of the Authorization as one table, those
 * that are over greyed. Exemptions are managed here, an Assignment on its page.
 */
function Entries({
  authorization,
}: {
  authorization: {
    id: string
    label: string
    firstTransactionDay: string | null
    entries: Entry[]
  }
}) {
  const { t } = useTranslation()
  const periodText = usePeriodText()
  const today = useToday()
  const [adding, setAdding] = useState(false)
  const [changing, setChanging] = useState<Entry>()
  const remove = useMutation(api.exemptions.delete.mutationOptions())
  const deletion = useDeletion()
  const { entries } = authorization

  return (
    <>
      <DataTable
        title={t('authorizations.entries')}
        intro={t('authorizations.entriesIntro')}
        empty={t('authorizations.noEntries')}
        action={
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus /> {t('exemptions.add')}
          </Button>
        }
        columns={[
          { label: t('authorizations.kind') },
          { label: t('authorizations.customer') },
          { label: t('authorizations.period') },
        ]}
        rows={entries.map((entry) => ({
          key: entry.id,
          muted: entry.validTo !== null && entry.validTo < today,
          cells: [
            entry.kind === 'assignment' ? (
              <Link
                key="kind"
                to={`/customers/${entry.customerId}/assignments/${entry.id}`}
                className="font-medium underline"
              >
                {t('authorizations.kinds.assignment')}
              </Link>
            ) : (
              t('authorizations.kinds.exemption')
            ),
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
                    { label: t('exemptions.changePeriod'), onSelect: () => setChanging(entry) },
                    {
                      label: t('common.delete'),
                      destructive: true,
                      onSelect: () =>
                        deletion.ask({
                          label: t('exemptions.delete'),
                          text: t('exemptions.deleteConfirm', { period: periodText(entry) }),
                          act: () => remove.mutateAsync({ id: entry.id }),
                        }),
                    },
                  ],
                }
              : undefined,
        }))}
      />
      {adding && (
        <ExemptionDialog
          authorization={{
            ...authorization,
            // Its first day is taken once there is an entry.
            firstTransactionDay: entries.length === 0 ? authorization.firstTransactionDay : null,
          }}
          onClose={() => setAdding(false)}
        />
      )}
      {changing && (
        <ExemptionDialog
          authorization={authorization}
          exemption={changing}
          onClose={() => setChanging(undefined)}
        />
      )}
      {deletion.dialog}
    </>
  )
}
