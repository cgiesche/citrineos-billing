import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

const dayMs = 24 * 60 * 60 * 1000

/**
 * The recorded CitrineOS: one finished OCPP 1.6 Transaction of the card named
 * "Testkarte Blau" (7.25 kWh). `charge` adds a finished OCPP 1.6 Transaction
 * of that card some days later and returns its row, which a test changes as
 * CitrineOS would.
 */
function testCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row & {
    startTime: string
    endTime: string
  }
  const later = (time: string, days: number) =>
    new Date(new Date(time).getTime() + days * dayMs).toISOString()
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** The start day of the recorded Transaction, or the day so many days later. */
    day: (daysLater = 0) => dayOf(new Date(later(recorded.startTime, daysLater)), timeZone),
    charge(id: number, daysLater: number, meterStartWh: number, wh: number) {
      const row: Row = {
        ...recorded,
        id,
        authorizationId: 1,
        transactionId: String(id),
        startTime: later(recorded.startTime, daysLater),
        endTime: later(recorded.endTime, daysLater),
        totalKwh: wh / 1000,
        StartTransaction: { meterStart: meterStartWh },
        StopTransaction: { meterStop: meterStartWh + wh, idTokenValue: null },
      }
      tables.Transactions.push(row)
      return row
    },
  }
}

type Line = {
  transactionId: string
  quantity: string | null
  amountCents: number | null
  blockedBy: { reason: string; hold?: string } | null
}
type Draft = {
  id: string
  state: string
  issuedBy: string | null
  lines: Line[]
  totals: { grossCents: number }
  issueBlockedBy: string[]
  refreshable: number
}
type Summary = { id: string; state: string; blockedLine: boolean; totalGrossCents: number }
type Transaction = { id: string; citrineosTransactionId: string; condition: string }

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

describe('a Draft before Issue', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let api: Api
  let customerId: string
  let cardId: string
  let assignmentId: string
  let priceVersionId: string
  /** The rows of the Transactions of days 1 to 3, as CitrineOS holds them. */
  let second: Row
  let third: Row

  /** The copy of the CitrineOS Transaction with this id. */
  const transaction = async (citrineosTransactionId: string) =>
    (await api.query<Transaction[]>('transactions.list')).find(
      (copy) => copy.citrineosTransactionId === citrineosTransactionId,
    ) as Transaction
  const draftOf = (id: string) => api.query<Draft>('invoices.get', { id })
  /** A Draft of the Customer for the recorded day and so many days after it. */
  const createDraft = async (fromDay: number, toDay: number) =>
    (
      await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId,
        period: { from: citrineos.day(fromDay), to: citrineos.day(toDay) },
      })
    ).id
  const amounts = async (id: string) => (await draftOf(id)).lines.map((line) => line.amountCents)
  const drafts = async () =>
    (await api.query<Summary[]>('invoices.list')).filter((invoice) => invoice.state === 'draft')
  const deleteDraft = (id: string) => api.mutate('invoices.deleteDraft', { id })
  const removeLine = async (id: string, citrineosTransactionId: string) =>
    api.mutate<{ draftDeleted: boolean }>('invoices.removeLine', {
      id,
      transactionId: (await transaction(citrineosTransactionId)).id,
    })
  const refresh = (id: string) => api.mutate<{ added: number }>('invoices.refresh', { id })
  const dismiss = async (citrineosTransactionId: string) =>
    api.mutate('transactions.dismiss', {
      id: (await transaction(citrineosTransactionId)).id,
      reason: 'Kulanz',
    })
  const restore = async (citrineosTransactionId: string) =>
    api.mutate('transactions.restore', { id: (await transaction(citrineosTransactionId)).id })

  beforeAll(async () => {
    // The card charges again on each of the three days after the recorded one.
    citrineos.charge(90, 1, 1_507_250, 20_000)
    second = citrineos.charge(91, 2, 1_527_250, 5_000)
    third = citrineos.charge(92, 3, 1_532_250, 10_000)
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(), energyPrice: '0.45' })
    const [tariff] = await api.query<{ id: string }[]>('tariffs.list')
    const { priceVersions } = await api.query<{ priceVersions: { id: string }[] }>('tariffs.get', {
      id: tariff?.id,
    })
    priceVersionId = priceVersions[0]?.id ?? ''
    const customer = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
    })
    customerId = customer.id
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    cardId = (authorizations.find((a) => a.label === 'Testkarte Blau') as { id: string }).id
    const assignment = await api.mutate<{ id: string }>('assignments.create', {
      customerId,
      authorizationId: cardId,
      validFrom: citrineos.day(),
    })
    assignmentId = assignment.id
  })
  afterAll(() => t.stop())

  // 7.25, 20, 5 and 10 kWh at 0.45.
  const all = [326, 900, 225, 450]

  describe('its set of Transactions', () => {
    let id: string

    it('is fixed at creation: a Transaction a later sync brings is not on it', async () => {
      id = await createDraft(0, 10)
      expect(await amounts(id)).toEqual(all)
      expect((await draftOf(id)).refreshable).toBe(0)

      // 4 kWh on the fourth day after the recorded one.
      citrineos.charge(93, 4, 1_542_250, 4_000)
      await api.mutate('sync.run')

      expect(await amounts(id)).toEqual(all)
    })

    it('shows that Uninvoiced Transactions of its period exist, and refresh pulls them in', async () => {
      expect((await draftOf(id)).refreshable).toBe(1)

      expect(await refresh(id)).toEqual({ added: 1 })

      expect(await amounts(id)).toEqual([...all, 180])
      expect((await draftOf(id)).refreshable).toBe(0)
      expect(await transaction('93')).toMatchObject({ condition: 'onDraft' })
    })

    it('loses a Transaction a User removes, which is an Uninvoiced Transaction again', async () => {
      expect(await removeLine(id, '91')).toEqual({ draftDeleted: false })

      expect(await amounts(id)).toEqual([326, 900, 450, 180])
      expect(await transaction('91')).toMatchObject({ condition: 'uninvoiced' })
      expect((await draftOf(id)).refreshable).toBe(1)
    })

    it('gets a removed Transaction back on refresh', async () => {
      await refresh(id)

      expect(await amounts(id)).toEqual([...all, 180])
    })

    it('does not get a removed Transaction back while it is dismissed', async () => {
      await removeLine(id, '91')
      await dismiss('91')

      expect((await draftOf(id)).refreshable).toBe(0)
      expect(await refresh(id)).toEqual({ added: 0 })
      expect(await amounts(id)).toEqual([326, 900, 450, 180])

      await restore('91')
      await refresh(id)
      expect(await amounts(id)).toEqual([...all, 180])
    })

    it('names no User', async () => {
      expect(await draftOf(id)).toMatchObject({ state: 'draft', issuedBy: null })
    })

    it('refuses to remove a Transaction that is not on it', async () => {
      const { id: transactionId } = await transaction('91')
      await removeLine(id, '91')

      expect(await refusalOf(api.mutate('invoices.removeLine', { id, transactionId }))).toBe(
        'notFound',
      )
      await deleteDraft(id)
    })
  })

  describe('the acts of a User', () => {
    let id: string

    it('take a dismissed Transaction off the Draft at once, without a warning', async () => {
      id = await createDraft(0, 10)

      await dismiss('90')

      expect(await amounts(id)).toEqual([326, 225, 450, 180])
      expect(await transaction('90')).toMatchObject({ condition: 'dismissed' })
    })

    it('bring the line back on refresh only once the dismissal is undone', async () => {
      await refresh(id)
      expect(await amounts(id)).toEqual([326, 225, 450, 180])

      await restore('90')
      // Restoring alone puts nothing on a Draft.
      expect(await amounts(id)).toEqual([326, 225, 450, 180])
      await refresh(id)
      expect(await amounts(id)).toEqual([...all, 180])
    })

    it('take the Transactions off that an Assignment change leaves', async () => {
      // The Assignment ends with the second day after the recorded one.
      await api.mutate('assignments.update', {
        id: assignmentId,
        validFrom: citrineos.day(),
        validTo: citrineos.day(2),
      })

      expect(await amounts(id)).toEqual([326, 900, 225])
      expect(await transaction('92')).toMatchObject({ condition: 'unassigned' })
    })

    it('keep a Transaction off whose start day an Exemption covers, until the Exemption is gone', async () => {
      const exemption = await api.mutate<{ id: string }>('exemptions.create', {
        authorizationId: cardId,
        validFrom: citrineos.day(3),
        validTo: citrineos.day(3),
      })
      const following = await api.mutate<{ id: string }>('assignments.create', {
        customerId,
        authorizationId: cardId,
        validFrom: citrineos.day(4),
      })

      // The fourth day is assigned again, the third is exempt.
      await refresh(id)
      expect(await amounts(id)).toEqual([326, 900, 225, 180])

      await api.mutate('exemptions.delete', { id: exemption.id })
      await api.mutate('assignments.delete', { id: following.id })
      // Deleting the Assignment took the fourth day away again.
      expect(await amounts(id)).toEqual([326, 900, 225])
      await api.mutate('assignments.update', { id: assignmentId, validFrom: citrineos.day() })
      await refresh(id)
      expect(await amounts(id)).toEqual([...all, 180])
      await deleteDraft(id)
    })
  })

  describe('what happens to a Transaction', () => {
    let id: string

    it('blocks its line when a sync makes it a Held Transaction: no amount, the reason shown', async () => {
      id = await createDraft(0, 10)
      // CitrineOS now reports a total that contradicts the readings of 10 kWh.
      third.totalKwh = 14

      await api.mutate('sync.run')

      const draft = await draftOf(id)
      expect(draft.lines.map((line) => line.amountCents)).toEqual([326, 900, 225, null, 180])
      expect(draft.lines[3]).toMatchObject({
        quantity: null,
        blockedBy: { reason: 'held', hold: 'totalContradicts' },
      })
      expect(draft.lines[0]).toMatchObject({ blockedBy: null })
      expect(draft.totals.grossCents).toBe(326 + 900 + 225 + 180)
      expect(await transaction('92')).toMatchObject({ condition: 'onDraft' })
    })

    it('keeps the Draft from Issue, and marks it where Drafts are listed', async () => {
      expect((await draftOf(id)).issueBlockedBy).toEqual(['lineWithoutAmount'])
      expect(await refusalOf(api.mutate('invoices.issue', { id }))).toBe('issueBlocked')
      expect(await drafts()).toMatchObject([{ id, blockedLine: true }])
    })

    it('unblocks the line by itself when a later sync brings consistent data', async () => {
      third.totalKwh = 10

      await api.mutate('sync.run')

      const draft = await draftOf(id)
      expect(draft.lines.map((line) => line.amountCents)).toEqual([...all, 180])
      expect(draft.issueBlockedBy).toEqual([])
      expect(await drafts()).toMatchObject([{ id, blockedLine: false }])
    })

    it('unblocks the line when a User releases the Transaction', async () => {
      third.totalKwh = 14
      await api.mutate('sync.run')
      expect((await draftOf(id)).issueBlockedBy).toEqual(['lineWithoutAmount'])

      await api.mutate('transactions.release', { id: (await transaction('92')).id })

      expect(await amounts(id)).toEqual([...all, 180])
      expect((await draftOf(id)).issueBlockedBy).toEqual([])
    })

    it('blocks the line of a Transaction that loses its price', async () => {
      // The only Price Version now starts after the recorded day.
      await api.mutate('priceVersions.update', {
        id: priceVersionId,
        validFrom: citrineos.day(1),
        energyPrice: '0.45',
      })

      const draft = await draftOf(id)
      expect(draft.lines.map((line) => line.amountCents)).toEqual([null, 900, 225, 450, 180])
      expect(draft.lines[0]).toMatchObject({ quantity: null, blockedBy: { reason: 'noPrice' } })
      expect(draft.issueBlockedBy).toEqual(['lineWithoutAmount'])
    })

    it('lets the Draft be issued once a User removes the blocked line by hand', async () => {
      expect(await removeLine(id, '1')).toEqual({ draftDeleted: false })

      expect((await draftOf(id)).issueBlockedBy).toEqual([])
      // The removed Transaction has no price: refresh does not pick it up.
      expect((await draftOf(id)).refreshable).toBe(0)
      expect(await refresh(id)).toEqual({ added: 0 })
      await deleteDraft(id)
      await api.mutate('priceVersions.update', {
        id: priceVersionId,
        validFrom: citrineos.day(),
        energyPrice: '0.45',
      })
    })

    it('takes its line off when a sync drops its quantity to zero', async () => {
      id = await createDraft(0, 10)
      const stop = second.StopTransaction
      const start = second.StartTransaction as { meterStart: number }
      second.StopTransaction = { meterStop: start.meterStart, idTokenValue: null }
      second.totalKwh = 0

      await api.mutate('sync.run')

      expect(await amounts(id)).toEqual([326, 900, 450, 180])
      expect(await transaction('91')).toMatchObject({ condition: 'zeroQuantity' })

      second.StopTransaction = stop
      second.totalKwh = 5
      await api.mutate('sync.run')
      await deleteDraft(id)
    })
  })

  describe('a Draft that loses its last line', () => {
    /** A Draft that holds the recorded Transaction and nothing else. */
    const single = () => createDraft(0, 0)
    const gone = async (id: string) => {
      expect(await refusalOf(draftOf(id))).toBe('notFound')
      expect(await drafts()).toEqual([])
    }

    it('is deleted at once when a User removes the line', async () => {
      const id = await single()

      expect(await removeLine(id, '1')).toEqual({ draftDeleted: true })

      await gone(id)
    })

    it('is deleted at once when a User dismisses the Transaction', async () => {
      const id = await single()

      await dismiss('1')

      await gone(id)
      await restore('1')
    })

    it('stays while it holds a blocked line and nothing else', async () => {
      const id = await single()
      await api.mutate('priceVersions.update', {
        id: priceVersionId,
        validFrom: citrineos.day(1),
        energyPrice: '0.45',
      })

      expect(await draftOf(id)).toMatchObject({
        lines: [{ amountCents: null, blockedBy: { reason: 'noPrice' } }],
        totals: { grossCents: 0 },
      })
      expect(await drafts()).toMatchObject([{ id, blockedLine: true }])

      await api.mutate('priceVersions.update', {
        id: priceVersionId,
        validFrom: citrineos.day(),
        energyPrice: '0.45',
      })
      expect(await amounts(id)).toEqual([326])
      await deleteDraft(id)
    })

    it('is deleted at once when a sync drops the quantity of its Transaction to zero', async () => {
      const id = await createDraft(2, 2)
      const start = second.StartTransaction as { meterStart: number }
      second.StopTransaction = { meterStop: start.meterStart, idTokenValue: null }
      second.totalKwh = 0

      await api.mutate('sync.run')

      await gone(id)
    })

    it('is deleted at once when its Assignment is deleted', async () => {
      const id = await single()

      await api.mutate('assignments.delete', { id: assignmentId })

      await gone(id)
      expect(await transaction('1')).toMatchObject({ condition: 'unassigned' })
    })
  })
})
