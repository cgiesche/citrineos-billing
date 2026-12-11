import type { BillingMode } from '../../shared/billing-mode.ts'
import { covers, type Day, type DayRange, priceVersionFor } from '../billing/rules.ts'

/**
 * The rules of the Discrepancy (spec section 5.9): what counts as a
 * difference between a line of an issued document and the current data, for
 * each of the three causes, and what a look at the current data does to the
 * Discrepancies already recorded. They need no database.
 */

/** The three causes that raise a Discrepancy; nothing else does. */
export const discrepancyCauses = ['sync', 'assignment', 'householdPrice'] as const

export type DiscrepancyCause = (typeof discrepancyCauses)[number]

/**
 * Where a Transaction belongs: to the Customer and the Billing Mode of the
 * Assignment that covers its start day, or nowhere, exempt or unassigned.
 */
export type Belonging =
  | { kind: 'unassigned' }
  | { kind: 'exempt' }
  | {
      kind: 'assigned'
      customerId: string
      billingMode: BillingMode
      /** Named where the document is a Charging Receipt, which covers one Assignment. */
      assignmentId?: string
    }

/**
 * The old or the new value of a Discrepancy: a copied field as text or
 * number (an instant in ISO 8601), a price per kWh in ten-thousandths of the
 * currency unit, or where the Transaction belongs. Absent where there is none.
 */
export type DiscrepancyValue = string | number | null | Belonging

export type Difference = { field: string; oldValue: DiscrepancyValue; newValue: DiscrepancyValue }

/**
 * The copied fields of a Transaction (spec section 2.8), as the copy holds
 * them or as CitrineOS holds them now. An instant is in ISO 8601; the
 * Authorization is named by its token.
 */
export type CopiedFields = {
  citrineosTransactionId: string
  citrineosStationId: number | null
  authorization: string | null
  rawToken: string | null
  startedAt: string
  endedAt: string | null
  meterStartWh: number | null
  meterStopWh: number | null
  citrineosTotalKwh: number | null
  stopReason: string | null
  stationName: string | null
  meterSerialNumber: string | null
  locationName: string | null
  locationStreet: string | null
  locationPostalCode: string | null
  locationCity: string | null
  locationCountry: string | null
}

export const copiedFields = [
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
] as const satisfies readonly (keyof CopiedFields)[]

/**
 * Cause 1: the copied fields in which CitrineOS no longer holds what the
 * copy of a Transaction on an issued document holds (spec section 3.4). Every
 * copied field is compared, without knowing which ones CitrineOS changes
 * (UA-3). The token of a Transaction without an Authorization is the one
 * exception: CitrineOS does not keep it for good, so its absence is no change.
 */
export function copiedFieldDifferences(copy: CopiedFields, current: CopiedFields): Difference[] {
  return copiedFields
    .filter((field) => copy[field] !== current[field])
    .filter((field) => !(field === 'rawToken' && current.rawToken === null))
    .map((field) => ({ field, oldValue: copy[field], newValue: current[field] }))
}

/** Where a Transaction of an Authorization that started on a day belongs as of now. */
export function belongingOn(
  assignments: readonly (DayRange & {
    id: string
    authorizationId: string
    customerId: string
    billingMode: BillingMode
  })[],
  exemptions: readonly (DayRange & { authorizationId: string })[],
  authorizationId: string | null,
  day: Day,
): Belonging {
  const assignment = assignments.find(
    (each) => each.authorizationId === authorizationId && covers(each, day),
  )
  if (assignment) {
    return {
      kind: 'assigned',
      assignmentId: assignment.id,
      customerId: assignment.customerId,
      billingMode: assignment.billingMode,
    }
  }
  const exempt = exemptions.some(
    (each) => each.authorizationId === authorizationId && covers(each, day),
  )
  return { kind: exempt ? 'exempt' : 'unassigned' }
}

/** The issued document a line is on, as far as it decides where its Transactions belong. */
export type DocumentBelonging =
  | { kind: 'invoice'; customerId: string }
  | { kind: 'chargingReceipt'; customerId: string; assignmentId: string }

/**
 * Cause 2: the Transaction would no longer belong to the document's Customer,
 * Assignment or Billing Mode. An Invoice is of one Customer under the
 * invoiced Billing Mode, whichever of the Customer's Assignments covers the
 * Transaction; a Charging Receipt is of one receipt-only Assignment.
 */
export function belongingDifference(
  document: DocumentBelonging,
  current: Belonging,
): Difference | undefined {
  if (document.kind === 'invoice') {
    if (
      current.kind === 'assigned' &&
      current.customerId === document.customerId &&
      current.billingMode === 'invoiced'
    )
      return undefined
    return {
      field: 'belonging',
      oldValue: { kind: 'assigned', customerId: document.customerId, billingMode: 'invoiced' },
      // An Invoice names no Assignment: neither does what is said about it.
      newValue:
        current.kind === 'assigned'
          ? { kind: 'assigned', customerId: current.customerId, billingMode: current.billingMode }
          : current,
    }
  }
  if (current.kind === 'assigned' && current.assignmentId === document.assignmentId)
    return undefined
  return {
    field: 'belonging',
    oldValue: {
      kind: 'assigned',
      assignmentId: document.assignmentId,
      customerId: document.customerId,
      billingMode: 'receiptOnly',
    },
    newValue: current,
  }
}

type HouseholdPrice = { validFrom: Day; priceE4: number }

/**
 * Cause 3: the household supplier price that covers the start day of a line
 * is no longer the one its Charging Receipt froze. Only a Charging Receipt
 * valued by the household supplier price can differ.
 */
export function householdPriceDifference(
  frozen: { method: string; householdPrices: readonly HouseholdPrice[] },
  current: readonly HouseholdPrice[],
  day: Day,
): Difference | undefined {
  if (frozen.method !== 'householdSupplierPrice') return undefined
  const oldValue = priceVersionFor(day, frozen.householdPrices)?.priceE4 ?? null
  const newValue = priceVersionFor(day, current)?.priceE4 ?? null
  return oldValue === newValue ? undefined : { field: 'householdPrice', oldValue, newValue }
}

/** What a Discrepancy is about: a line of an issued document, a cause and a field. */
export type DiscrepancyKey = { line: string; cause: DiscrepancyCause; field: string }

/** A Discrepancy that has not ended. */
export type Recorded = DiscrepancyKey & {
  id: string
  newValue: DiscrepancyValue
  acknowledged: boolean
}

export type Found = DiscrepancyKey & Difference

function canonical(value: DiscrepancyValue): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  return JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
}

const keyOf = ({ line, cause, field }: DiscrepancyKey) => JSON.stringify([line, cause, field])

/**
 * What a look at the current data does to the Discrepancies recorded for the
 * lines and causes that were looked at (spec section 5.9). A difference
 * nothing records raises one. One whose difference is gone ends: the data
 * returned to what the document says. A difference a User acknowledged raises
 * nothing while it stays the same; a later, different change raises a new
 * one. An open one follows the value while it moves.
 */
export function settle(
  recorded: readonly Recorded[],
  found: readonly Found[],
): { raise: Found[]; revise: { id: string; newValue: DiscrepancyValue }[]; end: string[] } {
  const differences = new Map(found.map((each) => [keyOf(each), each]))
  const raise: Found[] = []
  const revise: { id: string; newValue: DiscrepancyValue }[] = []
  const end: string[] = []

  for (const [key, rows] of Map.groupBy(recorded, keyOf)) {
    const difference = differences.get(key)
    differences.delete(key)
    if (!difference) {
      end.push(...rows.map((row) => row.id))
      continue
    }
    const now = canonical(difference.newValue)
    const open = rows.filter((row) => !row.acknowledged)
    if (rows.some((row) => row.acknowledged && canonical(row.newValue) === now)) {
      end.push(...open.map((row) => row.id))
    } else if (open.length === 0) {
      raise.push(difference)
    } else {
      for (const row of open) {
        if (canonical(row.newValue) !== now)
          revise.push({ id: row.id, newValue: difference.newValue })
      }
    }
  }
  raise.push(...differences.values())
  return { raise, revise, end }
}
