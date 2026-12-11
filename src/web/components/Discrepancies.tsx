import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'
import type { BillingMode } from '../../shared/billing-mode.ts'

/** The old or the new value of a Discrepancy, as the API hands it out. */
type Value =
  | string
  | number
  | null
  | { kind: 'unassigned' }
  | { kind: 'exempt' }
  | {
      kind: 'assigned'
      customerName: string
      customerNumber: number | null
      billingMode: BillingMode
    }

export type Discrepancy = {
  id: string
  cause: 'sync' | 'assignment' | 'householdPrice'
  field: string
  position: number | null
  oldValue: Value
  newValue: Value
  raisedAt: string
  acknowledgement: { by: string; at: string; note: string } | null
}

/** The fields the catalogue has a name for; any other is shown by its own name. */
const fields = [
  'citrineosTransactionId',
  'citrineosStationId',
  'authorization',
  'rawToken',
  'startedAt',
  'endedAt',
  'meterStartWh',
  'meterStopWh',
  'citrineosTotalKwh',
  'stopReason',
  'stationName',
  'meterSerialNumber',
  'locationName',
  'locationStreet',
  'locationPostalCode',
  'locationCity',
  'locationCountry',
  'belonging',
  'householdPrice',
] as const

const isNamed = (field: string): field is (typeof fields)[number] =>
  (fields as readonly string[]).includes(field)

/**
 * The badge of a document with open Discrepancies, wherever the document is
 * listed. A document without one has no badge.
 */
export function DiscrepancyBadge({ count }: { count: number }) {
  const { t } = useTranslation()
  if (count === 0) return null
  return (
    <span className="ml-2 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900">
      {t('discrepancies.badge', { count })}
    </span>
  )
}

/**
 * The Discrepancies of an issued document: each with what the document says
 * and what the data says now. An open one can be acknowledged, with an
 * optional note; an acknowledged one stays listed with who did it and when.
 * Nothing here changes the document (spec section 5.9).
 */
export function Discrepancies({ discrepancies }: { discrepancies: Discrepancy[] }) {
  const { t } = useTranslation()
  const format = useFormat()
  if (discrepancies.length === 0) return null

  const text = (field: string, value: Value) => {
    if (value === null || value === '') return t('discrepancies.noValue')
    if (typeof value === 'object') {
      if (value.kind !== 'assigned') return t(`discrepancies.belonging.${value.kind}`)
      return t('discrepancies.belonging.assigned', {
        customer: value.customerName,
        number: value.customerNumber ?? '–',
        billingMode: t(`assignments.billingModes.${value.billingMode}`),
      })
    }
    if (field === 'startedAt' || field === 'endedAt') return format.time(String(value))
    if (field === 'meterStartWh' || field === 'meterStopWh') return format.reading(Number(value))
    if (field === 'citrineosTotalKwh') return format.kwh(String(value))
    if (field === 'householdPrice') return format.price(String(Number(value) / 10_000))
    return String(value)
  }

  return (
    <Card title={t('discrepancies.title')} intro={t('discrepancies.intro')}>
      <ul className="space-y-4">
        {discrepancies.map((discrepancy) => (
          <li
            key={discrepancy.id}
            data-testid="discrepancy"
            className="rounded-md border p-3 text-sm"
          >
            <p className="font-medium">
              {discrepancy.position !== null &&
                `${t('discrepancies.line', { position: discrepancy.position })} · `}
              {isNamed(discrepancy.field)
                ? t(`discrepancies.fields.${discrepancy.field}`)
                : discrepancy.field}
            </p>
            <p className="mt-1 text-muted-foreground">
              {t(`discrepancies.causes.${discrepancy.cause}`)} ·{' '}
              {t('discrepancies.raisedAt', { time: format.time(discrepancy.raisedAt) })}
            </p>
            <dl className="mt-2 grid max-w-xl grid-cols-[auto_1fr] gap-x-6 gap-y-1">
              <dt className="text-muted-foreground">{t('discrepancies.oldValue')}</dt>
              <dd>{text(discrepancy.field, discrepancy.oldValue)}</dd>
              <dt className="text-muted-foreground">{t('discrepancies.newValue')}</dt>
              <dd>{text(discrepancy.field, discrepancy.newValue)}</dd>
            </dl>
            {discrepancy.acknowledgement ? (
              <p className="mt-2">
                {t('discrepancies.acknowledged', {
                  name: discrepancy.acknowledgement.by,
                  time: format.time(discrepancy.acknowledgement.at),
                })}
                {discrepancy.acknowledgement.note && ` ${discrepancy.acknowledgement.note}`}
              </p>
            ) : (
              <Acknowledge id={discrepancy.id} />
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** "Checked, the document stands": an optional note, and the User and the time are recorded. */
function Acknowledge({ id }: { id: string }) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const [note, setNote] = useState('')
  const acknowledge = useMutation(api.discrepancies.acknowledge.mutationOptions())
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        acknowledge.mutate({ id, note })
      }}
    >
      <Field label={t('discrepancies.note')} className="min-w-56 flex-1">
        {(fieldId) => (
          <Input
            id={fieldId}
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
      <Button type="submit" variant="outline" disabled={acknowledge.isPending}>
        {t('discrepancies.acknowledge')}
      </Button>
      {acknowledge.isError && (
        <div className="w-full">
          <Notice tone="error">{failureText(acknowledge.error)}</Notice>
        </div>
      )}
    </form>
  )
}
