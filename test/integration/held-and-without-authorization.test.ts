import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import { fakeHasura, recordedTables, withoutRegisterValues } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'

const claims = { [accessClaim.name]: [accessClaim.value] }
const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims,
}

type Row = Record<string, unknown>

const dayMs = 24 * 60 * 60 * 1000

/** The recorded OCPP 2.0.1 Transaction started with a token unknown to CitrineOS. */
const recordedWithoutAuthorization = '3f1c2a50-0000-4000-8000-000000000002'

/**
 * The recorded CitrineOS: one finished OCPP 1.6 Transaction of the card named
 * "Testkarte Blau" (7.25 kWh), and two OCPP 2.0.1 Transactions, here without
 * their register values and so without readings, one of them started with a
 * token unknown to CitrineOS.
 * `charge` adds a finished OCPP 1.6 Transaction of the card some days later
 * and returns its row, which a test changes as CitrineOS would.
 */
function testCitrineos() {
  const tables = withoutRegisterValues(recordedTables('2.1.0'))
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row & {
    startTime: string
    endTime: string
  }
  const later = (time: string, days: number) =>
    new Date(new Date(time).getTime() + days * dayMs).toISOString()
  return {
    tables,
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    day: (daysLater = 0) => dayOf(new Date(later(recorded.startTime, daysLater)), timeZone),
    startTime: (daysLater = 0) => later(recorded.startTime, daysLater),
    charge(
      id: number,
      daysLater: number,
      readings: { start: number | null; stop: number | null; totalKwh: number },
      token: { authorizationId: number | null; rawToken?: string | null } = { authorizationId: 1 },
    ) {
      const row: Row = {
        ...recorded,
        id,
        authorizationId: token.authorizationId,
        transactionId: String(id),
        startTime: later(recorded.startTime, daysLater),
        endTime: later(recorded.endTime, daysLater),
        totalKwh: readings.totalKwh,
        StartTransaction: readings.start === null ? null : { meterStart: readings.start },
        StopTransaction:
          readings.stop === null
            ? null
            : { meterStop: readings.stop, idTokenValue: token.rawToken ?? null },
      }
      tables.Transactions.push(row)
      return row
    },
  }
}

type Hold = {
  reason: string
  releasable: boolean
  release: { releasedBy: string; releasedAt: string } | null
}
type Transaction = {
  id: string
  citrineosTransactionId: string
  label: string | null
  rawToken: string | null
  quantity: string | null
  condition: string
  hold: Hold | null
}
type Group = {
  authorization: { id: string; label: string } | null
  rawToken: string | null
  transactionCount: number
  totalKwh: string
  firstUse: string
  lastUse: string
}

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

describe('Held Transactions, zero quantity and Transactions without an Authorization', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let api: Api
  let customerId: string
  let contradicting: Row
  let corrected: Row

  const transactions = (condition?: string) =>
    api.query<Transaction[]>('transactions.list', condition ? { condition } : undefined)
  const transaction = async (citrineosTransactionId: string) =>
    (await transactions()).find(
      (copy) => copy.citrineosTransactionId === citrineosTransactionId,
    ) as Transaction
  const release = async (citrineosTransactionId: string) =>
    api.mutate('transactions.release', { id: (await transaction(citrineosTransactionId)).id })
  /** Creates a Draft over all days of the test and answers the kWh of its lines; it does not stay. */
  const draftedQuantities = async () => {
    const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId,
      period: { from: citrineos.day(), to: citrineos.day(20) },
    })
    const invoice = await api.query<{ lines: { quantity: string }[] }>('invoices.get', {
      id: draft.id,
    })
    await api.mutate('invoices.deleteDraft', { id: draft.id })
    return invoice.lines.map((line) => line.quantity)
  }

  beforeAll(async () => {
    // The readings say 8 kWh, CitrineOS's total 9.5 kWh.
    contradicting = citrineos.charge(80, 1, { start: 2_000_000, stop: 2_008_000, totalKwh: 9.5 })
    // The same, until CitrineOS corrects its total.
    corrected = citrineos.charge(81, 2, { start: 2_008_000, stop: 2_011_000, totalKwh: 4 })
    citrineos.charge(82, 3, { start: 2_011_000, stop: null, totalKwh: 2 })
    citrineos.charge(83, 4, { start: 2_013_000, stop: 2_012_000, totalKwh: 0 })
    // Plugged in and out again: nothing charged.
    citrineos.charge(84, 5, { start: 2_013_000, stop: 2_013_000, totalKwh: 0 })
    // Started with tokens CitrineOS does not know: twice the same, once another, once none on record.
    const unknown = (rawToken: string | null) => ({ authorizationId: null, rawToken })
    citrineos.charge(90, 6, { start: 500_000, stop: 504_000, totalKwh: 4 }, unknown('CAFE0001'))
    citrineos.charge(91, 8, { start: 504_000, stop: 505_500, totalKwh: 1.5 }, unknown('CAFE0001'))
    citrineos.charge(92, 7, { start: 505_500, stop: 507_500, totalKwh: 2 }, unknown('BEEF0002'))
    citrineos.charge(93, 7, { start: 507_500, stop: 508_500, totalKwh: 1 }, unknown(null))

    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(), energyPrice: '0.45' })
    const customer = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
    })
    customerId = customer.id
    const card = (await api.query<Group[]>('transactions.unassigned')).find(
      (group) => group.authorization?.label === 'Testkarte Blau',
    )
    await api.mutate('assignments.create', { customerId, authorizationId: card?.authorization?.id })
  })
  afterAll(() => t.stop())

  describe('a Held Transaction', () => {
    it('is one whose reading is missing, whose readings run backwards or contradict the total, and says which', async () => {
      const held = await transactions('held')

      expect(
        Object.fromEntries(held.map((copy) => [copy.citrineosTransactionId, copy.hold])),
      ).toMatchObject({
        '80': { reason: 'totalContradicts', releasable: true, release: null },
        '81': { reason: 'totalContradicts', releasable: true, release: null },
        '82': { reason: 'readingMissing', releasable: false, release: null },
        '83': { reason: 'readingsBackwards', releasable: false, release: null },
      })
      expect(held.every((copy) => copy.quantity === null)).toBe(true)
    })

    it('says nothing about a hold on a Transaction with consistent readings', async () => {
      expect(await transaction('1')).toMatchObject({ condition: 'uninvoiced', hold: null })
    })

    it('reaches no new Draft', async () => {
      // Only the recorded 7.25 kWh: the held ones and the one without a quantity are left out.
      expect(await draftedQuantities()).toEqual(['7.250'])
    })

    it('cannot be released while a reading is missing or the readings run backwards', async () => {
      expect(await refusalOf(release('82'))).toBe('transactionNotReleasable')
      expect(await refusalOf(release('83'))).toBe('transactionNotReleasable')
      expect(await transaction('82')).toMatchObject({ condition: 'held' })
    })

    it('can be dismissed', async () => {
      const { id } = await transaction('83')

      await api.mutate('transactions.dismiss', { id, reason: 'Zähler getauscht' })

      expect(await transaction('83')).toMatchObject({
        condition: 'dismissed',
        hold: { reason: 'readingsBackwards' },
      })
    })

    it('leaves the state by itself when a later sync brings consistent data', async () => {
      corrected.totalKwh = 3

      await api.mutate('sync.run')

      expect(await transaction('81')).toMatchObject({
        condition: 'uninvoiced',
        quantity: '3.000',
        hold: null,
      })
    })
  })

  describe('releasing a Held Transaction', () => {
    it('accepts the reading difference as the quantity and records the User and the time', async () => {
      t.advanceClock(60_000)

      await release('80')

      expect(await transaction('80')).toEqual(
        expect.objectContaining({
          condition: 'uninvoiced',
          quantity: '8.000',
          hold: {
            reason: 'totalContradicts',
            releasable: false,
            release: { releasedBy: 'Erika Mustermann', releasedAt: '2027-03-01T08:01:00.000Z' },
          },
        }),
      )
    })

    it('lets it reach a new Draft with that quantity', async () => {
      expect(await draftedQuantities()).toEqual(['7.250', '8.000', '3.000'])
    })

    it('cannot be done twice, nor for a Transaction that is not held', async () => {
      expect(await refusalOf(release('80'))).toBe('transactionNotHeld')
      expect(await refusalOf(release('1'))).toBe('transactionNotHeld')
      expect(
        await refusalOf(
          api.mutate('transactions.release', { id: '00000000-0000-4000-8000-000000000000' }),
        ),
      ).toBe('notFound')
    })

    it('stays in force through a sync that brings the same readings', async () => {
      await api.mutate('sync.run')

      expect(await transaction('80')).toMatchObject({ condition: 'uninvoiced', quantity: '8.000' })
    })

    it('no longer counts once a sync brings other readings, which no User has accepted', async () => {
      contradicting.StopTransaction = { meterStop: 2_008_500, idTokenValue: null }

      await api.mutate('sync.run')

      expect(await transaction('80')).toMatchObject({
        condition: 'held',
        quantity: null,
        hold: { reason: 'totalContradicts', releasable: true, release: null },
      })
    })

    it('can be done again for the new readings, as a new record', async () => {
      t.advanceClock(60_000)

      await release('80')

      expect(await transaction('80')).toMatchObject({
        quantity: '8.500',
        hold: { release: { releasedAt: '2027-03-01T08:02:00.000Z' } },
      })
      const records = await t.database.pool.query('SELECT * FROM releases ORDER BY released_at')
      expect(records.rows).toMatchObject([
        { meter_start_wh: 2_000_000, meter_stop_wh: 2_008_000 },
        { meter_start_wh: 2_000_000, meter_stop_wh: 2_008_500 },
      ])
    })

    it('is refused for a Transaction on an issued Invoice', async () => {
      const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId,
        period: { from: citrineos.day(), to: citrineos.day() },
      })
      await api.mutate('invoices.issue', { id: draft.id })

      expect(await refusalOf(release('1'))).toBe('transactionOnIssuedDocument')
    })

    it('leaves a record the database lets nobody change or delete', async () => {
      const sql = (text: string) => t.database.pool.query(text)

      await expect(sql('DELETE FROM releases')).rejects.toThrow(/cannot be deleted/)
      await expect(sql('UPDATE releases SET meter_stop_wh = 1')).rejects.toThrow(
        /cannot be changed/,
      )
    })
  })

  describe('a Transaction with 0 kWh', () => {
    it('is shown as zero quantity and offers nothing to release', async () => {
      expect(await transaction('84')).toMatchObject({
        condition: 'zeroQuantity',
        quantity: '0.000',
        hold: null,
      })
      expect(await refusalOf(release('84'))).toBe('transactionNotHeld')
    })

    it('produces no line', async () => {
      // Day 5 is covered by the Assignment and has a price; nothing of it is drafted.
      const draft = api.mutate('invoices.createDraft', {
        customerId,
        period: { from: citrineos.day(5), to: citrineos.day(5) },
      })

      expect(await refusalOf(draft)).toBe('noTransactionsForDraft')
    })
  })

  describe('a Transaction without an Authorization', () => {
    it('is copied with the raw token CitrineOS recorded, the one of its log of OCPP messages included', async () => {
      expect(await transaction(recordedWithoutAuthorization)).toMatchObject({
        label: null,
        rawToken: 'DEADBEEF000001',
        // CitrineOS holds no register values for it here.
        condition: 'held',
      })
      expect(await transaction('90')).toMatchObject({
        label: null,
        rawToken: 'CAFE0001',
        condition: 'unassigned',
      })
    })

    it('keeps its raw token when the log of CitrineOS no longer holds it', async () => {
      citrineos.tables.OCPPMessages.length = 0

      await api.mutate('sync.run')

      expect(await transaction(recordedWithoutAuthorization)).toMatchObject({
        rawToken: 'DEADBEEF000001',
      })
    })

    it('is on the Unassigned list grouped by raw token value, the ones without a token last', async () => {
      const groups = await api.query<Group[]>('transactions.unassigned')

      expect(groups).toEqual([
        {
          authorization: null,
          rawToken: 'BEEF0002',
          transactionCount: 1,
          totalKwh: '2.000',
          firstUse: citrineos.startTime(7),
          lastUse: citrineos.startTime(7),
        },
        {
          authorization: null,
          rawToken: 'CAFE0001',
          transactionCount: 2,
          totalKwh: '5.500',
          firstUse: citrineos.startTime(6),
          lastUse: citrineos.startTime(8),
        },
        {
          authorization: null,
          rawToken: null,
          transactionCount: 1,
          totalKwh: '1.000',
          firstUse: citrineos.startTime(7),
          lastUse: citrineos.startTime(7),
        },
      ])
    })

    it('can only be dismissed: all Unassigned Transactions of a raw token at once, with one reason', async () => {
      t.advanceClock(60_000)

      await api.mutate('transactions.dismissWithoutAuthorization', {
        rawToken: 'CAFE0001',
        reason: 'Karte nicht angelegt',
      })

      for (const id of ['90', '91']) {
        expect(await transaction(id)).toMatchObject({
          condition: 'dismissed',
          dismissal: { reason: 'Karte nicht angelegt', dismissedBy: 'Erika Mustermann' },
        })
      }
      expect(await transaction('92')).toMatchObject({ condition: 'unassigned' })
      const groups = await api.query<Group[]>('transactions.unassigned')
      expect(groups.map((group) => group.rawToken)).toEqual(['BEEF0002', null])
    })

    it('is dismissed the same way when it has no raw token, and needs a reason', async () => {
      expect(
        await refusalOf(
          api.mutate('transactions.dismissWithoutAuthorization', { rawToken: null, reason: ' ' }),
        ),
      ).not.toBe('')
      await api.mutate('transactions.dismissWithoutAuthorization', {
        rawToken: null,
        reason: 'unbekannt',
      })

      expect(await transaction('93')).toMatchObject({ condition: 'dismissed' })
      // The held one without an Authorization is not unassigned, and stays as it is.
      expect(await transaction(recordedWithoutAuthorization)).toMatchObject({ condition: 'held' })
    })

    it('refuses to dismiss a group that holds no Unassigned Transaction', async () => {
      expect(
        await refusalOf(
          api.mutate('transactions.dismissWithoutAuthorization', {
            rawToken: 'CAFE0001',
            reason: 'noch einmal',
          }),
        ),
      ).toBe('notFound')
    })

    it('cannot be assigned or exempted: both need an Authorization', async () => {
      const { id } = await transaction('92')

      await expect(
        api.mutate('assignments.create', { customerId, authorizationId: id }),
      ).rejects.toThrow()
    })
  })
})
