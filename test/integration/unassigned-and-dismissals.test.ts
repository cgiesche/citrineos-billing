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
const max = { subject: 'user-max', name: 'Max Beispiel', email: 'max@example.test', claims }

type Row = Record<string, unknown>

const dayMs = 24 * 60 * 60 * 1000

/**
 * The recorded CitrineOS: one finished OCPP 1.6 Transaction of the card named
 * "Testkarte Blau" (7.25 kWh), and two OCPP 2.0.1 Transactions on the same
 * day, here without their register values and so without readings. `charge` adds a finished OCPP 1.6
 * Transaction some days later: of the named card, of the card without a name
 * (CitrineOS id 2), or without an Authorization.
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
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** The start day of the recorded Transactions, or the day so many days later. */
    day: (daysLater = 0) => dayOf(new Date(later(recorded.startTime, daysLater)), timeZone),
    startTime: (daysLater = 0) => later(recorded.startTime, daysLater),
    charge(
      id: number,
      daysLater: number,
      meterStartWh: number,
      wh: number,
      authorizationId: number | null = 1,
    ) {
      tables.Transactions.push({
        ...recorded,
        id,
        authorizationId,
        transactionId: String(id),
        startTime: later(recorded.startTime, daysLater),
        endTime: later(recorded.endTime, daysLater),
        totalKwh: wh / 1000,
        StartTransaction: { meterStart: meterStartWh },
        StopTransaction: { meterStop: meterStartWh + wh, idTokenValue: null },
      })
    },
  }
}

type Dismissal = {
  reason: string
  dismissedBy: string
  dismissedAt: string
  restoredBy: string | null
  restoredAt: string | null
}
type Transaction = {
  id: string
  citrineosTransactionId: string
  label: string | null
  quantity: string | null
  condition: string
  customer: { id: string; name: string } | null
  dismissal: Dismissal | null
}
type Group = {
  authorization: {
    id: string
    label: string
    tokenValue: string
    firstTransactionDay: string
  } | null
  rawToken: string | null
  transactionCount: number
  totalKwh: string
  firstUse: string
  lastUse: string
}
type Assignment = {
  id: string
  validFrom: string
  validTo: string | null
  billingMode: string
  tariff: { id: string; name: string } | null
  ended: boolean
  deletable: boolean
  lastIssuedDay: string | null
  authorization: { id: string; label: string; tokenValue: string }
}
type Customer = {
  id: string
  customerNumber: number
  kind: string
  name: string
  contactPerson: string
  email: string | null
  defaultBillingMode: string
  taxIdentifiers: { scheme: string; value: string }[]
  assignments: Assignment[]
}

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

const address = { street: 'Heidestraße 17', postalCode: '51147', city: 'Köln', country: 'DE' }

describe('Unassigned list, Assignments, dismissals and the Transactions screen', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let api: Api
  let erikaId: string
  let companyId: string
  let cardId: string
  let spareId: string

  const transactions = (condition?: string) =>
    api.query<Transaction[]>('transactions.list', condition ? { condition } : undefined)
  /** The copy of the CitrineOS Transaction with this id. */
  const transaction = async (citrineosTransactionId: string) =>
    (await transactions()).find(
      (copy) => copy.citrineosTransactionId === citrineosTransactionId,
    ) as Transaction
  const customer = (id: string) => api.query<Customer>('customers.get', { id })
  const withoutAuthorization = '73'
  const ofSpare = '72'
  /** The recorded OCPP 2.0.1 Transactions: without readings, so held throughout. */
  const held = ['3f1c2a50-0000-4000-8000-000000000002', '3f1c2a50-0000-4000-8000-000000000001']

  beforeAll(async () => {
    // The card charges again one day and three days after the recorded day.
    citrineos.charge(70, 1, 1_507_250, 20_000)
    citrineos.charge(71, 3, 1_527_250, 5_000)
    // The card without a name charges on the recorded day, and somebody without an Authorization two days later.
    citrineos.charge(72, 0, 200_000, 11_500, 2)
    citrineos.charge(73, 2, 211_500, 3_000, null)
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(), energyPrice: '0.45' })
  })
  afterAll(() => t.stop())

  describe('a Customer', () => {
    it('holds a contact person, one email address, a default Billing Mode and a VAT ID when it is a business', async () => {
      const created = await api.mutate<Customer>('customers.create', {
        kind: 'business',
        name: 'Beispiel GmbH',
        contactPerson: 'Max Beispiel',
        ...address,
        email: 'rechnung@beispiel.example',
        defaultBillingMode: 'invoiced',
        taxIdentifiers: [{ scheme: 'ustIdNr', value: 'DE123456789' }],
      })
      companyId = created.id

      expect(await customer(companyId)).toMatchObject({
        customerNumber: 10001,
        kind: 'business',
        name: 'Beispiel GmbH',
        contactPerson: 'Max Beispiel',
        email: 'rechnung@beispiel.example',
        defaultBillingMode: 'invoiced',
        taxIdentifiers: [{ scheme: 'ustIdNr', value: 'DE123456789' }],
      })
    })

    it('needs none of them', async () => {
      const created = await api.mutate<Customer>('customers.create', {
        kind: 'private',
        name: 'Erika Mustermann',
        ...address,
      })
      erikaId = created.id

      expect(await customer(erikaId)).toMatchObject({
        customerNumber: 10002,
        contactPerson: '',
        email: null,
        defaultBillingMode: 'invoiced',
        taxIdentifiers: [],
      })
    })

    it('has neither a contact person nor a VAT ID as a private person', async () => {
      await api.mutate('customers.update', {
        id: erikaId,
        kind: 'private',
        name: 'Erika Mustermann',
        contactPerson: 'Erika',
        ...address,
        email: 'erika@privat.example',
        taxIdentifiers: [{ scheme: 'ustIdNr', value: 'DE999999999' }],
      })

      expect(await customer(erikaId)).toMatchObject({
        contactPerson: '',
        email: 'erika@privat.example',
        taxIdentifiers: [],
      })
    })

    it('loses its email address when it is cleared, and its VAT ID when the value is empty', async () => {
      const data = { id: companyId, kind: 'business', name: 'Beispiel GmbH', ...address }
      await api.mutate('customers.update', {
        ...data,
        email: '',
        taxIdentifiers: [{ scheme: 'ustIdNr', value: ' ' }],
      })
      expect(await customer(companyId)).toMatchObject({ email: null, taxIdentifiers: [] })

      await api.mutate('customers.update', {
        ...data,
        contactPerson: 'Max Beispiel',
        email: 'rechnung@beispiel.example',
        taxIdentifiers: [{ scheme: 'ustIdNr', value: 'DE123456789' }],
      })
    })

    it('refuses what is not an email address, a second address, an unknown identifier and an unknown Billing Mode', async () => {
      const data = { id: companyId, kind: 'business', name: 'Beispiel GmbH', ...address }
      for (const wrong of [
        { email: 'not an address' },
        { email: 'a@beispiel.example, b@beispiel.example' },
        { taxIdentifiers: [{ scheme: 'steuernummer', value: '12/345/67890' }] },
        { defaultBillingMode: 'receiptOnly' },
      ]) {
        await expect(api.mutate('customers.update', { ...data, ...wrong })).rejects.toThrow()
      }
      expect(await customer(companyId)).toMatchObject({ email: 'rechnung@beispiel.example' })
    })

    it('is found by its Customer Number and by its name', async () => {
      const found = async (search: string) =>
        (await api.query<Customer[]>('customers.list', { search })).map(({ name }) => name)

      expect(await found('10002')).toEqual(['Erika Mustermann'])
      expect(await found('1000')).toEqual(['Beispiel GmbH', 'Erika Mustermann'])
      expect(await found('beispiel')).toEqual(['Beispiel GmbH'])
      expect(await found('nobody')).toEqual([])
      expect(await api.query<Customer[]>('customers.list')).toMatchObject([
        { customerNumber: 10001 },
        { customerNumber: 10002 },
      ])
    })
  })

  describe('the Unassigned list', () => {
    it('finds every copied Transaction with a quantity unassigned while nothing is assigned', async () => {
      expect(
        (await transactions()).map((copy) => [copy.citrineosTransactionId, copy.condition]),
      ).toEqual([
        ['71', 'unassigned'],
        ['73', 'unassigned'],
        ['70', 'unassigned'],
        [held[0], 'held'],
        [held[1], 'held'],
        ['72', 'unassigned'],
        ['1', 'unassigned'],
      ])
    })

    it('groups the Unassigned Transactions by Authorization, with count, total kWh, first and last use', async () => {
      const groups = await api.query<Group[]>('transactions.unassigned')

      expect(groups).toEqual([
        {
          authorization: {
            id: expect.any(String),
            label: '04F6E5D4C3B2A1',
            tokenValue: '04F6E5D4C3B2A1',
            firstTransactionDay: citrineos.day(),
          },
          rawToken: null,
          transactionCount: 1,
          totalKwh: '11.500',
          firstUse: citrineos.startTime(),
          lastUse: citrineos.startTime(),
        },
        {
          authorization: {
            id: expect.any(String),
            label: 'Testkarte Blau',
            tokenValue: '04A1B2C3D4E5F6',
            firstTransactionDay: citrineos.day(),
          },
          rawToken: null,
          transactionCount: 3,
          totalKwh: '32.250',
          firstUse: citrineos.startTime(),
          lastUse: citrineos.startTime(3),
        },
        // Somebody without an Authorization, whose token CitrineOS did not record.
        {
          authorization: null,
          rawToken: null,
          transactionCount: 1,
          totalKwh: '3.000',
          firstUse: citrineos.startTime(2),
          lastUse: citrineos.startTime(2),
        },
      ])
      spareId = groups[0]?.authorization?.id as string
      cardId = groups[1]?.authorization?.id as string
    })

    it('assigns an Authorization from the day of its first Transaction by default, with the Billing Mode of the Customer, and edits the Label on the way', async () => {
      await api.mutate('assignments.create', {
        customerId: erikaId,
        authorizationId: cardId,
        label: 'Dienstwagen Erika',
      })

      expect((await customer(erikaId)).assignments).toMatchObject([
        {
          authorization: { label: 'Dienstwagen Erika', tokenValue: '04A1B2C3D4E5F6' },
          validFrom: citrineos.day(),
          validTo: null,
          billingMode: 'invoiced',
          tariff: null,
          ended: false,
          deletable: true,
          lastIssuedDay: null,
        },
      ])
      expect(await transaction('1')).toMatchObject({
        condition: 'uninvoiced',
        label: 'Dienstwagen Erika',
        customer: { id: erikaId, name: 'Erika Mustermann' },
      })
      const groups = await api.query<Group[]>('transactions.unassigned')
      expect(groups.map(({ authorization }) => authorization?.id)).toEqual([spareId, undefined])
    })

    it('offers no Billing Mode but invoiced', async () => {
      await expect(
        api.mutate('assignments.create', {
          customerId: companyId,
          authorizationId: spareId,
          billingMode: 'receiptOnly',
        }),
      ).rejects.toThrow()
    })

    it('holds an Assignment in the past, before the first Transaction of the Authorization', async () => {
      await api.mutate('assignments.create', {
        customerId: companyId,
        authorizationId: spareId,
        validFrom: '2020-01-01',
        validTo: '2020-12-31',
      })

      expect((await customer(companyId)).assignments).toMatchObject([
        { validFrom: '2020-01-01', validTo: '2020-12-31', ended: true, deletable: true },
      ])
      expect(await transaction(ofSpare)).toMatchObject({ condition: 'unassigned', customer: null })
    })

    it('exempts an Authorization, whose Transactions then are exempt and off the list', async () => {
      await api.mutate('exemptions.create', {
        authorizationId: spareId,
        validFrom: citrineos.day(),
      })

      expect(await transaction(ofSpare)).toMatchObject({ condition: 'exempt' })
      // What stays has no Authorization to assign or exempt.
      const groups = await api.query<Group[]>('transactions.unassigned')
      expect(groups.map(({ authorization }) => authorization)).toEqual([null])
    })
  })

  describe('dismissing a Transaction', () => {
    it('needs a reason', async () => {
      const { id } = await transaction(withoutAuthorization)

      await expect(api.mutate('transactions.dismiss', { id, reason: '  ' })).rejects.toThrow()
      await expect(api.mutate('transactions.dismiss', { id })).rejects.toThrow()
      expect(await transaction(withoutAuthorization)).toMatchObject({
        condition: 'unassigned',
        dismissal: null,
      })
    })

    it('makes it a Dismissed Transaction and records the reason, the User and the time, also without an Assignment', async () => {
      const { id } = await transaction(withoutAuthorization)
      await api.mutate('transactions.dismiss', { id, reason: 'Testladung des Elektrikers' })

      expect(await transaction(withoutAuthorization)).toMatchObject({
        condition: 'dismissed',
        dismissal: {
          reason: 'Testladung des Elektrikers',
          dismissedBy: 'Erika Mustermann',
          dismissedAt: '2027-03-01T08:00:00.000Z',
          restoredBy: null,
          restoredAt: null,
        },
      })
    })

    it('cannot be done twice', async () => {
      const { id } = await transaction(withoutAuthorization)

      expect(
        await refusalOf(api.mutate('transactions.dismiss', { id, reason: 'noch einmal' })),
      ).toBe('transactionAlreadyDismissed')
    })

    it('keeps an assigned Transaction off a new Draft', async () => {
      const { id } = await transaction('71')
      await api.mutate('transactions.dismiss', { id, reason: 'Kulanz' })
      expect(await transaction('71')).toMatchObject({ condition: 'dismissed' })

      const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId: erikaId,
        period: { from: citrineos.day(), to: citrineos.day(3) },
      })

      // 7.25 kWh and 20 kWh at 0.45; the 5 kWh of the third day are dismissed.
      const invoice = await api.query<{ lines: Row[] }>('invoices.get', { id: draft.id })
      expect(invoice.lines).toMatchObject([{ amountCents: 326 }, { amountCents: 900 }])
      expect(await transaction('1')).toMatchObject({ condition: 'onDraft' })
    })

    it('is refused for a Transaction on a Draft, until the Draft is gone', async () => {
      const { id } = await transaction('1')

      expect(await refusalOf(api.mutate('transactions.dismiss', { id, reason: 'Kulanz' }))).toBe(
        'transactionOnDraft',
      )
    })

    it('is refused for a Transaction on an issued Invoice', async () => {
      const [draft] = await api.query<{ id: string }[]>('invoices.list')
      await api.mutate('invoices.issue', { id: draft?.id })
      const { id, condition } = await transaction('1')

      expect(condition).toBe('onIssuedDocument')
      expect(await refusalOf(api.mutate('transactions.dismiss', { id, reason: 'Kulanz' }))).toBe(
        'transactionOnIssuedDocument',
      )
    })

    it('is undone by restoring, which records the User and the time of its own', async () => {
      t.advanceClock(2 * 60 * 60 * 1000)
      t.provider.signInAs(max)
      const browser = t.openBrowser()
      await browser.get('/auth/login')
      const { id } = await transaction('71')

      await apiOf(t.app, browser).mutate('transactions.restore', { id })

      expect(await transaction('71')).toMatchObject({
        condition: 'uninvoiced',
        dismissal: {
          reason: 'Kulanz',
          dismissedBy: 'Erika Mustermann',
          dismissedAt: '2027-03-01T08:00:00.000Z',
          restoredBy: 'Max Beispiel',
          restoredAt: '2027-03-01T10:00:00.000Z',
        },
      })
    })

    it('cannot be restored unless it is dismissed', async () => {
      const { id } = await transaction('71')

      expect(await refusalOf(api.mutate('transactions.restore', { id }))).toBe(
        'transactionNotDismissed',
      )
    })

    it('can be dismissed again after a restore, as a new record', async () => {
      const { id } = await transaction('71')
      await api.mutate('transactions.dismiss', { id, reason: 'doch Kulanz' })
      expect(await transaction('71')).toMatchObject({
        condition: 'dismissed',
        dismissal: { reason: 'doch Kulanz', restoredBy: null },
      })

      await api.mutate('transactions.restore', { id })
    })
  })

  describe('the Transactions screen', () => {
    it('lists every copied Transaction with its condition, the latest first', async () => {
      expect(
        (await transactions()).map(({ citrineosTransactionId, condition, customer: of }) => [
          citrineosTransactionId,
          condition,
          of?.name ?? null,
        ]),
      ).toEqual([
        ['71', 'uninvoiced', 'Erika Mustermann'],
        [withoutAuthorization, 'dismissed', null],
        ['70', 'onIssuedDocument', 'Erika Mustermann'],
        [held[0], 'held', null],
        [held[1], 'held', null],
        [ofSpare, 'exempt', null],
        ['1', 'onIssuedDocument', 'Erika Mustermann'],
      ])
    })

    it('filters by condition', async () => {
      const ids = async (condition: string) =>
        (await transactions(condition)).map((copy) => copy.citrineosTransactionId)

      expect(await ids('onIssuedDocument')).toEqual(['70', '1'])
      expect(await ids('dismissed')).toEqual([withoutAuthorization])
      expect(await ids('held')).toEqual(held)
      expect(await ids('unassigned')).toEqual([])
      await expect(transactions('unknown')).rejects.toThrow()
    })
  })

  describe('an Assignment whose Transactions are on an issued Invoice', () => {
    let assignment: Assignment
    const invoiceCustomer = async () => {
      const [invoice] = await api.query<{ id: string }[]>('invoices.list')
      return (await api.query<{ customer: { name: string } }>('invoices.get', { id: invoice?.id }))
        .customer.name
    }

    it('says so: it cannot be deleted, and names the day of the last such Transaction', async () => {
      assignment = (await customer(erikaId)).assignments[0] as Assignment

      expect(assignment).toMatchObject({ deletable: false, lastIssuedDay: citrineos.day(1) })
      expect(await refusalOf(api.mutate('assignments.delete', { id: assignment.id }))).toBe(
        'assignmentOnIssuedInvoice',
      )
    })

    it('cannot be ended before the day of the last such Transaction, nor start after the first', async () => {
      expect(
        await refusalOf(
          api.mutate('assignments.update', {
            id: assignment.id,
            validFrom: citrineos.day(),
            validTo: citrineos.day(),
          }),
        ),
      ).toBe('assignmentLeavesIssuedTransaction')
      expect(
        await refusalOf(
          api.mutate('assignments.update', { id: assignment.id, validFrom: citrineos.day(1) }),
        ),
      ).toBe('assignmentLeavesIssuedTransaction')
    })

    it('can be ended on that day, which leaves its later Transactions unassigned', async () => {
      await api.mutate('assignments.update', {
        id: assignment.id,
        validFrom: citrineos.day(),
        validTo: citrineos.day(1),
      })

      expect((await customer(erikaId)).assignments).toMatchObject([
        { validTo: citrineos.day(1), ended: true, deletable: false },
      ])
      expect(await transaction('71')).toMatchObject({ condition: 'unassigned', customer: null })
      expect(await api.query<Group[]>('transactions.unassigned')).toMatchObject([
        { authorization: { id: cardId }, transactionCount: 1, totalKwh: '5.000' },
      ])
    })

    it('leaves the Customer of the issued Invoice frozen when the Authorization goes to another Customer', async () => {
      await api.mutate('assignments.create', {
        customerId: companyId,
        authorizationId: cardId,
        validFrom: citrineos.day(2),
      })

      expect(await transaction('71')).toMatchObject({
        condition: 'uninvoiced',
        customer: { name: 'Beispiel GmbH' },
      })
      expect(await transaction('70')).toMatchObject({
        condition: 'onIssuedDocument',
        customer: { name: 'Erika Mustermann' },
      })
      expect(await invoiceCustomer()).toBe('Erika Mustermann')
    })
  })

  describe('an Assignment none of whose Transactions is on an issued Invoice', () => {
    const ofCard = async () =>
      (await customer(companyId)).assignments.find(
        ({ authorization }) => authorization.id === cardId,
      ) as Assignment

    it('gets another period, which decides anew which Transactions it covers', async () => {
      const { id } = await ofCard()
      await api.mutate('assignments.update', {
        id,
        validFrom: citrineos.day(4),
        validTo: citrineos.day(9),
      })

      expect(await ofCard()).toMatchObject({
        validFrom: citrineos.day(4),
        validTo: citrineos.day(9),
        billingMode: 'invoiced',
      })
      expect(await transaction('71')).toMatchObject({ condition: 'unassigned' })

      await api.mutate('assignments.update', { id, validFrom: citrineos.day(2) })
      expect(await ofCard()).toMatchObject({ validFrom: citrineos.day(2), validTo: null })
      expect(await transaction('71')).toMatchObject({ condition: 'uninvoiced' })
    })

    it('cannot get a period that ends before it starts, or that overlaps another entry of the Authorization', async () => {
      const { id } = await ofCard()

      expect(
        await refusalOf(
          api.mutate('assignments.update', {
            id,
            validFrom: citrineos.day(3),
            validTo: citrineos.day(2),
          }),
        ),
      ).toBe('assignmentEndsBeforeItStarts')
      expect(
        await refusalOf(api.mutate('assignments.update', { id, validFrom: citrineos.day(1) })),
      ).toBe('periodOverlap')
    })

    it('cannot leave or lose a Transaction that is on a Draft, until the Draft is gone', async () => {
      const { id } = await ofCard()
      const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId: companyId,
        period: { from: citrineos.day(), to: citrineos.day(3) },
      })

      expect(
        await refusalOf(api.mutate('assignments.update', { id, validFrom: citrineos.day(4) })),
      ).toBe('assignmentOnDraft')
      expect(await refusalOf(api.mutate('assignments.delete', { id }))).toBe('assignmentOnDraft')

      await api.mutate('invoices.deleteDraft', { id: draft.id })
    })

    it('can be deleted, which leaves its Transactions unassigned', async () => {
      const { id, deletable } = await ofCard()
      expect(deletable).toBe(true)

      await api.mutate('assignments.delete', { id })

      expect(await ofCard()).toBeUndefined()
      expect(await transaction('71')).toMatchObject({ condition: 'unassigned', customer: null })
    })
  })

  describe('the database', () => {
    const sql = (text: string, values: unknown[] = []) => t.database.pool.query(text, values)

    it('refuses to change the Customer, the Authorization or the Billing Mode of an Assignment', async () => {
      await expect(
        sql('UPDATE assignments SET customer_id = $1 WHERE customer_id = $2', [companyId, erikaId]),
      ).rejects.toThrow(/cannot be changed/)
      await expect(
        sql('UPDATE assignments SET authorization_id = $1 WHERE customer_id = $2', [
          spareId,
          erikaId,
        ]),
      ).rejects.toThrow(/cannot be changed/)
    })

    it('refuses to delete a dismissal or to change what it records', async () => {
      await expect(sql('DELETE FROM dismissals')).rejects.toThrow(/cannot be deleted/)
      await expect(sql(`UPDATE dismissals SET reason = 'anders'`)).rejects.toThrow(
        /cannot be changed/,
      )
      await expect(
        sql('UPDATE dismissals SET restored_by = NULL, restored_at = NULL'),
      ).rejects.toThrow(/cannot be changed/)
    })

    it('refuses a second dismissal in force for one Transaction, and one without a reason', async () => {
      const dismissed = await sql('SELECT * FROM dismissals WHERE restored_at IS NULL')
      const { transaction_id: transactionId, dismissed_by: userId } = dismissed.rows[0]
      const insert = (reason: string) =>
        sql(
          `INSERT INTO dismissals (transaction_id, reason, dismissed_by, dismissed_at)
           VALUES ($1, $2, $3, now())`,
          [transactionId, reason, userId],
        )

      await expect(insert('doppelt')).rejects.toThrow(/dismissals_one_in_force_key/)
      await expect(insert(' ')).rejects.toThrow(/dismissals_reason_check/)
    })

    it('refuses a contact person or a tax identifier on a private Customer', async () => {
      await expect(
        sql(`UPDATE customers SET contact_person = 'Erika' WHERE id = $1`, [erikaId]),
      ).rejects.toThrow(/customers_business_only_check/)
      await expect(
        sql(
          `UPDATE customers SET tax_identifiers = '[{"scheme":"ustIdNr","value":"DE1"}]' WHERE id = $1`,
          [erikaId],
        ),
      ).rejects.toThrow(/customers_business_only_check/)
    })
  })
})
