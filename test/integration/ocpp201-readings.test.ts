import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import { fakeHasura, recordedTables, withoutRegisterValues } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

/** The recorded OCPP 2.0.1 Transaction of the card without a name: 820.000 to 831.500 kWh. */
const ocpp201 = '3f1c2a50-0000-4000-8000-000000000001'

type Transaction = {
  id: string
  citrineosTransactionId: string
  stationName: string | null
  meterStartWh: number | null
  meterStopWh: number | null
  quantity: string | null
  condition: string
  hold: { reason: string; releasable: boolean } | null
}
type Group = { authorization: { id: string; tokenValue: string } | null }
type Invoice = {
  state: string
  lines: {
    meterStartWh: number
    meterStopWh: number
    quantity: string
    amountCents: number
  }[]
}

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

/** An application whose first sync has copied the given CitrineOS. */
async function synced(tables: ReturnType<typeof recordedTables>) {
  const t = await startTestApp({
    citrineos: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
  })
  t.provider.signInAs(erika)
  const browser = t.openBrowser()
  await browser.get('/auth/login')
  const api = apiOf(t.app, browser)
  await api.mutate('sync.run')
  const transaction = async () =>
    (await api.query<Transaction[]>('transactions.list')).find(
      (copy) => copy.citrineosTransactionId === ocpp201,
    ) as Transaction
  return { t, api, transaction }
}

describe('the finished Transaction of an OCPP 2.0.1 Station', () => {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === ocpp201) as {
    startTime: string
  }
  const day = dayOf(new Date(recorded.startTime), timeZone)
  let t: TestApp
  let api: Api
  let transaction: () => Promise<Transaction>

  beforeAll(async () => {
    ;({ t, api, transaction } = await synced(tables))
  })
  afterAll(() => t.stop())

  it('is copied with its start and end meter readings and has a quantity', async () => {
    expect(await transaction()).toMatchObject({
      stationName: 'SIM-201',
      meterStartWh: 820_000,
      meterStopWh: 831_500,
      quantity: '11.500',
      condition: 'unassigned',
      hold: null,
    })
  })

  it('is billed like one of an OCPP 1.6 Station: assigned, then on a Draft with its readings', async () => {
    await api.mutate('operator.save', operatorMasterData())
    await api.mutate('priceVersions.create', { validFrom: day, energyPrice: '0.45' })
    const customer = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
    })
    const card = (await api.query<Group[]>('transactions.unassigned')).find(
      (group) => group.authorization?.tokenValue === '04F6E5D4C3B2A1',
    )
    await api.mutate('assignments.create', {
      customerId: customer.id,
      authorizationId: card?.authorization?.id,
    })

    const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId: customer.id,
      period: { from: day, to: day },
    })

    // 11.5 kWh at 0.45 per kWh: 5.175, rounded commercially.
    expect(await api.query<Invoice>('invoices.get', { id: draft.id })).toMatchObject({
      lines: [
        { meterStartWh: 820_000, meterStopWh: 831_500, quantity: '11.500', amountCents: 518 },
      ],
    })
  })
})

describe('the Transaction of an OCPP 2.0.1 Station for which CitrineOS holds no register values', () => {
  let t: TestApp
  let api: Api
  let transaction: () => Promise<Transaction>

  beforeAll(async () => {
    ;({ t, api, transaction } = await synced(withoutRegisterValues(recordedTables('2.1.0'))))
  })
  afterAll(() => t.stop())

  it('is a Held Transaction without readings and without a quantity', async () => {
    expect(await transaction()).toMatchObject({
      meterStartWh: null,
      meterStopWh: null,
      quantity: null,
      condition: 'held',
      hold: { reason: 'readingMissing', releasable: false },
    })
  })

  it('cannot be released, only dismissed', async () => {
    const { id } = await transaction()

    expect(await refusalOf(api.mutate('transactions.release', { id }))).toBe(
      'transactionNotReleasable',
    )

    await api.mutate('transactions.dismiss', { id, reason: 'Keine Zählerstände' })

    expect(await transaction()).toMatchObject({ condition: 'dismissed' })
  })
})
