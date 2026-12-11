import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * The recorded CitrineOS, whose Authorizations a test renames or deletes, and
 * which gets a second finished Transaction of the named card a day after the
 * recorded one.
 */
function testCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row & {
    startTime: string
    endTime: string
  }
  const dayLater = (time: string) =>
    new Date(new Date(time).getTime() + 24 * 60 * 60 * 1000).toISOString()
  const card = tables.Authorizations.find((row) => row.idToken === '04A1B2C3D4E5F6') as Row
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** The start day of the recorded Transaction; it changes with every capture. */
    startDay: dayOf(new Date(recorded.startTime), timeZone),
    nextDay: dayOf(new Date(dayLater(recorded.startTime)), timeZone),
    renameCard(name: string) {
      card.additionalInfo = [{ type: 'name', additionalIdToken: name }]
    },
    deleteCard() {
      tables.Authorizations.splice(tables.Authorizations.indexOf(card), 1)
    },
    chargeAgain() {
      tables.Transactions.push({
        ...recorded,
        id: 70,
        transactionId: '70',
        startTime: dayLater(recorded.startTime),
        endTime: dayLater(recorded.endTime),
        totalKwh: 20,
        StartTransaction: { meterStart: 1_507_250 },
        StopTransaction: { meterStop: 1_527_250, idTokenValue: null },
      })
    },
  }
}

type Entry = {
  kind: 'assignment' | 'exemption'
  id: string
  validFrom: string
  validTo: string | null
  customerName: string | null
}
type Authorization = {
  id: string
  label: string
  operatorLabel: string | null
  citrineosName: string | null
  tokenValue: string
  status: string | null
  current: Entry | null
}
type Invoice = { id: string; state: string; lines: { label: string; amountCents: number }[] }

/** What the API said when it refused, with the entry a period conflicts with. */
async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return { reason: error.message, conflict: error.conflict }
}

describe('Authorizations: Label, Exemptions and the overlap rule', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let api: Api
  let customerId: string
  /** The Authorization CitrineOS names "Testkarte Blau"; it has the recorded Transaction. */
  let card: Authorization
  /** The Authorization CitrineOS holds no name for. */
  let spare: Authorization

  const authorization = async (id: string) =>
    (await api.query<Authorization[]>('authorizations.list')).find(
      (entry) => entry.id === id,
    ) as Authorization
  const entriesOf = async (id: string) =>
    (await api.query<{ entries: Entry[] }>('authorizations.get', { id })).entries

  beforeAll(async () => {
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    const all = await api.query<Authorization[]>('authorizations.list')
    card = all.find((entry) => entry.tokenValue === '04A1B2C3D4E5F6') as Authorization
    spare = all.find((entry) => entry.tokenValue === '04F6E5D4C3B2A1') as Authorization
    customerId = (
      await api.mutate<{ id: string }>('customers.create', {
        kind: 'private',
        name: 'Erika Mustermann',
        street: 'Heidestraße 17',
        postalCode: '51147',
        city: 'Köln',
        country: 'DE',
      })
    ).id
    await api.mutate('operator.save', {
      companyName: 'Ladepark Musterhof GmbH',
      street: 'Musterstraße 1',
      postalCode: '12345',
      city: 'Musterstadt',
      country: 'DE',
      taxIdentifier: { scheme: 'steuernummer', value: '12/345/67890' },
    })
    await api.mutate('priceVersions.create', { validFrom: citrineos.startDay, energyPrice: '0.45' })
  })
  afterAll(() => t.stop())

  describe('the Label', () => {
    it('is the CitrineOS name, or the token value where CitrineOS holds no name', () => {
      expect(card).toMatchObject({
        label: 'Testkarte Blau',
        citrineosName: 'Testkarte Blau',
        operatorLabel: null,
        status: 'Accepted',
        current: null,
      })
      expect(spare).toMatchObject({
        label: '04F6E5D4C3B2A1',
        citrineosName: null,
        operatorLabel: null,
      })
    })

    it("is the Operator's own text once given, with the CitrineOS name it replaces still known", async () => {
      await api.mutate('authorizations.setLabel', { id: card.id, label: '  Dienstwagen Erika ' })
      await api.mutate('authorizations.setLabel', { id: spare.id, label: 'Ersatzkarte' })

      expect(await authorization(card.id)).toMatchObject({
        label: 'Dienstwagen Erika',
        operatorLabel: 'Dienstwagen Erika',
        citrineosName: 'Testkarte Blau',
      })
      expect(await authorization(spare.id)).toMatchObject({
        label: 'Ersatzkarte',
        operatorLabel: 'Ersatzkarte',
        citrineosName: null,
      })
    })

    it("survives a sync: the sync updates the CitrineOS name and leaves the Operator's text alone", async () => {
      citrineos.renameCard('Testkarte Grün')
      await api.mutate('sync.run')

      expect(await authorization(card.id)).toMatchObject({
        label: 'Dienstwagen Erika',
        operatorLabel: 'Dienstwagen Erika',
        citrineosName: 'Testkarte Grün',
      })
    })

    it('goes back to the CitrineOS name, or to the token value, when the text is cleared', async () => {
      await api.mutate('authorizations.setLabel', { id: card.id, label: '' })
      await api.mutate('authorizations.setLabel', { id: spare.id, label: '   ' })

      expect(await authorization(card.id)).toMatchObject({
        label: 'Testkarte Grün',
        operatorLabel: null,
      })
      expect(await authorization(spare.id)).toMatchObject({
        label: '04F6E5D4C3B2A1',
        operatorLabel: null,
      })
    })

    it('then follows CitrineOS again', async () => {
      citrineos.renameCard('Testkarte Blau')
      await api.mutate('sync.run')

      expect((await authorization(card.id)).label).toBe('Testkarte Blau')
    })
  })

  describe('an Exemption', () => {
    // The clock of the test stands at 1 March 2027.
    it('names an Authorization and a period of whole days, open-ended without an end', async () => {
      await api.mutate('exemptions.create', { authorizationId: spare.id, validFrom: '2027-01-01' })

      expect(await entriesOf(spare.id)).toMatchObject([
        { kind: 'exemption', validFrom: '2027-01-01', validTo: null, customerName: null },
      ])
      expect((await authorization(spare.id)).current).toMatchObject({
        kind: 'exemption',
        validFrom: '2027-01-01',
        validTo: null,
      })
    })

    it('refuses a period that ends before it starts', async () => {
      await expect(
        api.mutate('exemptions.create', {
          authorizationId: spare.id,
          validFrom: '2026-06-02',
          validTo: '2026-06-01',
        }),
      ).rejects.toThrow('periodEndsBeforeItStarts')
    })

    it('cannot overlap another Exemption of the Authorization, which the refusal names', async () => {
      expect(
        await refusalOf(
          api.mutate('exemptions.create', { authorizationId: spare.id, validFrom: '2031-07-01' }),
        ),
      ).toEqual({
        reason: 'periodOverlap',
        conflict: {
          kind: 'exemption',
          validFrom: '2027-01-01',
          validTo: null,
          customerName: null,
        },
      })
      expect(await entriesOf(spare.id)).toHaveLength(1)
    })

    it('can stand before another one that starts the day after it ends', async () => {
      await api.mutate('exemptions.create', {
        authorizationId: spare.id,
        validFrom: '2026-07-01',
        validTo: '2026-12-31',
      })

      expect(await entriesOf(spare.id)).toMatchObject([
        { validFrom: '2026-07-01', validTo: '2026-12-31' },
        { validFrom: '2027-01-01', validTo: null },
      ])
    })

    it('can be ended, and changed in its own period without conflicting with itself', async () => {
      const [, open] = await entriesOf(spare.id)
      await api.mutate('exemptions.update', {
        id: open?.id,
        validFrom: '2027-01-01',
        validTo: '2027-01-31',
      })

      expect(await entriesOf(spare.id)).toMatchObject([
        { validFrom: '2026-07-01', validTo: '2026-12-31' },
        { validFrom: '2027-01-01', validTo: '2027-01-31' },
      ])
      // On 1 March 2027 neither covers today.
      expect((await authorization(spare.id)).current).toBeNull()
    })

    it('cannot be changed into a period that overlaps another entry', async () => {
      const [earlier, later] = await entriesOf(spare.id)

      expect(
        await refusalOf(
          api.mutate('exemptions.update', {
            id: later?.id,
            validFrom: '2026-12-31',
            validTo: '2027-01-31',
          }),
        ),
      ).toMatchObject({
        reason: 'periodOverlap',
        conflict: { kind: 'exemption', validFrom: '2026-07-01', validTo: '2026-12-31' },
      })
      expect(earlier).toMatchObject({ validFrom: '2026-07-01' })
    })

    it('cannot overlap an Assignment either, nor an Assignment an Exemption', async () => {
      expect(
        await refusalOf(
          api.mutate('assignments.create', {
            customerId,
            authorizationId: spare.id,
            validFrom: '2027-01-31',
          }),
        ),
      ).toMatchObject({
        reason: 'periodOverlap',
        conflict: { kind: 'exemption', validFrom: '2027-01-01', validTo: '2027-01-31' },
      })

      await api.mutate('assignments.create', {
        customerId,
        authorizationId: spare.id,
        validFrom: '2027-02-01',
      })
      expect((await authorization(spare.id)).current).toMatchObject({
        kind: 'assignment',
        customerName: 'Erika Mustermann',
        validFrom: '2027-02-01',
        validTo: null,
      })
      expect(
        await refusalOf(
          api.mutate('exemptions.create', {
            authorizationId: spare.id,
            validFrom: '2028-01-01',
            validTo: '2028-12-31',
          }),
        ),
      ).toEqual({
        reason: 'periodOverlap',
        conflict: {
          kind: 'assignment',
          validFrom: '2027-02-01',
          validTo: null,
          customerName: 'Erika Mustermann',
        },
      })
      expect(
        await refusalOf(
          api.mutate('assignments.create', {
            customerId,
            authorizationId: spare.id,
            validFrom: '2029-01-01',
          }),
        ),
      ).toMatchObject({ reason: 'periodOverlap', conflict: { kind: 'assignment' } })
    })

    it('can be deleted', async () => {
      const [earlier] = await entriesOf(spare.id)
      await api.mutate('exemptions.delete', { id: earlier?.id })

      expect(await entriesOf(spare.id)).toMatchObject([
        { kind: 'exemption', validFrom: '2027-01-01', validTo: '2027-01-31' },
        { kind: 'assignment', validFrom: '2027-02-01', validTo: null },
      ])
    })
  })

  describe('on documents', () => {
    let draft: Invoice
    const period = () => ({ from: citrineos.startDay, to: citrineos.nextDay })

    it('keeps an exempt Transaction, one whose start day an Exemption covers, off a new Draft', async () => {
      citrineos.chargeAgain()
      await api.mutate('sync.run')
      // Exempt on the day of the recorded Transaction, assigned from the day after.
      await api.mutate('exemptions.create', {
        authorizationId: card.id,
        validFrom: citrineos.startDay,
        validTo: citrineos.startDay,
      })
      await api.mutate('assignments.create', {
        customerId,
        authorizationId: card.id,
        validFrom: citrineos.nextDay,
      })

      const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId,
        period: period(),
      })
      draft = await api.query<Invoice>('invoices.get', { id })

      // Only the Transaction of the second day: 20 kWh at 0.45.
      expect(draft.lines).toMatchObject([{ label: 'Testkarte Blau', amountCents: 900 }])
    })

    it('shows the current Label on a Draft', async () => {
      await api.mutate('authorizations.setLabel', { id: card.id, label: 'Dienstwagen Erika' })

      expect((await api.query<Invoice>('invoices.get', { id: draft.id })).lines).toMatchObject([
        { label: 'Dienstwagen Erika' },
      ])
    })

    it('keeps the Label of the Issue on the issued Invoice after a rename in either system', async () => {
      await api.mutate('invoices.issue', { id: draft.id })
      await api.mutate('authorizations.setLabel', { id: card.id, label: 'Poolfahrzeug' })
      const renamedHere = await api.query<Invoice>('invoices.get', { id: draft.id })
      await api.mutate('authorizations.setLabel', { id: card.id, label: '' })
      citrineos.renameCard('Testkarte Rot')
      await api.mutate('sync.run')

      expect((await authorization(card.id)).label).toBe('Testkarte Rot')
      const renamedThere = await api.query<Invoice>('invoices.get', { id: draft.id })
      expect(renamedHere.lines).toMatchObject([{ label: 'Dienstwagen Erika' }])
      expect(renamedThere).toMatchObject({
        state: 'issued',
        lines: [{ label: 'Dienstwagen Erika' }],
      })
    })
  })

  describe('an Authorization that CitrineOS no longer holds', () => {
    it('keeps its record, its Label and its Assignments', async () => {
      await api.mutate('authorizations.setLabel', { id: card.id, label: 'Dienstwagen Erika' })
      citrineos.deleteCard()
      expect(await api.mutate('sync.run')).toMatchObject({ authorizations: 1 })

      expect(await authorization(card.id)).toMatchObject({
        label: 'Dienstwagen Erika',
        citrineosName: 'Testkarte Rot',
        tokenValue: '04A1B2C3D4E5F6',
        status: 'Accepted',
      })
      expect(await entriesOf(card.id)).toMatchObject([
        { kind: 'exemption', validFrom: citrineos.startDay, validTo: citrineos.startDay },
        { kind: 'assignment', validFrom: citrineos.nextDay, customerName: 'Erika Mustermann' },
      ])
      const customer = await api.query<{ assignments: Row[] }>('customers.get', { id: customerId })
      expect(customer.assignments).toMatchObject([
        { authorization: { label: 'Dienstwagen Erika', tokenValue: '04A1B2C3D4E5F6' } },
        { authorization: { label: '04F6E5D4C3B2A1' } },
      ])
    })
  })

  describe('the database', () => {
    const sql = (text: string, values: unknown[] = []) => t.database.pool.query(text, values)
    const insertAssignment = (authorizationId: string, from: string, to: string | null) =>
      sql(
        `INSERT INTO assignments (authorization_id, customer_id, billing_mode, valid_from, valid_to)
         VALUES ($1, $2, 'invoiced', $3, $4)`,
        [authorizationId, customerId, from, to],
      )
    const insertExemption = (authorizationId: string, from: string, to: string | null) =>
      sql(`INSERT INTO exemptions (authorization_id, valid_from, valid_to) VALUES ($1, $2, $3)`, [
        authorizationId,
        from,
        to,
      ])

    // The spare card: exempt 2027-01-01 to 2027-01-31, assigned from 2027-02-01 on.
    it('refuses an Assignment that overlaps an Assignment or an Exemption of its Authorization', async () => {
      await expect(insertAssignment(spare.id, '2030-01-01', null)).rejects.toThrow(/overlaps/)
      await expect(insertAssignment(spare.id, '2026-01-01', '2027-02-01')).rejects.toThrow(
        /overlaps/,
      )
      await expect(insertAssignment(spare.id, '2026-01-01', '2027-01-01')).rejects.toThrow(
        /overlaps/,
      )
    })

    it('refuses an Exemption that overlaps an Assignment or an Exemption of its Authorization', async () => {
      await expect(insertExemption(spare.id, '2027-01-31', '2027-01-31')).rejects.toThrow(
        /overlaps/,
      )
      await expect(insertExemption(spare.id, '2030-01-01', '2030-01-02')).rejects.toThrow(
        /overlaps/,
      )
      await expect(insertExemption(spare.id, '2026-01-01', null)).rejects.toThrow(/overlaps/)
    })

    it('refuses to move an existing entry into an overlap', async () => {
      await expect(
        sql(`UPDATE exemptions SET valid_to = '2027-02-01' WHERE authorization_id = $1`, [
          spare.id,
        ]),
      ).rejects.toThrow(/overlaps/)
      await expect(
        sql(`UPDATE assignments SET valid_from = '2027-01-31' WHERE authorization_id = $1`, [
          spare.id,
        ]),
      ).rejects.toThrow(/overlaps/)
      await expect(
        sql(`UPDATE exemptions SET authorization_id = $1 WHERE authorization_id = $2`, [
          spare.id,
          card.id,
        ]),
      ).resolves.toMatchObject({ rowCount: 1 })
      // Back to where it was.
      await sql(`UPDATE exemptions SET authorization_id = $1 WHERE valid_from = $2`, [
        card.id,
        citrineos.startDay,
      ])
    })

    it('accepts periods that touch without sharing a day, and the same period on another Authorization', async () => {
      await expect(insertExemption(spare.id, '2026-12-01', '2026-12-31')).resolves.toBeDefined()
      await expect(insertExemption(spare.id, '2026-01-01', '2026-01-31')).resolves.toBeDefined()
      await expect(insertExemption(card.id, '2026-01-01', '2026-01-31')).resolves.toBeDefined()
      await expect(
        sql(`UPDATE exemptions SET valid_from = '2026-11-30' WHERE valid_from = '2026-12-01'`),
      ).resolves.toMatchObject({ rowCount: 1 })
    })

    it('refuses overlapping periods written at the same moment', async () => {
      const attempts = await Promise.allSettled(
        Array.from({ length: 6 }, () => insertExemption(spare.id, '2025-01-01', '2025-12-31')),
      )

      expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1)
    })

    it("holds the Operator's text as a text that is absent rather than blank", async () => {
      await expect(
        sql(`UPDATE authorizations SET operator_label = '' WHERE id = $1`, [spare.id]),
      ).rejects.toThrow(/authorizations_operator_label_check/)
      await expect(
        sql(`UPDATE authorizations SET operator_label = ' x ' WHERE id = $1`, [spare.id]),
      ).rejects.toThrow(/authorizations_operator_label_check/)
    })
  })
})
