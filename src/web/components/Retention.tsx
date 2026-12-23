import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { type Column, DataTable, type Row } from '@/components/DataTable'
import { ConfirmDialog, DialogText, FormDialog } from '@/components/Dialog'
import { Facts } from '@/components/Facts'
import { Field } from '@/components/Field'
import { NotLoaded } from '@/components/NotLoaded'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat, usePeriodText } from '@/lib/format'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'
import { useFailureText } from '@/lib/refusal'

type Horizon = {
  years: number
  defaultYears: number
  longestYears: number | null
  syncFrom: string
}

/** The retention horizon: one number of years, for data on no document. */
export function RetentionHorizonCard() {
  const { t } = useTranslation()
  const format = useFormat()
  const horizon = useQuery(api.retention.horizon.queryOptions())
  const [changing, setChanging] = useState(false)
  return (
    <Card
      title={t('retention.horizon.title')}
      intro={t('retention.horizon.intro')}
      action={
        horizon.data && (
          <Button variant="outline" size="sm" onClick={() => setChanging(true)}>
            {t('retention.horizon.change')}
          </Button>
        )
      }
    >
      {horizon.data ? (
        <Facts
          facts={[
            { label: t('retention.horizon.years'), value: horizon.data.years },
            {
              label: t('retention.horizon.syncFrom'),
              value: format.day(horizon.data.syncFrom),
            },
          ]}
        />
      ) : (
        <NotLoaded query={horizon} />
      )}
      {changing && horizon.data && (
        <HorizonDialog horizon={horizon.data} onClose={() => setChanging(false)} />
      )}
    </Card>
  )
}

function HorizonDialog({ horizon, onClose }: { horizon: Horizon; onClose: () => void }) {
  const { t } = useTranslation()
  const [years, setYears] = useState(String(horizon.years))
  const save = useMutation(api.retention.setHorizon.mutationOptions({ onSuccess: onClose }))
  const entered = /^\d{1,2}$/.test(years.trim()) ? Number(years.trim()) : undefined
  return (
    <FormDialog
      title={t('retention.horizon.change')}
      submitLabel={t('retention.horizon.save')}
      pending={save.isPending}
      disabled={entered === undefined}
      error={save.error}
      onClose={onClose}
      onSubmit={() => entered !== undefined && save.mutate({ years: entered })}
    >
      <Field
        className="sm:col-span-2"
        label={t('retention.horizon.years')}
        hint={[
          t('retention.horizon.hint', { years: horizon.defaultYears }),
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
    </FormDialog>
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
  const [typed, setTyped] = useState('')
  const word = t('retention.purge.word')
  const purge = useMutation(
    api.retention.purge.mutationOptions({
      onSuccess: () => setSelection(nothing),
      onSettled: () => setConfirming(false),
    }),
  )

  const data = list.data
  const outcome = (
    <>
      {purge.isSuccess && <Notice tone="success">{t('retention.purge.done', purge.data)}</Notice>}
      {purge.isError && <Notice tone="error">{failureText(purge.error)}</Notice>}
    </>
  )
  if (!data || groups.every((group) => data[group].length === 0)) {
    return (
      <DataTable
        title={t('retention.purge.title')}
        intro={t('retention.purge.intro')}
        query={list}
        columns={[]}
        rows={[]}
        empty={t('retention.purge.empty')}
      >
        {outcome}
      </DataTable>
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
  const table = (group: Group, columns: Column[], rows: Row[]) =>
    rows.length > 0 && (
      <DataTable
        key={group}
        level={3}
        title={t(`retention.purge.${group}`)}
        columns={[select, ...columns]}
        rows={rows}
        empty=""
      />
    )

  return (
    <Card title={t('retention.purge.title')} intro={t('retention.purge.intro')}>
      <div className="mb-4 space-y-3 empty:hidden">{outcome}</div>
      <div className="mb-4 flex flex-wrap gap-2">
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
      <Button
        variant="destructive"
        disabled={count === 0}
        onClick={() => {
          setTyped('')
          setConfirming(true)
        }}
      >
        {t('retention.purge.purge', { count })}
      </Button>
      {confirming && (
        <ConfirmDialog
          title={t('retention.purge.confirmTitle')}
          submitLabel={t('retention.purge.confirmButton')}
          destructive
          pending={purge.isPending}
          // A phone may start the word with a capital.
          disabled={typed.trim().toLowerCase() !== word.toLowerCase()}
          onClose={() => setConfirming(false)}
          onConfirm={() => purge.mutate(selected)}
        >
          <DialogText>
            {t('retention.purge.confirm', {
              documents: selected.documents.length,
              transactions: selected.transactions.length,
              assignments: selected.assignments.length,
              exemptions: selected.exemptions.length,
            })}
          </DialogText>
          <Field label={t('retention.purge.typeWord', { word })} className="sm:col-span-2">
            {(id) => (
              <Input
                id={id}
                autoComplete="off"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            )}
          </Field>
        </ConfirmDialog>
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
    <>
      <DataTable
        title={t('retention.users.title')}
        intro={t('retention.users.intro')}
        query={users}
        columns={[
          { label: t('retention.users.name') },
          { label: t('retention.users.email') },
          { label: t('retention.users.firstLogin') },
          { label: t('retention.users.lastLogin') },
          { label: '' },
        ]}
        rows={(users.data ?? []).map((user) => ({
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
      >
        {remove.isError && <Notice tone="error">{failureText(remove.error)}</Notice>}
      </DataTable>
      {deleting && (
        <ConfirmDialog
          title={t('retention.users.deleteTitle')}
          submitLabel={t('retention.users.delete')}
          destructive
          pending={remove.isPending}
          onClose={() => setDeleting(undefined)}
          onConfirm={() => remove.mutate({ id: deleting.id })}
        >
          <DialogText>
            {t('retention.users.deleteConfirm', { name: deleting.displayName })}
          </DialogText>
        </ConfirmDialog>
      )}
    </>
  )
}
