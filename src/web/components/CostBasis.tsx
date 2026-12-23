import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/Badge'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { FormDialog } from '@/components/Dialog'
import { EditButton } from '@/components/EditForm'
import { Facts } from '@/components/Facts'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { useFormat, useToday } from '@/lib/format'

const control =
  'w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

/**
 * The Cost Basis methods the instance offers, each with its name in the
 * language of the User: the core's two from the UI texts, a statutory one as
 * the Jurisdiction names it.
 */
export function useCostBasisMethods() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'de' ? 'de' : 'en'
  const offered = useQuery(api.assignments.costBasisMethods.queryOptions()).data ?? []
  const nameOf = (code: string) => {
    if (code === 'householdSupplierPrice' || code === 'quantityOnly')
      return t(`costBasis.methods.${code}`)
    return offered.find((each) => each.code === code)?.name?.[language] ?? code
  }
  return { methods: offered.map(({ code }) => ({ code, name: nameOf(code) })), nameOf }
}

/** What a receipt-only Assignment is created with, as the form holds it. */
export type ReceiptOnlyInput = {
  method: string
  householdPrice: string
  vehicleReference: string
  employerName: string
  employerAddress: string
}

export const blankReceiptOnly: ReceiptOnlyInput = {
  method: '',
  householdPrice: '',
  vehicleReference: '',
  employerName: '',
  employerAddress: '',
}

/** A price as a User types it, with a decimal comma or point, as the API reads it. */
const asPrice = (text: string) => text.trim().replace(',', '.')

/** The part of `assignments.create` that only a receipt-only Assignment has. */
export function receiptOnlyPayload(input: ReceiptOnlyInput) {
  const { method, householdPrice, ...details } = input
  return {
    costBasis: {
      method,
      householdPrice:
        method === 'householdSupplierPrice' && householdPrice.trim() !== ''
          ? asPrice(householdPrice)
          : undefined,
    },
    ...details,
  }
}

function ReceiptDetailFields({
  value,
  onChange,
}: {
  value: Pick<ReceiptOnlyInput, 'vehicleReference' | 'employerName' | 'employerAddress'>
  onChange: (
    next: Pick<ReceiptOnlyInput, 'vehicleReference' | 'employerName' | 'employerAddress'>,
  ) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <Field label={t('costBasis.vehicleReference')} hint={t('costBasis.vehicleReferenceHint')}>
        {(id) => (
          <Input
            id={id}
            maxLength={200}
            value={value.vehicleReference}
            onChange={(event) => onChange({ ...value, vehicleReference: event.target.value })}
          />
        )}
      </Field>
      <Field label={t('costBasis.employerName')} hint={t('costBasis.employerNameHint')}>
        {(id) => (
          <Input
            id={id}
            maxLength={200}
            required={value.employerAddress.trim() !== ''}
            value={value.employerName}
            onChange={(event) => onChange({ ...value, employerName: event.target.value })}
          />
        )}
      </Field>
      <Field label={t('costBasis.employerAddress')} className="sm:col-span-2">
        {(id) => (
          <textarea
            id={id}
            rows={3}
            maxLength={500}
            className={control}
            value={value.employerAddress}
            onChange={(event) => onChange({ ...value, employerAddress: event.target.value })}
          />
        )}
      </Field>
    </>
  )
}

/**
 * What a new receipt-only Assignment needs beside its period: the
 * explanation of what receipt-only is meant for, the Cost Basis, the vehicle
 * and the employer. Laid out for a form grid of two columns.
 */
export function ReceiptOnlyFields({
  value,
  onChange,
}: {
  value: ReceiptOnlyInput
  onChange: (next: ReceiptOnlyInput) => void
}) {
  const { t } = useTranslation()
  const { methods } = useCostBasisMethods()
  return (
    <>
      <div className="sm:col-span-2">
        <Notice tone="warning">{t('costBasis.receiptOnlyExplanation')}</Notice>
      </div>
      <Field label={t('costBasis.title')} hint={t('costBasis.methodHint')}>
        {(id) => (
          <Select
            id={id}
            required
            value={value.method}
            onChange={(event) => onChange({ ...value, method: event.target.value })}
          >
            <option value="">{t('costBasis.chooseMethod')}</option>
            {methods.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {value.method === 'householdSupplierPrice' ? (
        <Field label={t('costBasis.householdPrice')} hint={t('costBasis.firstPriceHint')}>
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              value={value.householdPrice}
              onChange={(event) => onChange({ ...value, householdPrice: event.target.value })}
            />
          )}
        </Field>
      ) : (
        <div />
      )}
      <ReceiptDetailFields
        value={value}
        onChange={(details) => onChange({ ...value, ...details })}
      />
    </>
  )
}

export type CostBasisView = {
  methods: { validFrom: string; method: string; fromStart: boolean; begun: boolean }[]
  householdPrices: { validFrom: string; price: string }[]
  current: { method: string; price: string | null; valued: boolean }
}

/** The Cost Basis of a receipt-only Assignment in one line: the method in force and its price. */
export function CostBasisSummary({ costBasis }: { costBasis: CostBasisView }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { nameOf } = useCostBasisMethods()
  const { method, price, valued } = costBasis.current
  return (
    <span>
      {nameOf(method)}
      {price !== null && ` (${t('costBasis.perKwh', { price: format.price(price) })})`}
      {!valued && <span className="font-medium text-amber-900"> – {t('costBasis.noValue')}</span>}
    </span>
  )
}

type ReceiptOnlyAssignment = {
  id: string
  validFrom: string
  vehicleReference: string
  employerName: string
  employerAddress: string
  costBasis: CostBasisView
}

/** Where a day stands among those from which a value holds, each until the next. */
function stateOf(validFrom: string, days: string[], today: string) {
  if (validFrom > today) return 'future'
  return days.some((day) => day > validFrom && day <= today) ? 'past' : 'current'
}

function ValidityState({ state }: { state: 'future' | 'past' | 'current' }) {
  const { t } = useTranslation()
  const text = t(`common.states.${state}`)
  return state === 'current' ? <Badge>{text}</Badge> : text
}

/**
 * The Cost Basis of a receipt-only Assignment as two tables: its methods by
 * the day their validity starts, and the household supplier's dated prices.
 */
export function CostBasisTables({
  assignment,
  locked,
}: {
  assignment: ReceiptOnlyAssignment
  /** Only shown: the Assignment of an Archived Customer. */
  locked: boolean
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const today = useToday()
  const { nameOf } = useCostBasisMethods()
  const { methods, householdPrices, current } = assignment.costBasis
  const [method, setMethod] = useState<MethodInput>()
  const [price, setPrice] = useState<PriceInput>()
  const removeChange = useMutation(api.assignments.removeCostBasisChange.mutationOptions())
  const removePrice = useMutation(api.assignments.removeHouseholdPrice.mutationOptions())
  const deletion = useDeletion()
  const usesHouseholdPrice =
    methods.some((each) => each.method === 'householdSupplierPrice') || householdPrices.length > 0

  return (
    <>
      <DataTable
        title={t('costBasis.methodsTitle')}
        empty={t('common.none')}
        action={
          !locked && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMethod({ validFrom: '', method: '' })}
            >
              <Plus /> {t('costBasis.addMethod')}
            </Button>
          )
        }
        columns={[
          { label: t('costBasis.validFrom') },
          { label: t('costBasis.method') },
          { label: t('common.states.label') },
        ]}
        rows={methods.map((entry) => ({
          key: entry.validFrom,
          cells: [
            entry.fromStart
              ? t('costBasis.fromStart', { day: format.day(entry.validFrom) })
              : format.day(entry.validFrom),
            nameOf(entry.method),
            <ValidityState
              key="state"
              state={stateOf(
                entry.validFrom,
                methods.map((each) => each.validFrom),
                today,
              )}
            />,
          ],
          menu: locked
            ? undefined
            : {
                of: format.day(entry.validFrom),
                items: [
                  {
                    label: t('common.edit'),
                    onSelect: () => setMethod({ validFrom: entry.validFrom, method: entry.method }),
                  },
                  {
                    label: t('common.delete'),
                    destructive: true,
                    refused: entry.fromStart && t('costBasis.firstMethodStays'),
                    onSelect: () =>
                      deletion.ask({
                        label: t('costBasis.deleteMethod'),
                        text: t('costBasis.deleteMethodConfirm', {
                          name: nameOf(entry.method),
                          day: format.day(entry.validFrom),
                        }),
                        warning: entry.begun ? t('costBasis.changeWithinYear') : undefined,
                        act: () =>
                          removeChange.mutateAsync({
                            id: assignment.id,
                            validFrom: entry.validFrom,
                          }),
                      }),
                  },
                ],
              },
        }))}
      >
        {!current.valued && <Notice tone="warning">{t('costBasis.noValueToday')}</Notice>}
      </DataTable>
      {usesHouseholdPrice && (
        <DataTable
          title={t('costBasis.householdPrices')}
          intro={t('costBasis.householdPriceHint')}
          empty={t('costBasis.noHouseholdPrice')}
          action={
            !locked && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPrice({ validFrom: '', price: '' })}
              >
                <Plus /> {t('costBasis.addPrice')}
              </Button>
            )
          }
          columns={[
            { label: t('costBasis.validFrom') },
            { label: t('common.states.label') },
            { label: t('costBasis.householdPrice'), align: 'right' },
          ]}
          rows={householdPrices.map((entry) => ({
            key: entry.validFrom,
            cells: [
              format.day(entry.validFrom),
              <ValidityState
                key="state"
                state={stateOf(
                  entry.validFrom,
                  householdPrices.map((each) => each.validFrom),
                  today,
                )}
              />,
              format.price(entry.price),
            ],
            menu: locked
              ? undefined
              : {
                  of: format.day(entry.validFrom),
                  items: [
                    {
                      label: t('common.edit'),
                      onSelect: () =>
                        setPrice({
                          validFrom: entry.validFrom,
                          price: String(Number(entry.price)),
                          editing: true,
                        }),
                    },
                    {
                      label: t('common.delete'),
                      destructive: true,
                      onSelect: () =>
                        deletion.ask({
                          label: t('costBasis.deletePrice'),
                          text: t('costBasis.deletePriceConfirm', {
                            price: format.price(entry.price),
                            day: format.day(entry.validFrom),
                          }),
                          act: () =>
                            removePrice.mutateAsync({
                              id: assignment.id,
                              validFrom: entry.validFrom,
                            }),
                        }),
                    },
                  ],
                },
          }))}
        />
      )}
      {method && (
        <MethodDialog
          assignment={assignment}
          initial={method}
          onClose={() => setMethod(undefined)}
        />
      )}
      {price && (
        <PriceDialog
          assignmentId={assignment.id}
          initial={price}
          onClose={() => setPrice(undefined)}
        />
      )}
      {deletion.dialog}
    </>
  )
}

/** An empty day adds an entry; an entry that is there keeps its day. */
type MethodInput = { validFrom: string; method: string }
type PriceInput = { validFrom: string; price: string; editing?: boolean }

/** Sets the method from a day on. Changing the method of a year that has begun warns. */
function MethodDialog({
  assignment,
  initial,
  onClose,
}: {
  assignment: ReceiptOnlyAssignment
  initial: MethodInput
  onClose: () => void
}) {
  const { t } = useTranslation()
  const today = useToday()
  const { methods } = useCostBasisMethods()
  const editing = initial.validFrom !== ''
  const [{ validFrom, method }, setInput] = useState(initial)
  const save = useMutation(
    api.assignments.setCostBasisMethod.mutationOptions({ onSuccess: onClose }),
  )
  const entries = assignment.costBasis.methods
  /** The method in force on the day the form names, as things are. */
  const inForce = entries.findLast((each) => each.validFrom <= validFrom)
  const exact = entries.find((each) => each.validFrom === validFrom)
  /** The change takes effect in a year that has begun (spec section 14.3). */
  const withinYear =
    method !== '' &&
    inForce !== undefined &&
    inForce.method !== method &&
    (exact ? exact.begun : validFrom <= today)
  return (
    <FormDialog
      title={editing ? t('costBasis.change') : t('costBasis.addMethod')}
      submitLabel={t('costBasis.setMethod')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => save.mutate({ id: assignment.id, validFrom, method })}
    >
      <Field
        label={t('costBasis.validFrom')}
        hint={editing ? undefined : t('costBasis.methodStartHint')}
      >
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            disabled={editing}
            min={assignment.validFrom}
            value={validFrom}
            onChange={(event) => setInput({ validFrom: event.target.value, method })}
          />
        )}
      </Field>
      <Field label={t('costBasis.method')}>
        {(id) => (
          <Select
            id={id}
            required
            value={method}
            onChange={(event) => setInput({ validFrom, method: event.target.value })}
          >
            <option value="">{t('costBasis.chooseMethod')}</option>
            {methods.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {withinYear && (
        <div className="sm:col-span-2">
          <Notice tone="warning">{t('costBasis.changeWithinYear')}</Notice>
        </div>
      )}
    </FormDialog>
  )
}

/** Enters the household supplier's price from a day on, or changes one that is there. */
function PriceDialog({
  assignmentId,
  initial,
  onClose,
}: {
  assignmentId: string
  initial: PriceInput
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [{ validFrom, price }, setInput] = useState(initial)
  const save = useMutation(
    api.assignments.setHouseholdPrice.mutationOptions({ onSuccess: onClose }),
  )
  return (
    <FormDialog
      title={initial.editing ? t('costBasis.changePrice') : t('costBasis.addPrice')}
      submitLabel={t('costBasis.setPrice')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => save.mutate({ id: assignmentId, validFrom, price: asPrice(price) })}
    >
      <Field label={t('costBasis.validFrom')}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            disabled={initial.editing}
            value={validFrom}
            onChange={(event) => setInput({ validFrom: event.target.value, price })}
          />
        )}
      </Field>
      <Field label={t('costBasis.householdPrice')} hint={t('tariffs.energyPriceHint')}>
        {(id) => (
          <Input
            id={id}
            inputMode="decimal"
            required
            value={price}
            onChange={(event) => setInput({ validFrom, price: event.target.value })}
          />
        )}
      </Field>
    </FormDialog>
  )
}

/** The vehicle and the employer of a receipt-only Assignment, edited in a dialog. */
export function ReceiptDetails({
  assignment,
  locked,
}: {
  assignment: ReceiptOnlyAssignment
  locked: boolean
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  return (
    <Card
      title={t('costBasis.detailsTitle')}
      action={!locked && <EditButton onClick={() => setEditing(true)} />}
    >
      <Facts
        facts={[
          { label: t('costBasis.vehicleReference'), value: assignment.vehicleReference || '–' },
          { label: t('costBasis.employer'), value: assignment.employerName || '–' },
          {
            label: t('costBasis.employerAddressOf'),
            value: <span className="whitespace-pre-line">{assignment.employerAddress || '–'}</span>,
          },
        ]}
      />
      {!assignment.vehicleReference && (
        <div className="mt-4">
          <Notice tone="warning">{t('costBasis.vehicleReferenceMissing')}</Notice>
        </div>
      )}
      {editing && (
        <ReceiptDetailsDialog assignment={assignment} onClose={() => setEditing(false)} />
      )}
    </Card>
  )
}

function ReceiptDetailsDialog({
  assignment,
  onClose,
}: {
  assignment: ReceiptOnlyAssignment
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [details, setDetails] = useState({
    vehicleReference: assignment.vehicleReference,
    employerName: assignment.employerName,
    employerAddress: assignment.employerAddress,
  })
  const save = useMutation(
    api.assignments.setReceiptDetails.mutationOptions({ onSuccess: onClose }),
  )
  return (
    <FormDialog
      title={t('costBasis.detailsTitle')}
      submitLabel={t('costBasis.saveDetails')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => save.mutate({ id: assignment.id, ...details })}
    >
      <ReceiptDetailFields value={details} onChange={setDetails} />
    </FormDialog>
  )
}
