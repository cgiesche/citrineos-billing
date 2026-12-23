import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Dialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { useFormat, useToday } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'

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
  authorization: { label: string }
  costBasis: CostBasisView
}

/**
 * The Cost Basis of a receipt-only Assignment: its methods by the day their
 * validity starts, the household supplier's dated prices, and the vehicle
 * and the employer. Changing the method of a year that has begun warns.
 */
export function CostBasisDialog({
  assignment,
  onClose,
}: {
  assignment: ReceiptOnlyAssignment
  onClose: () => void
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const { methods, nameOf } = useCostBasisMethods()
  const { costBasis } = assignment

  const [methodFrom, setMethodFrom] = useState(assignment.validFrom)
  const [method, setMethod] = useState(costBasis.methods[0]?.method ?? '')
  const setMethodOf = useMutation(api.assignments.setCostBasisMethod.mutationOptions())
  const removeChange = useMutation(api.assignments.removeCostBasisChange.mutationOptions())

  const [priceFrom, setPriceFrom] = useState('')
  const [price, setPrice] = useState('')
  const setPriceOf = useMutation(
    api.assignments.setHouseholdPrice.mutationOptions({
      onSuccess: () => {
        setPriceFrom('')
        setPrice('')
      },
    }),
  )
  const removePrice = useMutation(api.assignments.removeHouseholdPrice.mutationOptions())
  const deletion = useDeletion()

  const [details, setDetails] = useState({
    vehicleReference: assignment.vehicleReference,
    employerName: assignment.employerName,
    employerAddress: assignment.employerAddress,
  })
  const setDetailsOf = useMutation(api.assignments.setReceiptDetails.mutationOptions())

  const pending = setMethodOf.isPending || setPriceOf.isPending || setDetailsOf.isPending

  const today = useToday()
  /** The method in force on the day the form names, as things are. */
  const inForce = costBasis.methods.findLast((each) => each.validFrom <= methodFrom)
  const exact = costBasis.methods.find((each) => each.validFrom === methodFrom)
  /** The change takes effect in a year that has begun (spec section 14.3). */
  const withinYear =
    inForce !== undefined &&
    inForce.method !== method &&
    (exact ? exact.begun : methodFrom <= today)
  const usesHouseholdPrice =
    costBasis.methods.some((each) => each.method === 'householdSupplierPrice') ||
    costBasis.householdPrices.length > 0

  return (
    <Dialog
      title={t('costBasis.dialogTitle', { label: assignment.authorization.label })}
      onClose={onClose}
    >
      <DataTable
        level={3}
        title={t('costBasis.methodsTitle')}
        empty={t('common.none')}
        columns={[{ label: t('costBasis.validFrom') }, { label: t('costBasis.method') }]}
        rows={costBasis.methods.map((entry) => ({
          key: entry.validFrom,
          cells: [
            entry.fromStart
              ? t('costBasis.fromStart', { day: format.day(entry.validFrom) })
              : format.day(entry.validFrom),
            nameOf(entry.method),
          ],
          menu: {
            of: format.day(entry.validFrom),
            items: [
              {
                label: t('common.edit'),
                disabled: pending,
                onSelect: () => {
                  setMethodFrom(entry.validFrom)
                  setMethod(entry.method)
                },
              },
              ...(entry.fromStart
                ? []
                : [
                    {
                      label: t('common.delete'),
                      destructive: true,
                      disabled: pending,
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
                  ]),
            ],
          },
        }))}
      />
      <form
        className="mb-6 grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          setMethodOf.mutate({ id: assignment.id, validFrom: methodFrom, method })
        }}
      >
        <Field label={t('costBasis.validFrom')} hint={t('costBasis.methodStartHint')}>
          {(id) => (
            <Input
              id={id}
              type="date"
              required
              min={assignment.validFrom}
              value={methodFrom}
              onChange={(event) => setMethodFrom(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('costBasis.method')}>
          {(id) => (
            <Select
              id={id}
              required
              value={method}
              onChange={(event) => setMethod(event.target.value)}
            >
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
        <div className="sm:col-span-2">
          <Button type="submit" variant="outline" disabled={pending}>
            {t('costBasis.setMethod')}
          </Button>
        </div>
        {setMethodOf.error && (
          <div className="sm:col-span-2">
            <Notice tone="error">{failureText(setMethodOf.error)}</Notice>
          </div>
        )}
      </form>

      {usesHouseholdPrice && (
        <>
          <DataTable
            level={3}
            title={t('costBasis.householdPrices')}
            intro={t('costBasis.householdPriceHint')}
            empty={t('costBasis.noHouseholdPrice')}
            columns={[
              { label: t('costBasis.validFrom') },
              { label: t('costBasis.householdPrice'), align: 'right' },
            ]}
            rows={costBasis.householdPrices.map((entry) => ({
              key: entry.validFrom,
              cells: [format.day(entry.validFrom), format.price(entry.price)],
              menu: {
                of: format.day(entry.validFrom),
                items: [
                  {
                    label: t('common.edit'),
                    disabled: pending,
                    onSelect: () => {
                      setPriceFrom(entry.validFrom)
                      setPrice(String(Number(entry.price)))
                    },
                  },
                  {
                    label: t('common.delete'),
                    destructive: true,
                    disabled: pending,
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
          <form
            className="mb-6 grid gap-4 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault()
              setPriceOf.mutate({ id: assignment.id, validFrom: priceFrom, price: asPrice(price) })
            }}
          >
            <Field label={t('costBasis.validFrom')}>
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  required
                  value={priceFrom}
                  onChange={(event) => setPriceFrom(event.target.value)}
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
                  onChange={(event) => setPrice(event.target.value)}
                />
              )}
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" variant="outline" disabled={pending}>
                {t('costBasis.setPrice')}
              </Button>
            </div>
            {setPriceOf.error && (
              <div className="sm:col-span-2">
                <Notice tone="error">{failureText(setPriceOf.error)}</Notice>
              </div>
            )}
          </form>
        </>
      )}

      <h3 className="mb-3 border-t pt-4 text-base font-semibold tracking-tight">
        {t('costBasis.detailsTitle')}
      </h3>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          setDetailsOf.mutate({ id: assignment.id, ...details })
        }}
      >
        <ReceiptDetailFields value={details} onChange={setDetails} />
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" variant="outline" disabled={pending}>
            {t('common.save')}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('costBasis.close')}
          </Button>
        </div>
        {setDetailsOf.isSuccess && (
          <div className="sm:col-span-2">
            <Notice tone="success">{t('common.saved')}</Notice>
          </div>
        )}
        {setDetailsOf.error && (
          <div className="sm:col-span-2">
            <Notice tone="error">{failureText(setDetailsOf.error)}</Notice>
          </div>
        )}
      </form>
      {deletion.dialog}
    </Dialog>
  )
}
