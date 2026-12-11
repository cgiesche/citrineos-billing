import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * The recorded CitrineOS with its OCPP 1.6 Transaction moved to 11 December
 * 2026 (7.250 kWh) and one more of the same Authorization on 20 December 2026
 * (20 kWh), whose row a test changes as CitrineOS might.
 */
function winterCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  const december: Row = {
    ...recorded,
    id: 70,
    transactionId: '70',
    startTime: '2026-12-20T10:00:00.000Z',
    endTime: '2026-12-20T12:00:00.000Z',
    totalKwh: 20,
    StartTransaction: { meterStart: 1_507_250 },
    StopTransaction: { meterStop: 1_527_250, idTokenValue: null },
  }
  tables.Transactions.push(december)
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** CitrineOS holds another end reading and total for the Transaction of 20 December. */
    correct(kwh: number) {
      december.totalKwh = kwh
      december.StopTransaction = { meterStop: 1_507_250 + kwh * 1000, idTokenValue: null }
    },
  }
}

type Discrepancy = { cause: string; field: string; oldValue: unknown; newValue: unknown }
type Document = {
  state: string
  lines: { transactionId: string }[]
  discrepancies: Discrepancy[]
}
type Copy = {
  id: string
  citrineosTransactionId: string
  meterStopWh: number
  condition: string
}

const december = { from: '2026-12-01', to: '2026-12-31' }

/** The app on 20 January 2027 with the winter CitrineOS synced and the Operator set up. */
async function start(citrineos: ReturnType<typeof winterCitrineos>) {
  const t = await startTestApp({
    citrineos: citrineos.reader,
    startAt: new Date('2027-01-20T08:00:00Z'),
  })
  t.provider.signInAs(erika)
  const browser = t.openBrowser()
  await browser.get('/auth/login')
  const api = apiOf(t.app, browser)
  await api.mutate('sync.run')
  await api.mutate('operator.save', operatorMasterData())
  const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
  const cardId = authorizations.find((each) => each.label === 'Testkarte Blau')?.id as string
  return { t, api, cardId }
}

/**
 * Holds rows of a table from a connection of its own, so that an act of a
 * User that needs them stops where it is until `release`.
 */
async function hold(t: TestApp, table: 'number_ranges' | 'users') {
  const side = await t.database.pool.connect()
  await side.query('BEGIN')
  await side.query(`SELECT 1 FROM ${table} FOR UPDATE`)
  return {
    async release() {
      await side.query('COMMIT')
      side.release()
    },
  }
}

/** Waits until so many acts wait for a lock another one holds. */
async function waiting(t: TestApp, acts: number) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const { rows } = await t.database.pool.query(
      'SELECT count(DISTINCT pid)::int AS waiting FROM pg_locks WHERE NOT granted',
    )
    if (rows[0].waiting >= acts) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error(`${acts} acts never waited for a lock`)
}

describe('an Issue of an Invoice while a sync runs', () => {
  const citrineos = winterCitrineos()
  let t: TestApp
  let api: Api
  let customerId: string
  let invoiceId: string

  const copy = async () =>
    (await api.query<Copy[]>('transactions.list')).find(
      (each) => each.citrineosTransactionId === '70',
    ) as Copy

  beforeAll(async () => {
    let cardId: string
    ;({ t, api, cardId } = await start(citrineos))
    ;({ id: customerId } = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
    }))
    await api.mutate('assignments.create', {
      customerId,
      authorizationId: cardId,
      validFrom: '2026-11-01',
    })
    await api.mutate('priceVersions.create', { validFrom: '2026-11-01', energyPrice: '0.5' })
    ;({ id: invoiceId } = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId,
      period: december,
    }))
  })

  afterAll(() => t.stop())

  it('never deadlocks a Draft refresh with the dismissal of a Transaction the refresh pulls in', async () => {
    const { id: transactionId } = await copy()
    await api.mutate('invoices.removeLine', { id: invoiceId, transactionId })

    // The dismissal stops before it names its User, holding the Transaction.
    const users = await hold(t, 'users')
    const dismissing = api.mutate('transactions.dismiss', { id: transactionId, reason: 'Kulanz' })
    await waiting(t, 1)
    const refreshing = api.mutate<{ added: number }>('invoices.refresh', { id: invoiceId })
    await waiting(t, 2)
    await users.release()

    await dismissing
    expect(await refreshing).toEqual({ added: 0 })
    expect(await copy()).toMatchObject({ condition: 'dismissed' })

    await api.mutate('transactions.restore', { id: transactionId })
    expect(await api.mutate('invoices.refresh', { id: invoiceId })).toEqual({ added: 1 })
  })

  it('freezes what the sync has not changed yet, and the sync then records the Discrepancy', async () => {
    // The Issue stops where it takes its number, after it has read its lines.
    const numbers = await hold(t, 'number_ranges')
    const issuing = api.mutate('invoices.issue', { id: invoiceId })
    await waiting(t, 1)
    citrineos.correct(21)
    const syncing = api.mutate('sync.run')
    await waiting(t, 2)
    await numbers.release()
    await Promise.all([issuing, syncing])

    const invoice = await api.query<Document>('invoices.get', { id: invoiceId })
    expect(invoice.state).toBe('issued')
    expect(invoice.discrepancies).toContainEqual(
      expect.objectContaining({
        cause: 'sync',
        field: 'meterStopWh',
        oldValue: 1_527_250,
        newValue: 1_528_250,
      }),
    )
    // The copy stays as the Invoice has it.
    expect(await copy()).toMatchObject({ meterStopWh: 1_527_250 })
  })
})

describe('an Issue of a Charging Receipt while a sync runs', () => {
  const citrineos = winterCitrineos()
  let t: TestApp
  let api: Api
  let receiptId: string

  const copy = async () =>
    (await api.query<Copy[]>('transactions.list')).find(
      (each) => each.citrineosTransactionId === '70',
    ) as Copy

  beforeAll(async () => {
    let cardId: string
    ;({ t, api, cardId } = await start(citrineos))
    const { id: customerId } = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
      defaultBillingMode: 'receiptOnly',
    })
    const { id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId,
      authorizationId: cardId,
      validFrom: '2026-11-01',
      costBasis: { method: 'householdSupplierPrice', householdPrice: '0.3000' },
      vehicleReference: 'K-EM 1234 E',
    })
    const { ids } = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
      assignmentId,
      period: december,
    })
    receiptId = ids[0] as string
  })

  afterAll(() => t.stop())

  it('never deadlocks a Draft refresh with the dismissal of a Transaction the refresh pulls in', async () => {
    const { id: transactionId } = await copy()
    await api.mutate('chargingReceipts.removeLine', { id: receiptId, transactionId })

    const users = await hold(t, 'users')
    const dismissing = api.mutate('transactions.dismiss', { id: transactionId, reason: 'Kulanz' })
    await waiting(t, 1)
    const refreshing = api.mutate<{ added: number }>('chargingReceipts.refresh', {
      id: receiptId,
    })
    await waiting(t, 2)
    await users.release()

    await dismissing
    expect(await refreshing).toEqual({ added: 0 })

    await api.mutate('transactions.restore', { id: transactionId })
    expect(await api.mutate('chargingReceipts.refresh', { id: receiptId })).toEqual({ added: 1 })
  })

  it('freezes what the sync has not changed yet, and the sync then records the Discrepancy', async () => {
    const numbers = await hold(t, 'number_ranges')
    const issuing = api.mutate('chargingReceipts.issue', { id: receiptId })
    await waiting(t, 1)
    citrineos.correct(21)
    const syncing = api.mutate('sync.run')
    await waiting(t, 2)
    await numbers.release()
    await Promise.all([issuing, syncing])

    const receipt = await api.query<Document>('chargingReceipts.get', { id: receiptId })
    expect(receipt.state).toBe('issued')
    expect(receipt.discrepancies).toContainEqual(
      expect.objectContaining({ cause: 'sync', field: 'meterStopWh', newValue: 1_528_250 }),
    )
    expect(await copy()).toMatchObject({ meterStopWh: 1_527_250 })
  })
})
