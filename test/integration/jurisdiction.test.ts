import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { refusalToStart } from '../../src/server/instance.ts'
import { invoicing } from '../../src/server/invoicing/invoices.ts'
import { germany } from '../../src/server/jurisdiction/germany.ts'
import type { Jurisdiction } from '../../src/server/jurisdiction/jurisdiction.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { fictional } from '../support/fictional-jurisdiction.ts'
import { operatorMasterData } from '../support/operator.ts'
import { textOf } from '../support/pdf.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * The recorded CitrineOS with its OCPP 1.6 Transaction moved to 11 December
 * 2026 (7.250 kWh), and a second one of the same Authorization that starts on
 * 31 December at 23:30 in Berlin and ends on 1 January at 01:10 (20 kWh): its
 * end day lies in the next year.
 */
function decemberCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  tables.Transactions.push({
    ...recorded,
    id: 70,
    transactionId: '70',
    startTime: '2026-12-31T22:30:00.000Z',
    endTime: '2027-01-01T00:10:00.000Z',
    totalKwh: 20,
    StartTransaction: { meterStart: 1_507_250 },
    StopTransaction: { meterStop: 1_527_250, idTokenValue: null },
  })
  return citrineosAdapter(fakeHasura('2.1.0', tables).transport)
}

const december = { from: '2026-12-01', to: '2026-12-31' }

type Invoice = {
  id: string
  state: 'draft' | 'issued'
  number: string | null
  lines: { amountCents: number | null }[]
  totals: {
    grossCents: number
    vatCents: number
    netCents: number
    vatBreakdown: { rateBasisPoints: number; grossCents: number; vatCents: number }[]
  }
  taxRegime: { code: string; chargesVat: boolean }
  issueBlockedBy: string[]
  missingReferenceValues: { series: string; day: string }[]
}

type Series = {
  key: string
  unit: string
  dating: string
  isVatRate: boolean
  shipped: { validFrom: string; value: number }[]
  current: { value: number; overrideId: string | null } | null
  overrides: {
    id: string
    validFrom: string
    value: number
    reason: string
    createdBy: string
    createdAt: string
    removedBy: string | null
    removedAt: string | null
    shipped: { validFrom: string; value: number | null }[]
    differs: boolean
  }[]
}

/**
 * An instance with the two December Transactions copied, a Customer they are
 * assigned to, a price of 0.4567 per kWh and an Operator, ready for a Draft.
 */
async function instanceWithTransactions(jurisdiction?: Jurisdiction) {
  const t: TestApp = await startTestApp({ citrineos: decemberCitrineos(), jurisdiction })
  t.provider.signInAs(erika)
  const browser = t.openBrowser()
  await browser.get('/auth/login')
  const api: Api = apiOf(t.app, browser)
  await api.mutate('sync.run')

  const customer = await api.mutate<{ id: string }>('customers.create', {
    kind: 'private',
    name: 'Erika Mustermann',
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
  })
  const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
  const card = authorizations.find((each) => each.label === 'Testkarte Blau')
  await api.mutate('assignments.create', {
    customerId: customer.id,
    authorizationId: card?.id,
    validFrom: '2026-01-01',
  })
  const tariffs = await api.query<{ id: string; isDefault: boolean }[]>('tariffs.list')
  await api.mutate('priceVersions.create', {
    tariffId: tariffs.find((tariff) => tariff.isDefault)?.id,
    validFrom: '2026-01-01',
    energyPrice: '0.4567',
  })
  await api.mutate('operator.save', operatorMasterData())

  return {
    t,
    api,
    customerId: customer.id,
    createDraft: async (period = december) =>
      (
        await api.mutate<{ id: string }>('invoices.createDraft', {
          customerId: customer.id,
          period,
        })
      ).id,
    invoice: (id: string) => api.query<Invoice>('invoices.get', { id }),
    browser,
    series: async (key: string) => {
      const all = await api.query<Series[]>('referenceValues.list')
      const found = all.find((each) => each.key === key)
      if (!found) throw new Error(`no series ${key}`)
      return found
    },
    async pdfText(path: string) {
      const response = await t.app.inject({ method: 'GET', url: path, cookies: browser.cookies() })
      expect(response.statusCode).toBe(200)
      return textOf(response.rawPayload)
    },
  }
}

type Instance = Awaited<ReturnType<typeof instanceWithTransactions>>

describe('the Tax Regime', () => {
  let i: Instance
  let draftId: string
  beforeAll(async () => {
    i = await instanceWithTransactions()
  })
  afterAll(() => i.t.stop())

  it('is the first one of the Jurisdiction while the Operator has chosen none', async () => {
    expect(await i.api.query('taxRegime.get')).toMatchObject({
      regimes: [
        { code: 'regularVat', chargesVat: true },
        { code: 'kleinunternehmer', chargesVat: false },
      ],
      initial: 'regularVat',
      current: 'regularVat',
      settings: [],
    })
  })

  it('is a dated setting of the Operator, and only a regime of the Jurisdiction', async () => {
    await i.api.mutate('taxRegime.set', { validFrom: '2027-01-01', taxRegime: 'kleinunternehmer' })
    await expect(
      i.api.mutate('taxRegime.set', { validFrom: '2027-06-01', taxRegime: 'levyFree' }),
    ).rejects.toThrow('notFound')

    // The clock of the test stands at 1 March 2027.
    expect(await i.api.query('taxRegime.get')).toMatchObject({
      current: 'kleinunternehmer',
      settings: [{ validFrom: '2027-01-01', taxRegime: 'kleinunternehmer' }],
    })
  })

  describe('where the Transactions of a period fall under two Tax Regimes', () => {
    type Created = { id: string; drafts: { id: string }[] }
    const build = () =>
      i.api.mutate<Created>('invoices.createDraft', { customerId: i.customerId, period: december })
    const periodOf = async (id: string) =>
      (await i.api.query<{ period: { from: string; to: string } }>('invoices.get', { id })).period
    let old: string
    let fresh: string

    it('gives one Draft per regime, the later one for the switch day alone when the period ends before it', async () => {
      // One Transaction ends on 11 December, the other, which starts on 31
      // December, on 1 January: the end day decides.
      const { drafts } = await build()
      expect(drafts).toHaveLength(2)
      ;[old, fresh] = drafts.map((draft) => draft.id) as [string, string]

      expect(await i.invoice(old)).toMatchObject({
        taxRegime: { code: 'regularVat', chargesVat: true },
        totals: { grossCents: 331, vatCents: 53, netCents: 278 },
        issueBlockedBy: [],
      })
      expect(await periodOf(old)).toEqual(december)
      // It is not left to the January run.
      expect(await i.invoice(fresh)).toMatchObject({
        taxRegime: { code: 'kleinunternehmer', chargesVat: false },
        lines: [{ amountCents: 913 }],
        totals: { grossCents: 913, vatCents: 0, netCents: 913 },
        issueBlockedBy: [],
      })
      expect(await periodOf(fresh)).toEqual({ from: '2027-01-01', to: '2027-01-01' })
    })

    it('keeps a refresh within the regime of the Draft', async () => {
      const [line] = (
        await i.api.query<{ lines: { transactionId: string }[] }>('invoices.get', { id: fresh })
      ).lines
      // The Draft goes with its last line; its Transaction is Uninvoiced again.
      await i.api.mutate('invoices.removeLine', { id: fresh, transactionId: line?.transactionId })

      expect(await i.invoice(old)).toMatchObject({ refreshable: 0, issueBlockedBy: [] })
      expect(await i.api.mutate('invoices.refresh', { id: old })).toEqual({ added: 0 })
    })

    it('creates the missing Draft when Drafts are next built', async () => {
      const { drafts } = await build()
      expect(drafts).toHaveLength(1)
      fresh = drafts[0]?.id ?? ''
      expect(await periodOf(fresh)).toEqual({ from: '2027-01-01', to: '2027-01-01' })

      await i.api.mutate('invoices.deleteDraft', { id: old })
      await i.api.mutate('invoices.deleteDraft', { id: fresh })
    })
  })

  it('takes a Draft within one Tax Regime at the switch', async () => {
    const id = await i.createDraft({ from: '2026-12-01', to: '2026-12-30' })

    expect(await i.invoice(id)).toMatchObject({
      taxRegime: { code: 'regularVat', chargesVat: true },
      totals: { grossCents: 331, vatCents: 53, netCents: 278 },
    })
    await i.api.mutate('invoices.deleteDraft', { id })
  })

  it('can be taken back, and chosen from an earlier day', async () => {
    await i.api.mutate('taxRegime.remove', { validFrom: '2027-01-01' })
    await expect(i.api.mutate('taxRegime.remove', { validFrom: '2027-01-01' })).rejects.toThrow(
      'notFound',
    )
    await i.api.mutate('taxRegime.set', { validFrom: '2026-12-01', taxRegime: 'regularVat' })
    // A choice for the same day replaces the one before.
    await i.api.mutate('taxRegime.set', { validFrom: '2026-12-01', taxRegime: 'kleinunternehmer' })

    expect(await i.api.query('taxRegime.get')).toMatchObject({
      settings: [{ validFrom: '2026-12-01', taxRegime: 'kleinunternehmer' }],
    })
  })

  describe('Kleinunternehmer', () => {
    it('gives a Draft one total, with no VAT, and the entered price as the price', async () => {
      draftId = await i.createDraft()

      expect(await i.invoice(draftId)).toMatchObject({
        taxRegime: { code: 'kleinunternehmer', chargesVat: false },
        lines: [{ amountCents: 331 }, { amountCents: 913 }],
        totals: { grossCents: 1244, vatCents: 0, netCents: 1244, vatBreakdown: [] },
        issueBlockedBy: [],
      })
    })

    it('still needs a tax identifier of the Operator: the reduced list holds it', async () => {
      await i.api.mutate(
        'operator.save',
        operatorMasterData({ taxIdentifiers: { steuernummer: '', ustIdNr: '' } }),
      )
      expect((await i.invoice(draftId)).issueBlockedBy).toEqual(['operatorTaxIdentifier'])

      await i.api.mutate('operator.save', operatorMasterData())
      expect((await i.invoice(draftId)).issueBlockedBy).toEqual([])
    })

    it('issues an Invoice that shows one total and the § 19 notice, and no rate or tax amount anywhere', async () => {
      await i.api.mutate('invoices.issue', { id: draftId })
      const text = await i.pdfText(`/files/invoices/${draftId}/invoice.pdf`)

      expect(text).toContain('Gesamtbetrag 12,44 €')
      expect(text).toContain('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.')
      const rest = text.replace('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', '')
      expect(rest).not.toContain('%')
      expect(rest).not.toMatch(/Umsatzsteuer|USt\.|brutto|netto/i)
      // The reduced mandatory content: both parties, the tax identifier, date, quantity and type.
      expect(text).toContain('Steuernummer: 12/345/67890')
      expect(text).toContain('Rechnungsdatum 01.03.2027')
      expect(text).toContain('Lieferung von Ladestrom')
      expect(text).toContain('20,000')
    })

    it('freezes the Tax Regime and the Jurisdiction on the Invoice, and no VAT rate on its lines', async () => {
      const { rows } = await i.t.database.pool.query(
        `SELECT i.jurisdiction, i.tax_regime, i.total_gross_cents, i.total_vat_cents, i.vat_breakdown,
                i.overrides_used, l.vat_category, l.vat_rate_basis_points
           FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id
          WHERE i.id = $1 ORDER BY l.position`,
        [draftId],
      )

      const frozen = {
        jurisdiction: 'DE',
        tax_regime: 'kleinunternehmer',
        total_gross_cents: 1244,
        total_vat_cents: 0,
        vat_breakdown: [],
        overrides_used: [],
        vat_category: 'E',
        vat_rate_basis_points: null,
      }
      expect(rows).toEqual([frozen, frozen])
    })

    it('keeps the issued Invoice as it is when the Tax Regime changes afterwards', async () => {
      await i.api.mutate('taxRegime.remove', { validFrom: '2026-12-01' })

      expect(await i.invoice(draftId)).toMatchObject({
        state: 'issued',
        taxRegime: { code: 'kleinunternehmer', chargesVat: false },
        totals: { grossCents: 1244, vatCents: 0, netCents: 1244 },
      })
    })

    it('is cancelled as it was taxed, whatever the Tax Regime is by then: no rate, no tax amount', async () => {
      const { id } = await i.api.mutate<{ id: string }>('invoices.cancel', {
        id: draftId,
        reason: 'Falscher Kunde',
      })
      const text = await i.pdfText(`/files/invoices/${id}/invoice.pdf`)

      expect(text).toContain('Stornorechnung zur Rechnung Nr. RE-2027-0001 vom 01.03.2027.')
      expect(text).toContain('Gesamtbetrag -12,44 €')
      expect(text).toContain('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.')
      const rest = text.replace('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.', '')
      expect(rest).not.toContain('%')
      expect(rest).not.toMatch(/Umsatzsteuer|USt\.|brutto|netto/i)
    })
  })
})

describe('Reference Values and Overrides', () => {
  let i: Instance
  let draftId: string
  let overrideId: string
  beforeAll(async () => {
    i = await instanceWithTransactions()
    draftId = await i.createDraft()
  })
  afterAll(() => i.t.stop())

  it('show each Reference Value the release ships', async () => {
    expect(await i.api.query('referenceValues.list')).toMatchObject([
      {
        key: 'vatRate',
        unit: 'percent',
        dating: 'fromDay',
        isVatRate: true,
        shipped: [{ validFrom: '2021-01-01', value: 1900 }],
        current: { value: 1900, overrideId: null },
        overrides: [],
      },
      {
        key: 'strompreispauschale',
        unit: 'pricePerKwh',
        dating: 'calendarYear',
        isVatRate: false,
        shipped: [{ validFrom: '2026-01-01', value: 3400 }],
        // The clock stands in 2027, for which no value is shipped.
        current: null,
        overrides: [],
      },
      { key: 'retentionInvoice', unit: 'years', current: { value: 8, overrideId: null } },
      { key: 'retentionChargingReceipt', unit: 'years', current: { value: 6, overrideId: null } },
    ])
  })

  it('price a Draft with the shipped VAT rate', async () => {
    expect((await i.invoice(draftId)).totals).toEqual({
      grossCents: 1244,
      vatCents: 199,
      netCents: 1045,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 1900, grossCents: 1244, vatCents: 199, netCents: 1045 },
      ],
    })
  })

  it('take an Override: a dated value with a reason, recorded with the User and the time', async () => {
    ;({ id: overrideId } = await i.api.mutate<{ id: string }>('referenceValues.createOverride', {
      series: 'vatRate',
      validFrom: '2026-12-20',
      value: 700,
      reason: 'Befristete Senkung, BGBl. 2026 I Nr. 400',
    }))

    const vatRate = await i.series('vatRate')
    expect(vatRate.current).toEqual({ value: 700, overrideId })
    expect(vatRate.overrides).toEqual([
      {
        id: overrideId,
        validFrom: '2026-12-20',
        value: 700,
        reason: 'Befristete Senkung, BGBl. 2026 I Nr. 400',
        createdBy: 'Erika Mustermann',
        createdAt: '2027-03-01T08:00:00.000Z',
        removedBy: null,
        removedAt: null,
        // The shipped value stands beside the Override, and the difference is shown.
        shipped: [{ validFrom: '2026-12-20', value: 1900 }],
        differs: true,
      },
    ])
  })

  it('refuse an Override without a reason, a second one for the same day, and one of an unknown series', async () => {
    const override = { series: 'vatRate', validFrom: '2026-12-20', value: 1600, reason: 'Test' }

    await expect(
      i.api.mutate('referenceValues.createOverride', { ...override, reason: '  ' }),
    ).rejects.toThrow()
    await expect(i.api.mutate('referenceValues.createOverride', override)).rejects.toThrow(
      'overrideExists',
    )
    await expect(
      i.api.mutate('referenceValues.createOverride', { ...override, series: 'disclosureText' }),
    ).rejects.toThrow('notFound')
    // Only numbers can be overridden.
    await expect(
      i.api.mutate('referenceValues.createOverride', { ...override, value: 'sieben' }),
    ).rejects.toThrow()
    expect((await i.series('vatRate')).overrides).toHaveLength(1)
  })

  it('fill in a missing Reference Value, for a calendar year where the series is dated by year', async () => {
    await expect(
      i.api.mutate('referenceValues.createOverride', {
        series: 'strompreispauschale',
        validFrom: '2027-06-01',
        value: 3600,
        reason: 'BMF-Schreiben für 2027',
      }),
    ).rejects.toThrow('overrideNotForAYear')
    await i.api.mutate('referenceValues.createOverride', {
      series: 'strompreispauschale',
      validFrom: '2027-01-01',
      value: 3600,
      reason: 'BMF-Schreiben für 2027',
    })

    expect(await i.series('strompreispauschale')).toMatchObject({
      current: { value: 3600 },
      overrides: [
        { value: 3600, shipped: [{ validFrom: '2027-01-01', value: null }], differs: true },
      ],
    })
  })

  it('are followed by a Draft: the end day of a Transaction decides its VAT rate', async () => {
    expect((await i.invoice(draftId)).totals).toEqual({
      grossCents: 1244,
      vatCents: 113,
      netCents: 1131,
      // Two VAT rates on one Invoice give one VAT block per rate.
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 700, grossCents: 913, vatCents: 60, netCents: 853 },
        { category: 'S', rateBasisPoints: 1900, grossCents: 331, vatCents: 53, netCents: 278 },
      ],
    })
  })

  describe('and a Tax Regime that switches under a Draft', () => {
    type Draft = {
      id: string
      state: string
      period: { from: string; to: string }
      taxRegime: { code: string }
      lines: { amountCents: number }[]
      issueBlockedBy: string[]
    }
    const drafts = async () => {
      const listed = await i.api.query<{ id: string; state: string }[]>('invoices.list')
      const found = await Promise.all(
        listed
          .filter((each) => each.state === 'draft')
          .map(({ id }) => i.api.query<Draft>('invoices.get', { id })),
      )
      return found.sort((a, b) => a.period.from.localeCompare(b.period.from))
    }

    it('split the Draft: one per regime, the later one for the switch day alone when the period ends before it', async () => {
      await i.api.mutate('taxRegime.set', {
        validFrom: '2027-01-01',
        taxRegime: 'kleinunternehmer',
      })

      // One Transaction ended on 11 December, the other on 1 January.
      expect(await drafts()).toMatchObject([
        {
          id: draftId,
          period: december,
          taxRegime: { code: 'regularVat' },
          lines: [{ amountCents: 331 }],
          issueBlockedBy: [],
        },
        {
          period: { from: '2027-01-01', to: '2027-01-01' },
          taxRegime: { code: 'kleinunternehmer' },
          lines: [{ amountCents: 913 }],
          issueBlockedBy: [],
        },
      ])
    })

    it('join the Drafts again when the choice is taken back', async () => {
      await i.api.mutate('taxRegime.remove', { validFrom: '2027-01-01' })

      expect(await drafts()).toMatchObject([
        { id: draftId, period: december, lines: [{}, {}], issueBlockedBy: [] },
      ])
    })

    it('cut the period of each Draft to the days its regime was in force', async () => {
      await i.api.mutate('taxRegime.set', {
        validFrom: '2026-12-20',
        taxRegime: 'kleinunternehmer',
      })

      expect(await drafts()).toMatchObject([
        {
          id: draftId,
          period: { from: '2026-12-01', to: '2026-12-19' },
          taxRegime: { code: 'regularVat' },
          lines: [{ amountCents: 331 }],
          issueBlockedBy: [],
        },
        {
          period: { from: '2026-12-20', to: '2026-12-31' },
          taxRegime: { code: 'kleinunternehmer' },
          lines: [{ amountCents: 913 }],
          issueBlockedBy: [],
        },
      ])

      // A refresh still finds the Draft: it was requested for December.
      expect(await i.api.mutate('invoices.refresh', { id: draftId })).toEqual({ added: 0 })
      await i.api.mutate('taxRegime.remove', { validFrom: '2026-12-20' })
      expect(await drafts()).toMatchObject([{ id: draftId, period: december, lines: [{}, {}] }])
    })
  })

  it('are recorded at Issue, internally: which values came from an Override', async () => {
    await i.api.mutate('invoices.issue', { id: draftId })

    const { rows } = await i.t.database.pool.query(
      'SELECT overrides_used FROM invoices WHERE id = $1',
      [draftId],
    )
    expect(rows).toEqual([{ overrides_used: [{ series: 'vatRate', overrideId, value: 700 }] }])
  })

  it('print nothing about an Override: the Invoice shows one VAT block per rate and no more', async () => {
    const text = await i.pdfText(`/files/invoices/${draftId}/invoice.pdf`)

    expect(text).toContain('Gesamtbetrag (brutto) 12,44 €')
    expect(text).toContain(
      'davon zu 7 % (brutto) 9,13 € darin enthaltene Umsatzsteuer (7 %) 0,60 € Nettobetrag zu 7 % 8,53 €',
    )
    expect(text).toContain(
      'davon zu 19 % (brutto) 3,31 € darin enthaltene Umsatzsteuer (19 %) 0,53 € Nettobetrag zu 19 % 2,78 €',
    )
    expect(text).not.toMatch(/Überschreibung|Override|Befristete Senkung|Referenzwert/)
  })

  it('record the User and the time of a removal, and keep the removed Override as a record', async () => {
    i.t.advanceClock(60 * 60 * 1000)
    await i.api.mutate('referenceValues.removeOverride', { id: overrideId })
    await expect(
      i.api.mutate('referenceValues.removeOverride', { id: overrideId }),
    ).rejects.toThrow('notFound')

    const vatRate = await i.series('vatRate')
    expect(vatRate.current).toEqual({ value: 1900, overrideId: null })
    expect(vatRate.overrides).toMatchObject([
      {
        id: overrideId,
        createdBy: 'Erika Mustermann',
        createdAt: '2027-03-01T08:00:00.000Z',
        removedBy: 'Erika Mustermann',
        removedAt: '2027-03-01T09:00:00.000Z',
      },
    ])
  })

  it('leave an issued Invoice as it was when the Override is removed', async () => {
    expect((await i.invoice(draftId)).totals).toMatchObject({ grossCents: 1244, vatCents: 113 })
  })

  it('can be created again for a day whose Override was removed', async () => {
    await i.api.mutate('referenceValues.createOverride', {
      series: 'vatRate',
      validFrom: '2026-12-20',
      value: 1900,
      reason: 'Wie ausgeliefert',
    })

    const inForce = (await i.series('vatRate')).overrides.filter((each) => !each.removedAt)
    expect(inForce).toMatchObject([{ value: 1900, differs: false }])
  })

  it('are never deleted or changed in the database, but for the one removal', async () => {
    const { pool } = i.t.database

    await expect(pool.query('DELETE FROM overrides')).rejects.toThrow(/cannot be deleted/)
    await expect(pool.query('UPDATE overrides SET value = 1')).rejects.toThrow(/cannot be changed/)
    await expect(
      pool.query('UPDATE overrides SET removed_at = NULL, removed_by = NULL WHERE id = $1', [
        overrideId,
      ]),
    ).rejects.toThrow(/cannot be changed/)
  })
})

describe('the fictional Jurisdiction', () => {
  let i: Instance
  let draftId: string
  beforeAll(async () => {
    i = await instanceWithTransactions(fictional)
  })
  afterAll(() => i.t.stop())

  it('gives the UI its currency and its tax identifiers', async () => {
    expect(await i.api.query('session.me')).toMatchObject({
      jurisdiction: {
        code: 'ZZ',
        currency: 'XTS',
        operatorTaxIdentifiers: [{ scheme: 'registryNumber' }],
        customerTaxIdentifiers: [],
      },
    })
  })

  it('holds the tax identifiers it declares for the Operator, and no others', async () => {
    // The German Steuernummer of the saved master data is not one of Testland.
    expect(await i.api.query('operator.get')).toMatchObject({
      taxIdentifiers: { registryNumber: '' },
    })

    await i.api.mutate(
      'operator.save',
      operatorMasterData({ taxIdentifiers: { registryNumber: 'R-4711', steuernummer: '1/2/3' } }),
    )
    const { rows } = await i.t.database.pool.query('SELECT tax_identifiers FROM operator')
    expect(rows).toEqual([{ tax_identifiers: [{ scheme: 'registryNumber', value: 'R-4711' }] }])
  })

  it('refuses a tax identifier it does not declare for a Customer', async () => {
    await expect(
      i.api.mutate('customers.create', {
        kind: 'business',
        name: 'Beispiel GmbH',
        street: '',
        postalCode: '',
        city: '',
        country: 'DE',
        taxIdentifiers: [{ scheme: 'ustIdNr', value: 'DE123456789' }],
      }),
    ).rejects.toThrow()
  })

  it('has its own Tax Regimes and Reference Values', async () => {
    expect(await i.api.query('taxRegime.get')).toMatchObject({
      regimes: [{ code: 'standard' }, { code: 'levyFree' }],
      current: 'standard',
    })
    expect(
      (await i.api.query<Series[]>('referenceValues.list')).map(({ key, shipped }) => [
        key,
        shipped.map(({ value }) => value),
      ]),
    ).toEqual([
      ['levyRate', [1000, 1250]],
      ['officialPrice', [2500]],
      ['retentionInvoice', [5]],
      ['retentionChargingReceipt', [3]],
    ])
  })

  it('prices a Draft with its rates: the end day decides, and each rate has a VAT block', async () => {
    draftId = await i.createDraft()

    expect(await i.invoice(draftId)).toMatchObject({
      taxRegime: { code: 'standard', chargesVat: true },
      totals: {
        grossCents: 1244,
        vatCents: 131,
        netCents: 1113,
        vatBreakdown: [
          { category: 'S', rateBasisPoints: 1000, grossCents: 331, vatCents: 30, netCents: 301 },
          { category: 'S', rateBasisPoints: 1250, grossCents: 913, vatCents: 101, netCents: 812 },
        ],
      },
    })
  })

  it('makes mandatory what its Tax Regime names: no address of the Customer, no tax identifier', async () => {
    await i.api.mutate('customers.update', {
      id: i.customerId,
      kind: 'private',
      name: 'Erika Mustermann',
      street: '',
      postalCode: '',
      city: '',
      country: '',
    })
    await i.api.mutate('operator.save', operatorMasterData({ taxIdentifiers: {} }))

    expect((await i.invoice(draftId)).issueBlockedBy).toEqual([])
  })

  it('checks a number format its own way', async () => {
    const range = { range: 'invoice', withYear: true, counterDigits: 4, nextCounter: 1 }

    await expect(i.api.mutate('numberRanges.save', { ...range, prefix: '' })).rejects.toThrow(
      'numberFormatNotAllowed',
    )
    await i.api.mutate('numberRanges.save', { ...range, prefix: 'TL' })
    // The check is on the Invoice range of Testland only.
    await i.api.mutate('numberRanges.save', { ...range, range: 'chargingReceipt', prefix: '' })
  })

  it('is recorded on the issued Invoice, with its currency and its Tax Regime', async () => {
    await i.api.mutate('invoices.issue', { id: draftId })

    const { rows } = await i.t.database.pool.query(
      'SELECT number, jurisdiction, currency, tax_regime FROM invoices WHERE id = $1',
      [draftId],
    )
    expect(rows).toEqual([
      { number: 'TL-2027-0001', jurisdiction: 'ZZ', currency: 'XTS', tax_regime: 'standard' },
    ])
  })

  it('words the Invoice with its rates, its currency and its disclosure text', async () => {
    const text = await i.pdfText(`/files/invoices/${draftId}/invoice.pdf`)

    expect(text).toContain('Gesamtbetrag (brutto) 12,44 XTS')
    expect(text).toContain('darin enthaltene Umsatzsteuer (10 %) 0,30 XTS')
    expect(text).toContain('darin enthaltene Umsatzsteuer (12,5 %) 1,01 XTS')
    expect(text).toContain('Die Mengen stammen vom Zähler der Ladestation SIM-16 in Testland.')
    expect(text).not.toContain('€')
    expect(text).not.toContain('19 %')
  })

  it('names its correction document its own way, on the document and on its file', async () => {
    const { id } = await i.api.mutate<{ id: string }>('invoices.cancel', {
      id: draftId,
      reason: 'Falscher Kunde',
    })
    const response = await i.t.app.inject({
      method: 'GET',
      url: `/files/invoices/${id}/invoice.pdf`,
      cookies: i.browser.cookies(),
    })
    const text = await textOf(response.rawPayload)

    expect(response.headers['content-disposition']).toBe(
      'inline; filename="Rücknahmebeleg-TL-2027-0002.pdf"',
    )
    expect(text).toContain('Rücknahmebeleg')
    expect(text).toContain('Gesamtbetrag (brutto) -12,44 XTS')
    expect(text).not.toContain('Stornorechnung')
    const { rows } = await i.t.database.pool.query(
      'SELECT jurisdiction, currency, tax_regime FROM invoices WHERE id = $1',
      [id],
    )
    expect(rows).toEqual([{ jurisdiction: 'ZZ', currency: 'XTS', tax_regime: 'standard' }])
  })

  describe('once the first document is issued', () => {
    it('lets the service start with the same Jurisdiction and time zone', async () => {
      expect(
        await refusalToStart(i.t.database.db, { timeZone, jurisdiction: 'ZZ' }),
      ).toBeUndefined()
    })

    it('refuses to start with a different Jurisdiction', async () => {
      expect(await refusalToStart(i.t.database.db, { timeZone, jurisdiction: 'DE' })).toMatch(
        /JURISDICTION is DE.*issued with ZZ/,
      )
    })

    it('refuses to start with a different time zone', async () => {
      expect(
        await refusalToStart(i.t.database.db, { timeZone: 'America/New_York', jurisdiction: 'ZZ' }),
      ).toMatch(/TIME_ZONE is America\/New_York.*issued with Europe\/Berlin/)
    })
  })
})

describe('a Reference Value that has neither a shipped value nor an Override', () => {
  // A release of Testland that ships its levy rate from 2027 on only.
  const lateRates: Jurisdiction = {
    ...fictional,
    vatRate: { ...fictional.vatRate, shipped: [{ validFrom: '2027-01-01', value: 1250 }] },
  }
  let i: Instance
  let draftId: string
  beforeAll(async () => {
    i = await instanceWithTransactions(lateRates)
    draftId = await i.createDraft()
  })
  afterAll(() => i.t.stop())

  it('blocks Issue, with the reason shown: which value is missing, and for which day', async () => {
    expect(await i.invoice(draftId)).toMatchObject({
      issueBlockedBy: ['referenceValueMissing'],
      missingReferenceValues: [
        { series: 'levyRate', name: { de: 'Abgabensatz', en: 'Levy rate' }, day: '2026-12-11' },
      ],
    })
    await expect(i.api.mutate('invoices.issue', { id: draftId })).rejects.toThrow('issueBlocked')
    expect((await i.invoice(draftId)).state).toBe('draft')
  })

  it('still shows the Draft, with a VAT block for the line whose rate is known', async () => {
    expect((await i.invoice(draftId)).totals).toMatchObject({
      grossCents: 1244,
      vatBreakdown: [{ rateBasisPoints: 1250, grossCents: 913 }],
    })
  })

  it('no longer blocks once an Override fills it in, which keeps winning over a later shipped value', async () => {
    await i.api.mutate('referenceValues.createOverride', {
      series: 'levyRate',
      validFrom: '2026-12-01',
      value: 900,
      reason: 'Amtsblatt 2026, Seite 12',
    })

    expect(await i.invoice(draftId)).toMatchObject({
      issueBlockedBy: [],
      missingReferenceValues: [],
      totals: {
        grossCents: 1244,
        vatBreakdown: [{ rateBasisPoints: 900, grossCents: 1244 }],
      },
    })
    // The shipped values stand beside it: none at first, another one from 2027.
    expect((await i.series('levyRate')).overrides).toMatchObject([
      {
        shipped: [
          { validFrom: '2026-12-01', value: null },
          { validFrom: '2027-01-01', value: 1250 },
        ],
        differs: true,
      },
    ])
    await i.api.mutate('invoices.issue', { id: draftId })
    expect((await i.invoice(draftId)).state).toBe('issued')
  })
})

describe('before the first document is issued', () => {
  let i: Instance
  beforeAll(async () => {
    i = await instanceWithTransactions()
  })
  afterAll(() => i.t.stop())

  it('the service starts with any Jurisdiction and any time zone', async () => {
    expect(
      await refusalToStart(i.t.database.db, { timeZone: 'Pacific/Pago_Pago', jurisdiction: 'ZZ' }),
    ).toBeUndefined()
  })

  it('a changed time zone re-derives every day from the stored timestamps', async () => {
    // 11 December 2026, 03:13 UTC is the 11th in Berlin and still the 10th in Pago Pago.
    const instance = { now: () => new Date('2027-03-01T08:00:00Z'), jurisdiction: germany }
    const inBerlin = invoicing(i.t.database.db, { ...instance, timeZone })
    const inPagoPago = invoicing(i.t.database.db, { ...instance, timeZone: 'Pacific/Pago_Pago' })
    const the10th = { from: '2026-12-10', to: '2026-12-10' }
    const the11th = { from: '2026-12-11', to: '2026-12-11' }

    await expect(inBerlin.createDraftsFor(i.customerId, the10th)).rejects.toThrow(
      'noTransactionsForDraft',
    )
    await expect(inPagoPago.createDraftsFor(i.customerId, the11th)).rejects.toThrow(
      'noTransactionsForDraft',
    )
    const [{ id } = { id: '' }] = await inPagoPago.createDraftsFor(i.customerId, the10th)
    expect((await inPagoPago.get(id)).lines).toHaveLength(1)
    await inPagoPago.deleteDraft(id)
    // The Assignment and the Price Version are calendar dates and did not move.
    expect(
      (await inBerlin.get((await inBerlin.createDraftsFor(i.customerId, the11th))[0]?.id ?? ''))
        .lines,
    ).toHaveLength(1)
  })
})

describe('a Draft under a Tax Regime without VAT, in the fictional Jurisdiction', () => {
  let i: Instance
  let draftId: string
  const lines = async () =>
    (await i.api.query<{ lines: { transactionId: string }[] }>('invoices.get', { id: draftId }))
      .lines
  beforeAll(async () => {
    i = await instanceWithTransactions(fictional)
    await i.api.mutate('taxRegime.set', { validFrom: '2026-01-01', taxRegime: 'levyFree' })
    // This Tax Regime of Testland makes the registry number of the Operator mandatory.
    await i.api.mutate(
      'operator.save',
      operatorMasterData({ taxIdentifiers: { registryNumber: 'R-4711' } }),
    )
    draftId = await i.createDraft()
  })
  afterAll(() => i.t.stop())

  it('loses a line that is removed and says that a refresh would pull it in', async () => {
    const [first] = await lines()
    await i.api.mutate('invoices.removeLine', { id: draftId, transactionId: first?.transactionId })

    expect(await i.invoice(draftId)).toMatchObject({
      taxRegime: { code: 'levyFree', chargesVat: false },
      lines: [{ amountCents: 913 }],
      totals: { grossCents: 913, vatCents: 0, netCents: 913, vatBreakdown: [] },
      refreshable: 1,
    })
  })

  it('takes the Transaction back by a refresh, priced without VAT', async () => {
    expect(await i.api.mutate('invoices.refresh', { id: draftId })).toEqual({ added: 1 })

    expect(await i.invoice(draftId)).toMatchObject({
      lines: [{ amountCents: 331 }, { amountCents: 913 }],
      totals: { grossCents: 1244, vatCents: 0, netCents: 1244, vatBreakdown: [] },
      refreshable: 0,
      issueBlockedBy: [],
    })
  })

  it('keeps the lines of its Tax Regime when the regime switches: the others go onto a Draft of their own', async () => {
    await i.api.mutate('taxRegime.set', { validFrom: '2027-01-01', taxRegime: 'standard' })

    // The Transaction that ended on 1 January has left it.
    const listed = await i.api.query<{ id: string; state: string }[]>('invoices.list')
    expect(listed.filter((each) => each.state === 'draft')).toHaveLength(2)
    expect(await i.invoice(draftId)).toMatchObject({
      taxRegime: { code: 'levyFree' },
      totals: { grossCents: 331, vatCents: 0 },
      issueBlockedBy: [],
    })
  })
})
