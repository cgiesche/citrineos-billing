import { extractText } from 'unpdf'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

const dayMs = 24 * 60 * 60 * 1000

/**
 * The recorded CitrineOS, whose Authorization "Testkarte Blau" has one
 * finished OCPP 1.6 Transaction of 7.250 kWh. `chargeAgain` adds another of
 * 20 kWh a number of days later.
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
    /** The start day of the Transaction `days` after the recorded one. */
    day: (days: number) => dayOf(new Date(later(recorded.startTime, days)), timeZone),
    chargeAgain(days: number) {
      tables.Transactions.push({
        ...recorded,
        id: 70 + days,
        transactionId: String(70 + days),
        startTime: later(recorded.startTime, days),
        endTime: later(recorded.endTime, days),
        totalKwh: 20,
        StartTransaction: { meterStart: 1_507_250 },
        StopTransaction: { meterStop: 1_527_250, idTokenValue: null },
      })
    },
  }
}

async function textOf(pdf: Buffer) {
  const { text } = await extractText(new Uint8Array(pdf), { mergePages: true })
  return text.replace(/\s+/g, ' ')
}

type Tariff = {
  id: string
  name: string
  priceKind: string
  isDefault: boolean
  archived: boolean
  current: { validFrom: string; energyPrice: string; flatFeeCents: number } | null
}
type TariffDetail = Tariff & {
  onIssuedInvoice: boolean
  priceVersions: {
    id: string
    validFrom: string
    energyPrice: string
    flatFeeCents: number
    locked: boolean
  }[]
}
type Invoice = {
  id: string
  state: 'draft' | 'issued'
  lines: {
    quantity: string | null
    unitPrice: string | null
    flatFeeCents: number | null
    amountCents: number | null
  }[]
  totals: { grossCents: number; vatCents: number; netCents: number }
  issueBlockedBy: string[]
}
type CopiedTransaction = {
  citrineosTransactionId: string
  label: string | null
  notPriceable: boolean
}

describe('Tariffs', () => {
  const citrineos = testCitrineos()
  const startDay = citrineos.day(0)
  let t: TestApp
  let browser: Browser
  let api: Api
  let customerId: string
  let cardId: string
  let assignmentId: string
  let standard: Tariff
  let night: Tariff
  let draft: Invoice

  const sql = (text: string, values: unknown[] = []) => t.database.pool.query(text, values)
  const pdfText = async (path: string) => {
    const response = await t.app.inject({ method: 'GET', url: path, cookies: browser.cookies() })
    expect(response.statusCode).toBe(200)
    return textOf(response.rawPayload)
  }
  const tariffList = () => api.query<Tariff[]>('tariffs.list')
  const detail = (tariff: { id: string }) =>
    api.query<TariffDetail>('tariffs.get', { id: tariff.id })
  const versionOn = async (tariff: { id: string }, validFrom: string) => {
    const version = (await detail(tariff)).priceVersions.find((v) => v.validFrom === validFrom)
    if (!version) throw new Error(`no Price Version from ${validFrom}`)
    return version
  }
  const invoice = (id: string) => api.query<Invoice>('invoices.get', { id })
  const createDraft = (period: { from: string; to: string }) =>
    api.mutate<{ id: string }>('invoices.createDraft', { customerId, period })
  const copied = async (citrineosTransactionId: string) => {
    const copies = await api.query<CopiedTransaction[]>('transactions.list')
    return copies.find((copy) => copy.citrineosTransactionId === citrineosTransactionId)
  }

  beforeAll(async () => {
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', {
      companyName: 'Ladepark Musterhof GmbH',
      street: 'Musterstraße 1',
      postalCode: '12345',
      city: 'Musterstadt',
      country: 'DE',
      taxIdentifier: { scheme: 'steuernummer', value: '12/345/67890' },
    })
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
    cardId = authorizations.find((a) => a.label === 'Testkarte Blau')?.id as string
  })
  afterAll(() => t.stop())

  describe('the list of Tariffs', () => {
    it('starts with one Tariff: the default, with gross prices and no price yet', async () => {
      const tariffs = await tariffList()

      expect(tariffs).toMatchObject([
        {
          name: 'Standardtarif',
          priceKind: 'gross',
          isDefault: true,
          archived: false,
          current: null,
        },
      ])
      standard = tariffs[0] as Tariff
    })

    it('holds several Tariffs, each with gross prices, the default first', async () => {
      const created = await api.mutate<{ id: string }>('tariffs.create', { name: 'Nachttarif' })
      await api.mutate('tariffs.create', { name: 'Aushilfen' })

      const tariffs = await tariffList()
      expect(
        tariffs.map(({ name, priceKind, isDefault }) => ({ name, priceKind, isDefault })),
      ).toEqual([
        { name: 'Standardtarif', priceKind: 'gross', isDefault: true },
        { name: 'Aushilfen', priceKind: 'gross', isDefault: false },
        { name: 'Nachttarif', priceKind: 'gross', isDefault: false },
      ])
      night = tariffs.find((tariff) => tariff.id === created.id) as Tariff
    })

    it('refuses a Tariff without a name', async () => {
      await expect(api.mutate('tariffs.create', { name: '  ' })).rejects.toThrow()
    })
  })

  describe('a Price Version', () => {
    it('holds a whole day, an energy price and an optional flat fee in whole cents', async () => {
      await api.mutate('priceVersions.create', {
        tariffId: night.id,
        validFrom: startDay,
        energyPrice: '0.3',
        flatFeeCents: 150,
      })
      await api.mutate('priceVersions.create', {
        tariffId: night.id,
        validFrom: '2020-01-01',
        energyPrice: '0.2501',
      })

      expect(await detail(night)).toMatchObject({
        name: 'Nachttarif',
        onIssuedInvoice: false,
        priceVersions: [
          { validFrom: '2020-01-01', energyPrice: '0.2501', flatFeeCents: 0, locked: false },
          { validFrom: startDay, energyPrice: '0.3000', flatFeeCents: 150, locked: false },
        ],
      })
    })

    it('refuses a fifth decimal, a fraction of a cent, a negative flat fee and what is no day', async () => {
      const version = { tariffId: night.id, validFrom: citrineos.day(40), energyPrice: '0.3' }

      await expect(
        api.mutate('priceVersions.create', { ...version, energyPrice: '0.30001' }),
      ).rejects.toThrow()
      await expect(
        api.mutate('priceVersions.create', { ...version, flatFeeCents: 1.5 }),
      ).rejects.toThrow()
      await expect(
        api.mutate('priceVersions.create', { ...version, flatFeeCents: -1 }),
      ).rejects.toThrow()
      await expect(
        api.mutate('priceVersions.create', { ...version, validFrom: '2027-02-30' }),
      ).rejects.toThrow()
      await expect(
        api.mutate('priceVersions.create', { ...version, validFrom: '2027-03-01T10:00:00Z' }),
      ).rejects.toThrow()
      expect((await detail(night)).priceVersions).toHaveLength(2)
    })

    it('exists once per Tariff and day; another Tariff has its own for the same day', async () => {
      await expect(
        api.mutate('priceVersions.create', {
          tariffId: night.id,
          validFrom: startDay,
          energyPrice: '0.5',
        }),
      ).rejects.toThrow('priceVersionExists')
    })

    it('goes to the default Tariff when no Tariff is named, and to no other', async () => {
      await api.mutate('priceVersions.create', { validFrom: '2019-01-01', energyPrice: '0.1' })

      const added = await versionOn(standard, '2019-01-01')
      expect((await detail(night)).priceVersions).toHaveLength(2)
      await api.mutate('priceVersions.delete', { id: added.id })
      expect((await detail(standard)).priceVersions).toEqual([])
    })

    it('shows on the list as the price in force today', async () => {
      // The clock of the test stands at 1 March 2027, after the start day.
      expect((await tariffList()).find((tariff) => tariff.id === night.id)?.current).toEqual({
        validFrom: startDay,
        energyPrice: '0.3000',
        flatFeeCents: 150,
      })
    })
  })

  describe('a Transaction without a Price Version for its start day', () => {
    it('is shown as not priceable once it is assigned', async () => {
      expect(await copied('1')).toMatchObject({ notPriceable: false })

      // No Tariff named: the default applies, which has no Price Version.
      const created = await api.mutate<{ id: string }>('assignments.create', {
        customerId,
        authorizationId: cardId,
      })
      assignmentId = created.id

      expect(await copied('1')).toMatchObject({ label: 'Testkarte Blau', notPriceable: true })
    })

    it('reaches no new Draft: it is not priced at 0 by omission', async () => {
      await expect(createDraft({ from: startDay, to: startDay })).rejects.toThrow(
        'noTransactionsForDraft',
      )
    })

    it('is not priceable while the only Price Version starts after its start day', async () => {
      await api.mutate('priceVersions.create', {
        tariffId: standard.id,
        validFrom: citrineos.day(1),
        energyPrice: '0.5',
      })

      expect(await copied('1')).toMatchObject({ notPriceable: true })
      await expect(createDraft({ from: startDay, to: startDay })).rejects.toThrow(
        'noTransactionsForDraft',
      )
    })
  })

  describe('the Tariff of an Assignment', () => {
    it('is the default while the Assignment names none', async () => {
      const customer = await api.query<{ assignments: Row[] }>('customers.get', { id: customerId })

      expect(customer.assignments).toMatchObject([{ id: assignmentId, tariff: null }])
    })

    it('can be named on the Assignment, and prices its Transactions', async () => {
      await api.mutate('assignments.setTariff', { id: assignmentId, tariffId: night.id })

      const customer = await api.query<{ assignments: Row[] }>('customers.get', { id: customerId })
      expect(customer.assignments).toMatchObject([
        { id: assignmentId, tariff: { id: night.id, name: 'Nachttarif' } },
      ])
      expect(await copied('1')).toMatchObject({ notPriceable: false })

      const { id } = await createDraft({ from: startDay, to: startDay })
      draft = await invoice(id)
      // 7.250 kWh at 0.30 = 2.175 → 2.18, plus the flat fee of 1.50.
      expect(draft.lines).toMatchObject([
        { quantity: '7.250', unitPrice: '0.3000', flatFeeCents: 150, amountCents: 368 },
      ])
      expect(draft.totals).toMatchObject({ grossCents: 368 })
    })

    it('can be named when the Assignment is created', async () => {
      const other = await api.mutate<{ id: string }>('customers.create', {
        kind: 'private',
        name: 'Max Beispiel',
        street: '',
        postalCode: '',
        city: '',
        country: 'DE',
      })
      const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
      const otherCard = authorizations.find((a) => a.id !== cardId) as { id: string }
      await api.mutate('assignments.create', {
        customerId: other.id,
        authorizationId: otherCard.id,
        tariffId: night.id,
      })

      const customer = await api.query<{ assignments: Row[] }>('customers.get', { id: other.id })
      expect(customer.assignments).toMatchObject([{ tariff: { name: 'Nachttarif' } }])
    })

    it('changes the price of a Transaction on a Draft when it changes', async () => {
      await api.mutate('priceVersions.create', {
        tariffId: standard.id,
        validFrom: startDay,
        energyPrice: '0.45',
      })
      await api.mutate('assignments.setTariff', { id: assignmentId, tariffId: null })

      // 7.250 kWh at 0.45 = 3.2625, and no flat fee.
      expect((await invoice(draft.id)).lines).toMatchObject([
        { unitPrice: '0.4500', flatFeeCents: 0, amountCents: 326 },
      ])
    })
  })

  describe('the default Tariff', () => {
    it('can move to another Tariff: then exactly that one is the default', async () => {
      await api.mutate('tariffs.setDefault', { id: night.id })

      const tariffs = await tariffList()
      expect(tariffs.filter((tariff) => tariff.isDefault).map((tariff) => tariff.name)).toEqual([
        'Nachttarif',
      ])
      expect(tariffs[0]?.name).toBe('Nachttarif')
    })

    it('prices the Transactions of an Assignment that names no Tariff, as of now', async () => {
      expect((await invoice(draft.id)).lines).toMatchObject([
        { unitPrice: '0.3000', flatFeeCents: 150, amountCents: 368 },
      ])

      await api.mutate('tariffs.setDefault', { id: standard.id })

      expect((await invoice(draft.id)).lines).toMatchObject([
        { unitPrice: '0.4500', flatFeeCents: 0, amountCents: 326 },
      ])
    })

    it('stays the default when it is made the default again', async () => {
      await api.mutate('tariffs.setDefault', { id: standard.id })

      expect((await tariffList()).filter((tariff) => tariff.isDefault)).toMatchObject([
        { name: 'Standardtarif' },
      ])
    })

    it('can be neither archived nor deleted', async () => {
      await expect(
        api.mutate('tariffs.setArchived', { id: standard.id, archived: true }),
      ).rejects.toThrow('tariffIsDefault')
      await expect(api.mutate('tariffs.delete', { id: standard.id })).rejects.toThrow(
        'tariffIsDefault',
      )
    })

    it('is exactly one in the database: it refuses none and it refuses two', async () => {
      await expect(sql('UPDATE tariffs SET is_default = false')).rejects.toThrow(
        /exactly one Tariff is the default/,
      )
      await expect(
        sql('UPDATE tariffs SET is_default = true WHERE id = $1', [night.id]),
      ).rejects.toThrow(/tariffs_one_default_key/)
      await expect(
        sql(`INSERT INTO tariffs (name, price_kind, is_default) VALUES ('Zweiter', 'gross', true)`),
      ).rejects.toThrow(/tariffs_one_default_key/)
      await expect(
        sql('UPDATE tariffs SET archived = true WHERE id = $1', [standard.id]),
      ).rejects.toThrow(/tariffs_default_not_archived_check/)

      expect((await tariffList()).filter((tariff) => tariff.isDefault)).toHaveLength(1)
    })
  })

  describe('before Issue', () => {
    it('lets a Price Version be edited, and the Draft follows', async () => {
      await api.mutate('assignments.setTariff', { id: assignmentId, tariffId: night.id })
      const version = await versionOn(night, startDay)

      await api.mutate('priceVersions.update', {
        id: version.id,
        validFrom: startDay,
        energyPrice: '0.31',
        flatFeeCents: 200,
      })

      // 7.250 kWh at 0.31 = 2.2475 → 2.25, plus 2.00.
      expect((await invoice(draft.id)).lines).toMatchObject([
        { unitPrice: '0.3100', flatFeeCents: 200, amountCents: 425 },
      ])
    })

    it('refuses to move a Price Version onto the day of another of its Tariff', async () => {
      const version = await versionOn(night, startDay)

      await expect(
        api.mutate('priceVersions.update', {
          id: version.id,
          validFrom: '2020-01-01',
          energyPrice: '0.31',
          flatFeeCents: 200,
        }),
      ).rejects.toThrow('priceVersionExists')
    })

    it('prints the flat fee column on the preview', async () => {
      const version = await versionOn(night, startDay)
      await api.mutate('priceVersions.update', {
        id: version.id,
        validFrom: startDay,
        energyPrice: '0.3',
        flatFeeCents: 150,
      })

      const text = await pdfText(`/files/invoices/${draft.id}/preview.pdf`)
      expect(text).toContain('Preis je kWh (inkl. USt.) Pauschale (inkl. USt.) Betrag (inkl. USt.)')
      expect(text).toContain('1.500,000 1.507,250 7,250 0,30 € 1,50 € 3,68 €')
      expect(text).toContain('Gesamtbetrag (brutto) 3,68 €')
    })
  })

  describe('after Issue', () => {
    it('holds the flat fee on the frozen line and on the stored PDF', async () => {
      await api.mutate('invoices.issue', { id: draft.id })

      expect(await invoice(draft.id)).toMatchObject({
        state: 'issued',
        lines: [{ quantity: '7.250', unitPrice: '0.3000', flatFeeCents: 150, amountCents: 368 }],
        // 3.68 includes 19 % VAT: 0.5876 → 0.59.
        totals: { grossCents: 368, vatCents: 59, netCents: 309 },
      })
      const text = await pdfText(`/files/invoices/${draft.id}/invoice.pdf`)
      expect(text).toContain('Pauschale (inkl. USt.)')
      expect(text).toContain('1.500,000 1.507,250 7,250 0,30 € 1,50 € 3,68 €')
    })

    it('never prints the name of the Tariff', async () => {
      expect(await pdfText(`/files/invoices/${draft.id}/invoice.pdf`)).not.toContain('Nachttarif')
    })

    it('locks the Price Version that priced the Transaction: no edit and no delete', async () => {
      const used = await versionOn(night, startDay)

      expect(used.locked).toBe(true)
      await expect(
        api.mutate('priceVersions.update', {
          id: used.id,
          validFrom: startDay,
          energyPrice: '0.35',
          flatFeeCents: 150,
        }),
      ).rejects.toThrow('priceVersionOnIssuedInvoice')
      await expect(
        api.mutate('priceVersions.update', {
          id: used.id,
          validFrom: startDay,
          energyPrice: '0.3',
          flatFeeCents: 0,
        }),
      ).rejects.toThrow('priceVersionOnIssuedInvoice')
      await expect(api.mutate('priceVersions.delete', { id: used.id })).rejects.toThrow(
        'priceVersionOnIssuedInvoice',
      )
      expect(await versionOn(night, startDay)).toMatchObject({
        energyPrice: '0.3000',
        flatFeeCents: 150,
      })
    })

    it('locks it in the database too', async () => {
      const used = await versionOn(night, startDay)

      await expect(
        sql('UPDATE price_versions SET flat_fee_cents = 0 WHERE id = $1', [used.id]),
      ).rejects.toThrow(/priced an issued Invoice cannot be changed/)
      await expect(sql('DELETE FROM price_versions WHERE id = $1', [used.id])).rejects.toThrow(
        /invoice_lines_price_version_id_price_versions_id_fk/,
      )
    })

    it('leaves the other Price Versions of the Tariff open to edit and delete', async () => {
      const unused = await versionOn(night, '2020-01-01')

      expect(unused.locked).toBe(false)
      await api.mutate('priceVersions.update', {
        id: unused.id,
        validFrom: '2020-02-01',
        energyPrice: '0.26',
        flatFeeCents: 50,
      })
      expect(await versionOn(night, '2020-02-01')).toMatchObject({
        energyPrice: '0.2600',
        flatFeeCents: 50,
      })
      await api.mutate('priceVersions.delete', { id: unused.id })
      expect((await detail(night)).priceVersions).toHaveLength(1)
    })

    it('keeps the issued Invoice as it is when the Tariff of the Assignment and the default change', async () => {
      await api.mutate('assignments.setTariff', { id: assignmentId, tariffId: null })
      await api.mutate('tariffs.setDefault', { id: night.id })
      await api.mutate('tariffs.setDefault', { id: standard.id })

      expect(await invoice(draft.id)).toMatchObject({
        lines: [{ unitPrice: '0.3000', flatFeeCents: 150, amountCents: 368 }],
        totals: { grossCents: 368 },
      })
    })

    it('prices a Transaction that is on no issued Invoice with the Tariff as it is now', async () => {
      citrineos.chargeAgain(1)
      await api.mutate('sync.run')

      const { id } = await createDraft({ from: citrineos.day(1), to: citrineos.day(1) })
      // 20.000 kWh at 0.50, the price of the default Tariff from that day on.
      expect((await invoice(id)).lines).toMatchObject([
        { quantity: '20.000', unitPrice: '0.5000', flatFeeCents: 0, amountCents: 1000 },
      ])
      await api.mutate('invoices.deleteDraft', { id })
    })
  })

  describe('a price of 0', () => {
    it('gives a normal line of 0.00, and the Invoice can be issued', async () => {
      const { id: freeId } = await api.mutate<{ id: string }>('tariffs.create', { name: 'Frei' })
      await api.mutate('priceVersions.create', {
        tariffId: freeId,
        validFrom: startDay,
        energyPrice: '0',
      })
      await api.mutate('assignments.setTariff', { id: assignmentId, tariffId: freeId })

      const { id } = await createDraft({ from: citrineos.day(1), to: citrineos.day(1) })
      expect(await invoice(id)).toMatchObject({
        lines: [{ quantity: '20.000', unitPrice: '0.0000', flatFeeCents: 0, amountCents: 0 }],
        totals: { grossCents: 0, vatCents: 0, netCents: 0 },
        issueBlockedBy: [],
      })

      await api.mutate('invoices.issue', { id })
      const text = await pdfText(`/files/invoices/${id}/invoice.pdf`)
      expect(text).toContain('1.507,250 1.527,250 20,000 0,00 € 0,00 €')
      expect(text).not.toContain('Pauschale')
    })
  })

  describe('delete and archive', () => {
    it('deletes a Tariff no issued Invoice used, with its Price Versions', async () => {
      const { id } = await api.mutate<{ id: string }>('tariffs.create', { name: 'Versehen' })
      await api.mutate('priceVersions.create', {
        tariffId: id,
        validFrom: startDay,
        energyPrice: '1',
      })

      await api.mutate('tariffs.delete', { id })

      expect((await tariffList()).map((tariff) => tariff.name)).not.toContain('Versehen')
      await expect(api.query('tariffs.get', { id })).rejects.toThrow('notFound')
      const left = await sql('SELECT count(*)::int AS n FROM price_versions WHERE tariff_id = $1', [
        id,
      ])
      expect(left.rows).toEqual([{ n: 0 }])
    })

    it('refuses to delete a Tariff an Assignment names', async () => {
      const { id } = await api.mutate<{ id: string }>('tariffs.create', { name: 'Benannt' })
      await api.mutate('assignments.setTariff', { id: assignmentId, tariffId: id })

      await expect(api.mutate('tariffs.delete', { id })).rejects.toThrow('tariffOnAssignment')

      await api.mutate('assignments.setTariff', { id: assignmentId, tariffId: null })
      await api.mutate('tariffs.delete', { id })
    })

    it('refuses to delete a Tariff once an issued Invoice used it', async () => {
      expect(await detail(night)).toMatchObject({ onIssuedInvoice: true })

      await expect(api.mutate('tariffs.delete', { id: night.id })).rejects.toThrow(
        'tariffOnIssuedInvoice',
      )
      expect((await tariffList()).map((tariff) => tariff.name)).toContain('Nachttarif')
    })

    it('archives it instead, which hides it from new Assignments', async () => {
      await api.mutate('tariffs.setArchived', { id: night.id, archived: true })

      expect((await tariffList()).find((tariff) => tariff.id === night.id)).toMatchObject({
        archived: true,
      })
      await expect(
        api.mutate('assignments.setTariff', { id: assignmentId, tariffId: night.id }),
      ).rejects.toThrow('tariffArchived')
      const other = await api.mutate<{ id: string }>('customers.create', {
        kind: 'private',
        name: 'Neu Kunde',
        street: '',
        postalCode: '',
        city: '',
        country: 'DE',
      })
      await expect(
        api.mutate('assignments.create', {
          customerId: other.id,
          authorizationId: cardId,
          validFrom: '2019-01-01',
          validTo: '2019-01-31',
          tariffId: night.id,
        }),
      ).rejects.toThrow('tariffArchived')
    })

    it('never makes an archived Tariff the default', async () => {
      await expect(api.mutate('tariffs.setDefault', { id: night.id })).rejects.toThrow(
        'tariffArchived',
      )
      expect((await tariffList()).filter((tariff) => tariff.isDefault)).toMatchObject([
        { name: 'Standardtarif' },
      ])
    })

    it('leaves an archived Tariff on the Assignments that name it, and they keep its prices', async () => {
      // The second Customer's Assignment has named it since before it was archived.
      const customers = await api.query<{ id: string; name: string }[]>('customers.list')
      const max = customers.find((customer) => customer.name === 'Max Beispiel') as { id: string }
      const customer = await api.query<{ assignments: Row[] }>('customers.get', { id: max.id })

      expect(customer.assignments).toMatchObject([
        { tariff: { name: 'Nachttarif', archived: true } },
      ])
      // Saving the Tariff it already names is no new naming.
      const [assignment] = customer.assignments as { id: string }[]
      await api.mutate('assignments.setTariff', { id: assignment?.id, tariffId: night.id })
    })

    it('renames a Tariff at any time, archived and used as it is', async () => {
      await api.mutate('tariffs.rename', { id: night.id, name: 'Nachttarif (alt)' })

      expect(await detail(night)).toMatchObject({ name: 'Nachttarif (alt)', archived: true })
    })

    it('brings an archived Tariff back', async () => {
      await api.mutate('tariffs.setArchived', { id: night.id, archived: false })

      await api.mutate('assignments.setTariff', { id: assignmentId, tariffId: night.id })
      const customer = await api.query<{ assignments: Row[] }>('customers.get', { id: customerId })
      expect(customer.assignments).toMatchObject([{ tariff: { name: 'Nachttarif (alt)' } }])
    })
  })
})
