import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { type CitrineosReader, citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, apiOf } from '../support/api.ts'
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
 * A CitrineOS that holds the recorded OCPP 1.6 Transaction of the card named
 * "Testkarte Blau" (7.25 kWh) and nothing else of the recorded ones. `charge`
 * adds a finished Transaction of one of the two recorded cards some days
 * later and returns its row. `down` makes every read fail, as an unreachable
 * CitrineOS would.
 */
function testCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row & {
    startTime: string
    endTime: string
  }
  tables.Transactions.splice(0, tables.Transactions.length, recorded)
  const later = (time: string, days: number) =>
    new Date(new Date(time).getTime() + days * dayMs).toISOString()
  const adapter = citrineosAdapter(fakeHasura('2.1.0', tables).transport)
  const state = { down: false }
  const unlessDown =
    <T>(read: () => Promise<T>) =>
    () =>
      state.down ? Promise.reject(new Error('CitrineOS does not answer')) : read()
  const reader: CitrineosReader = {
    missingFromSchema: unlessDown(() => adapter.missingFromSchema()),
    read: unlessDown(() => adapter.read()),
  }
  return {
    reader,
    state,
    /** The start day of the recorded Transaction, or the day so many days later. */
    day: (daysLater = 0) => dayOf(new Date(later(recorded.startTime, daysLater)), timeZone),
    charge(id: number, card: 1 | 2, daysLater: number, wh: number) {
      const meterStartWh = id * 100_000
      const row: Row = {
        ...recorded,
        id,
        authorizationId: card,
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

type Draft = {
  id: string
  state: string
  number: string | null
  customerId: string
  period: { from: string; to: string }
  lines: { amountCents: number | null }[]
  issueBlockedBy: string[]
}
type Summary = { id: string; state: string; customerId: string }
type PreCheck = { items: Record<string, unknown>[]; drafts: number }

describe('the Invoicing run', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let api: Api
  let anna: string
  let bert: string
  let bertsCard: { id: string; tokenValue: string }
  /** Bert's Transaction of day 3, as CitrineOS holds it. */
  let bertsSecond: Row

  const period = () => ({ from: citrineos.day(0), to: citrineos.day(10) })
  const preCheck = (of = period()) => api.query<PreCheck>('invoicingRun.preCheck', { period: of })
  const createDrafts = (of = period()) =>
    api.mutate<{ created: number; refused: number }>('invoicingRun.createDrafts', { period: of })
  const drafts = async () =>
    (await api.query<Summary[]>('invoices.list')).filter((invoice) => invoice.state === 'draft')
  const draftOf = async (customerId: string) => {
    const summary = (await drafts()).find((draft) => draft.customerId === customerId)
    if (!summary) throw new Error('the Customer has no Draft')
    return api.query<Draft>('invoices.get', { id: summary.id })
  }
  const customer = (name: string) =>
    api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name,
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
    })

  beforeAll(async () => {
    // Anna's card: the recorded Transaction on day 0, 20 kWh on day 1, and on
    // day 4 a Transaction whose total contradicts its readings.
    citrineos.charge(90, 1, 1, 20_000)
    citrineos.charge(94, 1, 4, 8_000).totalKwh = 99
    // Bert's card: 3 kWh on day 1, before it is his, then 5 and 10 kWh.
    citrineos.charge(93, 2, 1, 3_000)
    citrineos.charge(91, 2, 2, 5_000)
    bertsSecond = citrineos.charge(92, 2, 3, 10_000)

    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    // No price on day 0: the recorded Transaction has no Price Version.
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(1), energyPrice: '0.45' })
    anna = (await customer('Anna Beispiel')).id
    bert = (await customer('Bert Beispiel')).id
    const cards =
      await api.query<{ id: string; label: string; tokenValue: string }[]>('authorizations.list')
    const annasCard = cards.find((card) => card.label === 'Testkarte Blau')
    bertsCard = cards.find((card) => card.label !== 'Testkarte Blau') as typeof bertsCard
    await api.mutate('assignments.create', {
      customerId: anna,
      authorizationId: annasCard?.id,
      validFrom: citrineos.day(0),
    })
    await api.mutate('assignments.create', {
      customerId: bert,
      authorizationId: bertsCard.id,
      validFrom: citrineos.day(2),
    })
  })
  afterAll(() => t.stop())

  describe('its sync', () => {
    it('copies what CitrineOS holds before anything else', async () => {
      citrineos.charge(95, 1, 5, 2_000)

      expect(await api.mutate('invoicingRun.sync')).toEqual({ outcome: 'done' })

      const copies = await api.query<{ citrineosTransactionId: string }[]>('transactions.list')
      expect(copies.map((copy) => copy.citrineosTransactionId)).toContain('95')
    })

    it('says that it failed instead of refusing, and the run goes on without it', async () => {
      citrineos.state.down = true
      try {
        expect(await api.mutate('invoicingRun.sync')).toEqual({ outcome: 'failed' })

        // The pre-check and the Drafts work on the copy there is.
        expect((await preCheck()).drafts).toBe(2)
      } finally {
        citrineos.state.down = false
      }
    })
  })

  describe('its pre-check', () => {
    it('lists what should be fixed first, and how many Drafts the period gives', async () => {
      expect(await preCheck()).toEqual({
        items: [
          { kind: 'unassigned', transactions: 1 },
          { kind: 'held', transactions: 1 },
          { kind: 'noPriceVersion', transactions: 1 },
          {
            kind: 'bareTokenLabel',
            authorizations: [{ id: bertsCard.id, tokenValue: bertsCard.tokenValue }],
          },
          { kind: 'noIban', drafts: 2 },
          {
            kind: 'meteringStatement',
            stations: [{ name: 'SIM-16', meteringStatement: 'notStated' }],
          },
        ],
        drafts: 2,
      })
    })

    it('looks at the Transactions of the period only', async () => {
      // Day 1 alone: Anna's 20 kWh and the Unassigned Transaction of Bert's card.
      expect(await preCheck({ from: citrineos.day(1), to: citrineos.day(1) })).toEqual({
        items: [
          { kind: 'unassigned', transactions: 1 },
          { kind: 'noIban', drafts: 1 },
          {
            kind: 'meteringStatement',
            stations: [{ name: 'SIM-16', meteringStatement: 'notStated' }],
          },
        ],
        drafts: 1,
      })
    })

    it('is empty for a period without Transactions', async () => {
      expect(await preCheck({ from: '2020-01-01', to: '2020-01-31' })).toEqual({
        items: [],
        drafts: 0,
      })
    })

    it('drops an item once it is fixed', async () => {
      await api.mutate('operator.save', operatorMasterData({ iban: 'DE89370400440532013000' }))
      await api.mutate('authorizations.setLabel', { id: bertsCard.id, label: 'Karte Bert' })

      const kinds = (await preCheck()).items.map((item) => item.kind)

      expect(kinds).toEqual(['unassigned', 'held', 'noPriceVersion', 'meteringStatement'])
    })
  })

  describe('"Create Drafts for a period"', () => {
    it('creates nothing for a period without Uninvoiced Transactions', async () => {
      expect(await createDrafts({ from: '2020-01-01', to: '2020-01-31' })).toEqual({
        created: 0,
        refused: 0,
      })
      expect(await drafts()).toEqual([])
    })

    it('creates one Draft per Customer with Uninvoiced Transactions, whatever the pre-check lists', async () => {
      expect(await createDrafts()).toEqual({ created: 2, refused: 0 })

      expect(await drafts()).toHaveLength(2)
      // Anna: 20 and 2 kWh at 0.45; the held one and the one without a price stay off.
      expect(await draftOf(anna)).toMatchObject({
        period: period(),
        lines: [{ amountCents: 900 }, { amountCents: 90 }],
      })
      // Bert: 5 and 10 kWh; the Transaction before his Assignment is not his.
      expect(await draftOf(bert)).toMatchObject({
        period: period(),
        lines: [{ amountCents: 225 }, { amountCents: 450 }],
      })
    })

    it('gives no Customer a second Draft for the same period', async () => {
      expect((await preCheck()).drafts).toBe(0)
      expect(await createDrafts()).toEqual({ created: 0, refused: 0 })
      expect(await drafts()).toHaveLength(2)
    })
  })

  describe('"Issue all"', () => {
    it('issues every Draft without missing data and skips one with a blocked line', async () => {
      // CitrineOS now reports a total that contradicts the readings of Bert's second Transaction.
      bertsSecond.totalKwh = 99
      await api.mutate('sync.run')
      const [annas, berts] = [await draftOf(anna), await draftOf(bert)]
      expect(berts.issueBlockedBy).toEqual(['lineWithoutAmount'])

      expect(await api.mutate('invoicingRun.issueAll')).toEqual({
        issued: [annas.id],
        skipped: [berts.id],
      })

      expect(await api.query<Draft>('invoices.get', { id: annas.id })).toMatchObject({
        state: 'issued',
        number: expect.stringMatching(/\d/),
      })
      expect(await api.query<Draft>('invoices.get', { id: berts.id })).toMatchObject({
        state: 'draft',
        number: null,
        issueBlockedBy: ['lineWithoutAmount'],
      })
    })

    it('issues the skipped Draft once the cause is fixed', async () => {
      bertsSecond.totalKwh = 10
      await api.mutate('sync.run')
      const berts = await draftOf(bert)

      expect(await api.mutate('invoicingRun.issueAll')).toEqual({ issued: [berts.id], skipped: [] })

      expect(await drafts()).toEqual([])
    })

    it('does nothing where there is no Draft', async () => {
      expect(await api.mutate('invoicingRun.issueAll')).toEqual({ issued: [], skipped: [] })
    })
  })

  describe('over a day on which the Tax Regime switches', () => {
    /** Days 6 to 10: Bert charges on day 6 and on day 8, Anna on day 8 only. */
    const late = () => ({ from: citrineos.day(6), to: citrineos.day(10) })

    it('says in the pre-check which Customers get two Drafts, with the switch day', async () => {
      citrineos.charge(96, 2, 6, 4_000)
      citrineos.charge(97, 2, 8, 6_000)
      citrineos.charge(98, 1, 8, 2_000)
      await api.mutate('sync.run')
      await api.mutate('taxRegime.set', {
        validFrom: citrineos.day(7),
        taxRegime: 'kleinunternehmer',
      })

      expect(await preCheck(late())).toEqual({
        items: [
          {
            kind: 'meteringStatement',
            stations: [{ name: 'SIM-16', meteringStatement: 'notStated' }],
          },
          {
            kind: 'taxRegimeSwitch',
            switchDays: [citrineos.day(7)],
            customers: [{ id: bert, name: 'Bert Beispiel' }],
          },
        ],
        drafts: 3,
      })
    })

    it('creates one Draft on either side of the switch day, each with the period cut there', async () => {
      expect(await createDrafts(late())).toEqual({ created: 3, refused: 0 })

      const created = await Promise.all(
        (await drafts()).map((draft) => api.query<Draft>('invoices.get', { id: draft.id })),
      )
      const of = (customerId: string) =>
        created
          .filter((draft) => draft.customerId === customerId)
          .map((draft) => [draft.period, draft.lines.map((line) => line.amountCents)])
          .sort(([a], [b]) =>
            (a as Draft['period']).from.localeCompare((b as Draft['period']).from),
          )
      // 4 kWh before the switch, 6 kWh after it, at 0.45.
      expect(of(bert)).toEqual([
        [{ from: citrineos.day(6), to: citrineos.day(6) }, [180]],
        [{ from: citrineos.day(7), to: citrineos.day(10) }, [270]],
      ])
      expect(of(anna)).toEqual([[{ from: citrineos.day(7), to: citrineos.day(10) }, [90]]])
    })

    it('creates nothing when the run is started again', async () => {
      expect((await preCheck(late())).drafts).toBe(0)
      expect(await createDrafts(late())).toEqual({ created: 0, refused: 0 })
    })
  })

  it('still creates a Draft for one Customer with a free Billing Period', async () => {
    // The recorded Transaction gets a price after all.
    await api.mutate('priceVersions.create', {
      tariffId: (await api.query<{ id: string }[]>('tariffs.list'))[0]?.id,
      validFrom: citrineos.day(0),
      energyPrice: '0.40',
    })

    const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId: anna,
      period: { from: citrineos.day(0), to: citrineos.day(0) },
    })

    // 7.25 kWh at 0.40.
    expect(await api.query<Draft>('invoices.get', { id })).toMatchObject({
      customerId: anna,
      lines: [{ amountCents: 290 }],
    })
  })
})
