import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { type Column, DataTable } from '@/components/DataTable'
import { Dialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat, usePeriodText } from '@/lib/format'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'
import { useFailureText } from '@/lib/refusal'

/** The retention horizon: one number of years, for data on no document. */
export function RetentionHorizonCard() {
  const { t } = useTranslation()
  const horizon = useQuery(api.retention.horizon.queryOptions())
  return (
    <Card title={t('retention.horizon.title')} intro={t('retention.horizon.intro')}>
      {horizon.data ? (
        <HorizonForm horizon={horizon.data} />
      ) : (
        <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
      )}
    </Card>
  )
}

function HorizonForm({
  horizon,
}: {
  horizon: { years: number; defaultYears: number; longestYears: number | null; syncFrom: string }
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const [years, setYears] = useState(String(horizon.years))
  const save = useMutation(api.retention.setHorizon.mutationOptions())
  const entered = /^\d{1,2}$/.test(years.trim()) ? Number(years.trim()) : undefined
  return (
    <form
      className="grid max-w-xl gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (entered !== undefined) save.mutate({ years: entered })
      }}
    >
      <Field
        label={t('retention.horizon.years')}
        hint={[
          t('retention.horizon.hint', {
            years: horizon.defaultYears,
            day: format.day(horizon.syncFrom),
          }),
          ...(horizon.longestYears === null
            ? []
            : [t('retention.horizon.limit', { years: horizon.longestYears })]),
        ].join(' ')}
      >
        {(id) => (
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={0}
            max={horizon.longestYears ?? 99}
            value={years}
            onChange={(event) => setYears(event.target.value)}
          />
        )}
      </Field>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={save.isPending || entered === undefined}>
          {t('common.save')}
        </Button>
        {save.isSuccess && (
          <span className="text-sm text-muted-foreground">{t('common.saved')}</span>
        )}
      </div>
      {save.isError && <Notice tone="error">{failureText(save.error)}</Notice>}
    </form>
  )
}

type Group = 'documents' | 'transactions' | 'assignments' | 'exemptions'
const groups: Group[] = ['documents', 'transactions', 'assignments', 'exemptions']
type Selection = Record<Group, string[]>
const nothing: Selection = { documents: [], transactions: [], assignments: [], exemptions: [] }

/**
 * The Purge list: what has passed its Retention Period or the retention
 * horizon. The User selects all or some and confirms once; nothing goes
 * without that.
 */
export function PurgeListCard() {
  const { t } = useTranslation()
  const format = useFormat()
  const periodText = usePeriodText()
  const failureText = useFailureText()
  const cancellationInvoice = useCancellationInvoiceName()
  const list = useQuery(api.retention.purgeList.queryOptions())
  const [selection, setSelection] = useState<Selection>(nothing)
  const [confirming, setConfirming] = useState(false)
  const purge = useMutation(
    api.retention.purge.mutationOptions({
      onSuccess: () => setSelection(nothing),
      onSettled: () => setConfirming(false),
    }),
  )

  const data = list.data
  if (!data) {
    return (
      <Card title={t('retention.purge.title')} intro={t('retention.purge.intro')}>
        <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
      </Card>
    )
  }
  // What is selected and still on the list: a reloaded list may have lost an entry.
  const selected = Object.fromEntries(
    groups.map((group) => {
      const listed = new Set(data[group].map((entry) => entry.id))
      return [group, selection[group].filter((id) => listed.has(id))]
    }),
  ) as Selection
  const count = groups.reduce((sum, group) => sum + selected[group].length, 0)
  const total = groups.reduce((sum, group) => sum + data[group].length, 0)
  const toggle = (group: Group, id: string) =>
    setSelection({
      ...selected,
      [group]: selected[group].includes(id)
        ? selected[group].filter((each) => each !== id)
        : [...selected[group], id],
    })
  const box = (group: Group, id: string, name: string) => (
    <input
      type="checkbox"
      className="size-4"
      aria-label={`${t('retention.purge.select')}: ${name}`}
      checked={selected[group].includes(id)}
      onChange={() => toggle(group, id)}
    />
  )
  const select: Column = { label: t('retention.purge.select') }
  const table = (
    group: Group,
    columns: Column[],
    rows: { key: string; cells: React.ReactNode[] }[],
  ) =>
    rows.length > 0 && (
      <section key={group}>
        <h3 className="mb-2 text-sm font-medium">{t(`retention.purge.${group}`)}</h3>
        <DataTable columns={[select, ...columns]} rows={rows} empty="" />
      </section>
    )

  return (
    <Card title={t('retention.purge.title')} intro={t('retention.purge.intro')}>
      {purge.isSuccess && (
        <div className="mb-4">
          <Notice tone="success">{t('retention.purge.done', purge.data)}</Notice>
        </div>
      )}
      {purge.isError && (
        <div className="mb-4">
          <Notice tone="error">{failureText(purge.error)}</Notice>
        </div>
      )}
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">{t('retention.purge.empty')}</p>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setSelection(
                  Object.fromEntries(
                    groups.map((group) => [group, data[group].map((entry) => entry.id)]),
                  ) as Selection,
                )
              }
            >
              {t('retention.purge.selectAll')}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setSelection(nothing)}>
              {t('retention.purge.selectNone')}
            </Button>
          </div>
          {table(
            'documents',
            [
              { label: t('retention.purge.number') },
              { label: t('retention.purge.kind') },
              { label: t('retention.purge.issuedOn') },
              { label: t('retention.purge.retainedUntil') },
              { label: t('retention.purge.customer') },
            ],
            data.documents.map((document) => ({
              key: document.id,
              cells: [
                box('documents', document.id, document.number),
                <>
                  {document.number}
                  {document.together.length > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {t('retention.purge.together', {
                        numbers: document.together.map((other) => other.number).join(', '),
                      })}
                    </span>
                  )}
                </>,
                t(`retention.purge.kinds.${document.kind}`, { cancellationInvoice }),
                format.day(document.issuedOn),
                format.day(document.retainedUntil),
                `${document.customerNumber} · ${document.customerName}`,
              ],
            })),
          )}
          {table(
            'transactions',
            [
              { label: t('retention.purge.started') },
              { label: t('retention.purge.station') },
              { label: t('retention.purge.authorization') },
              { label: t('retention.purge.condition') },
            ],
            data.transactions.map((transaction) => ({
              key: transaction.id,
              cells: [
                box('transactions', transaction.id, format.time(transaction.startedAt)),
                format.time(transaction.startedAt),
                transaction.stationName ?? '–',
                transaction.label ?? transaction.rawToken ?? '–',
                t(`transactions.conditions.${transaction.condition}`),
              ],
            })),
          )}
          {table(
            'assignments',
            [
              { label: t('retention.purge.customer') },
              { label: t('retention.purge.authorization') },
              { label: t('retention.purge.period') },
            ],
            data.assignments.map((assignment) => ({
              key: assignment.id,
              cells: [
                box(
                  'assignments',
                  assignment.id,
                  `${assignment.customerName}, ${periodText(assignment)}`,
                ),
                assignment.customerName,
                assignment.label,
                periodText(assignment),
              ],
            })),
          )}
          {table(
            'exemptions',
            [{ label: t('retention.purge.authorization') }, { label: t('retention.purge.period') }],
            data.exemptions.map((exemption) => ({
              key: exemption.id,
              cells: [
                box('exemptions', exemption.id, `${exemption.label}, ${periodText(exemption)}`),
                exemption.label,
                periodText(exemption),
              ],
            })),
          )}
          <Button variant="destructive" disabled={count === 0} onClick={() => setConfirming(true)}>
            {t('retention.purge.purge', { count })}
          </Button>
        </div>
      )}
      {confirming && (
        <Dialog title={t('retention.purge.confirmTitle')} onClose={() => setConfirming(false)}>
          <p className="mb-4 text-sm text-muted-foreground">
            {t('retention.purge.confirm', {
              documents: selected.documents.length,
              transactions: selected.transactions.length,
              assignments: selected.assignments.length,
              exemptions: selected.exemptions.length,
            })}
          </p>
          <div className="flex gap-2">
            <Button
              variant="destructive"
              disabled={purge.isPending}
              onClick={() => purge.mutate(selected)}
            >
              {t('retention.purge.confirmButton')}
            </Button>
            <Button
              variant="outline"
              disabled={purge.isPending}
              onClick={() => setConfirming(false)}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </Dialog>
      )}
    </Card>
  )
}

/** The Users, read-only; one whom no recorded act names can be deleted. */
export function UserListCard() {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const users = useQuery(api.users.list.queryOptions())
  const [deleting, setDeleting] = useState<{ id: string; displayName: string }>()
  const remove = useMutation(
    api.users.delete.mutationOptions({ onSettled: () => setDeleting(undefined) }),
  )
  return (
    <Card title={t('retention.users.title')} intro={t('retention.users.intro')}>
      {remove.isError && (
        <div className="mb-4">
          <Notice tone="error">{failureText(remove.error)}</Notice>
        </div>
      )}
      {users.data ? (
        <DataTable
          columns={[
            { label: t('retention.users.name') },
            { label: t('retention.users.email') },
            { label: t('retention.users.firstLogin') },
            { label: t('retention.users.lastLogin') },
            { label: '' },
          ]}
          rows={users.data.map((user) => ({
            key: user.id,
            cells: [
              user.displayName,
              user.email ?? '–',
              format.time(user.firstLoginAt),
              format.time(user.lastLoginAt),
              user.deletable ? (
                <Button
                  key="delete"
                  variant="outline"
                  size="sm"
                  aria-label={`${t('retention.users.delete')}: ${user.displayName}`}
                  onClick={() => setDeleting(user)}
                >
                  {t('retention.users.delete')}
                </Button>
              ) : (
                <span key="named" className="text-xs text-muted-foreground">
                  {t('retention.users.named')}
                </span>
              ),
            ],
          }))}
          empty={t('common.none')}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
      )}
      {deleting && (
        <Dialog title={t('retention.users.deleteTitle')} onClose={() => setDeleting(undefined)}>
          <p className="mb-4 text-sm text-muted-foreground">
            {t('retention.users.deleteConfirm', { name: deleting.displayName })}
          </p>
          <div className="flex gap-2">
            <Button disabled={remove.isPending} onClick={() => remove.mutate({ id: deleting.id })}>
              {t('retention.users.delete')}
            </Button>
            <Button
              variant="outline"
              disabled={remove.isPending}
              onClick={() => setDeleting(undefined)}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </Dialog>
      )}
    </Card>
  )
}
