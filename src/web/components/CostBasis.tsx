import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/Badge'
import { Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import {
  type VehicleAndEmployerData,
  VehicleAndEmployerFields,
} from '@/components/VehicleAndEmployer'
import { api } from '@/lib/api'
import { useFormat, useToday } from '@/lib/format'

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
export type ReceiptOnlyInput = VehicleAndEmployerData & {
  method: string
  householdPrice: string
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
      <VehicleAndEmployerFields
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
  ended: boolean
  costBasis: CostBasisView
}

/** Where a day stands among those from which a value holds, each until the next, and none once the Assignment has ended. */
function stateOf(validFrom: string, days: string[], today: string, ended: boolean) {
  if (ended) return 'past'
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
                assignment.ended,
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
        {!current.valued && !assignment.ended && (
          <Notice tone="warning">{t('costBasis.valueMissing')}</Notice>
        )}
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
                  assignment.ended,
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
        <PriceDialog assignment={assignment} initial={price} onClose={() => setPrice(undefined)} />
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
      {!editing && exact && <DialogText>{t('costBasis.replacesEntry')}</DialogText>}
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
  assignment,
  initial,
  onClose,
}: {
  assignment: ReceiptOnlyAssignment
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
      onSubmit={() => save.mutate({ id: assignment.id, validFrom, price: asPrice(price) })}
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
      {!initial.editing &&
        assignment.costBasis.householdPrices.some((each) => each.validFrom === validFrom) && (
          <DialogText>{t('costBasis.replacesEntry')}</DialogText>
        )}
    </FormDialog>
  )
}
