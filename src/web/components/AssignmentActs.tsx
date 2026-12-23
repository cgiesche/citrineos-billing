import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BillingMode } from '@/components/BillingModeField'
import { Notice } from '@/components/Card'
import type { CostBasisView } from '@/components/CostBasis'
import { DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { PeriodFields } from '@/components/PeriodFields'
import type { RowMenuItem } from '@/components/RowMenu'
import { Input, Select } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { useFormat, usePeriodText, useToday } from '@/lib/format'

export type Assignment = {
  id: string
  validFrom: string
  validTo: string | null
  billingMode: BillingMode
  tariff: { id: string; name: string; archived: boolean } | null
  /** A net Tariff prices it, and the Customer is a private person. */
  netTariffForPrivateCustomer: boolean
  vehicleReference: string
  employerName: string
  employerAddress: string
  /** Of a receipt-only Assignment. */
  costBasis: CostBasisView | null
  ended: boolean
  deletable: boolean
  lastIssuedDay: string | null
  authorization: { id: string; label: string; tokenValue: string }
}

/** The Tariffs an Assignment can name, and what is written where it names none. */
export function useTariffs() {
  const { t } = useTranslation()
  const tariffs = useQuery(api.tariffs.list.queryOptions()).data
  const byDefault = tariffs?.find((tariff) => tariff.isDefault)
  /** What "no Tariff" means right now: the default, by its name. */
  const defaultLabel = t('assignments.defaultTariff', { name: byDefault?.name ?? '…' })
  const nameOf = (tariff: Assignment['tariff']) => {
    if (!tariff) return defaultLabel
    return tariff.archived ? t('assignments.archivedTariff', { name: tariff.name }) : tariff.name
  }
  return {
    known: tariffs !== undefined,
    defaultId: byDefault?.id,
    defaultLabel,
    nameOf,
    /** An archived Tariff is offered only to the Assignment that names it already. */
    offered: (current?: Assignment['tariff']) =>
      (tariffs ?? [])
        .filter((tariff) => !tariff.archived || tariff.id === current?.id)
        .map((tariff) => ({ id: tariff.id, name: nameOf(tariff) })),
  }
}

/** The choice of a Tariff for an Assignment; an empty value is the default Tariff. */
export function TariffField({
  value,
  current,
  className,
  onChange,
}: {
  value: string
  current?: Assignment['tariff']
  className?: string
  onChange: (tariffId: string) => void
}) {
  const { t } = useTranslation()
  const { defaultLabel, offered } = useTariffs()
  return (
    <Field label={t('assignments.tariff')} className={className}>
      {(id) => (
        <Select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">{defaultLabel}</option>
          {offered(current).map((tariff) => (
            <option key={tariff.id} value={tariff.id}>
              {tariff.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  )
}

/**
 * The acts that end an Assignment or delete it, for the menu of its row and
 * of its page. Deleting says why it is not possible once one of its
 * Transactions is on an issued document. `dialog` has to be rendered.
 */
export function useAssignmentActs({ onDeleted }: { onDeleted?: () => void } = {}): {
  itemsOf: (assignment: Assignment) => RowMenuItem[]
  dialog: React.ReactNode
} {
  const { t } = useTranslation()
  const format = useFormat()
  const periodText = usePeriodText()
  const remove = useMutation(api.assignments.delete.mutationOptions({ onSuccess: onDeleted }))
  const deletion = useDeletion()
  const [ending, setEnding] = useState<Assignment>()
  return {
    itemsOf: (assignment) => [
      {
        label: t('assignments.end'),
        refused:
          assignment.ended &&
          t('assignments.hasEnded', { day: format.day(assignment.validTo ?? '') }),
        onSelect: () => setEnding(assignment),
      },
      {
        label: t('assignments.delete'),
        destructive: true,
        refused: !assignment.deletable && t('refusals.assignmentOnIssuedInvoice'),
        onSelect: () =>
          deletion.ask({
            label: t('assignments.delete'),
            text: t('assignments.deleteConfirm', {
              label: assignment.authorization.label,
              period: periodText(assignment),
            }),
            act: () => remove.mutateAsync({ id: assignment.id }),
          }),
      },
    ],
    dialog: (
      <>
        {deletion.dialog}
        {ending && <EndDialog assignment={ending} onClose={() => setEnding(undefined)} />}
      </>
    ),
  }
}

/** What an issued document demands of the period of an Assignment. */
function EarliestEnd({ day }: { day: string | null }) {
  const { t } = useTranslation()
  const format = useFormat()
  if (!day) return null
  return (
    <div className="sm:col-span-2">
      <Notice tone="warning">{t('assignments.earliestEnd', { day: format.day(day) })}</Notice>
    </div>
  )
}

/** Ends an Assignment with a last day, by default today. */
function EndDialog({ assignment, onClose }: { assignment: Assignment; onClose: () => void }) {
  const { t } = useTranslation()
  const { validFrom, lastIssuedDay } = assignment
  const earliest = lastIssuedDay ?? validFrom
  const today = useToday()
  const [validTo, setValidTo] = useState([today, earliest].sort().at(-1) ?? today)
  const end = useMutation(api.assignments.update.mutationOptions({ onSuccess: onClose }))
  return (
    <FormDialog
      title={t('assignments.endTitle', { label: assignment.authorization.label })}
      submitLabel={t('assignments.end')}
      pending={end.isPending}
      error={end.error}
      onClose={onClose}
      onSubmit={() => end.mutate({ id: assignment.id, validFrom, validTo })}
    >
      <DialogText>{t('assignments.endIntro')}</DialogText>
      <EarliestEnd day={lastIssuedDay} />
      <Field label={t('assignments.lastDay')}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            min={earliest}
            value={validTo}
            onChange={(event) => setValidTo(event.target.value)}
          />
        )}
      </Field>
    </FormDialog>
  )
}

/** Gives an Assignment another period. */
export function PeriodDialog({
  assignment,
  onClose,
}: {
  assignment: Assignment
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [period, setPeriod] = useState({
    from: assignment.validFrom,
    to: assignment.validTo ?? '',
  })
  const save = useMutation(api.assignments.update.mutationOptions({ onSuccess: onClose }))
  return (
    <FormDialog
      title={t('assignments.edit', { label: assignment.authorization.label })}
      submitLabel={t('assignments.savePeriod')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() =>
        save.mutate({ id: assignment.id, validFrom: period.from, validTo: period.to || null })
      }
    >
      <DialogText>{t('assignments.editIntro')}</DialogText>
      <EarliestEnd day={assignment.lastIssuedDay} />
      <PeriodFields
        fromLabel={t('assignments.validFrom')}
        toLabel={t('assignments.validTo')}
        from={period.from}
        to={period.to}
        openEnded
        earliestEnd={assignment.lastIssuedDay}
        onChange={setPeriod}
      />
    </FormDialog>
  )
}

/** Chooses the Tariff of an invoiced Assignment; nothing changes before it is saved. */
export function TariffDialog({
  assignment,
  onClose,
}: {
  assignment: Assignment
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { known } = useTariffs()
  const [tariffId, setTariffId] = useState(assignment.tariff?.id ?? '')
  const save = useMutation(api.assignments.setTariff.mutationOptions({ onSuccess: onClose }))
  return (
    <FormDialog
      title={t('assignments.tariffTitle', { label: assignment.authorization.label })}
      submitLabel={t('assignments.saveTariff')}
      pending={save.isPending}
      // Without the list of Tariffs the field could show another one than it saves.
      disabled={!known}
      error={save.error}
      onClose={onClose}
      onSubmit={() => save.mutate({ id: assignment.id, tariffId: tariffId || null })}
    >
      <DialogText>{t('assignments.tariffHint')}</DialogText>
      <TariffField
        className="sm:col-span-2"
        value={tariffId}
        current={assignment.tariff}
        onChange={setTariffId}
      />
    </FormDialog>
  )
}
