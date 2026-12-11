import { createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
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
 * 2026 (7.250 kWh), and more of the same Authorization: 10 November 2026 (4
 * kWh), 20 December 2026 (20 kWh) and 15 January 2027 (10 kWh).
 */
function winterCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  const charge = (id: number, day: string, meterStartWh: number, wh: number) => {
    const row: Row = {
      ...recorded,
      id,
      transactionId: String(id),
      startTime: `${day}T10:00:00.000Z`,
      endTime: `${day}T12:00:00.000Z`,
      totalKwh: wh / 1000,
      StartTransaction: { meterStart: meterStartWh },
      StopTransaction: { meterStop: meterStartWh + wh, idTokenValue: null },
    }
    tables.Transactions.push(row)
    return row
  }
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    november: charge(69, '2026-11-10', 1_400_000, 4_000),
    december: charge(70, '2026-12-20', 1_507_250, 20_000),
    january: charge(71, '2027-01-15', 1_527_250, 10_000),
  }
}

type Named = { id: string; number: string; issuedOn: string }
type Receipt = {
  id: string
  state: string
  number: string | null
  issuedOn: string | null
  pdfSha256: string | null
  lines: { transactionId: string; quantity: string | null; amountCents: number | null }[]
  totalCents: number | null
  withdrawal: { at: string; by: string | null; reason: string } | null
  replaces: Named | null
  replacedBy: Named | null
}
type Summary = { id: string; state: string; number: string | null }
type Transaction = { id: string; citrineosTransactionId: string; condition: string }

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

const december = { from: '2026-12-01', to: '2026-12-31' }
const november = { from: '2026-11-01', to: '2026-11-30' }
const january = { from: '2027-01-01', to: '2027-01-31' }
const hour = 60 * 60 * 1000

describe('the Withdrawal of a Charging Receipt', () => {
  const citrineos = winterCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  let customerId: string
  let assignmentId: string
  /** The Charging Receipt for December 2026, LB-2027-0001. */
  let first: string
  let original: Buffer
  let issued: Receipt

  const sql = (text: string, values: unknown[] = []) => t.database.pool.query(text, values)
  const transactions = () => api.query<Transaction[]>('transactions.list')
  const condition = async (citrineosTransactionId: string) =>
    (await transactions()).find((copy) => copy.citrineosTransactionId === citrineosTransactionId)
      ?.condition
  const receipt = (id: string) => api.query<Receipt>('chargingReceipts.get', { id })
  const list = () => api.query<Summary[]>('chargingReceipts.list')
  const createDraft = async (period: { from: string; to: string }) =>
    (await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', { assignmentId, period }))
      .ids[0] as string
  const issue = (id: string) => api.mutate('chargingReceipts.issue', { id })
  const withdraw = (id: string, reason: string) =>
    api.mutate('chargingReceipts.withdraw', { id, reason })
  const pdf = async (path: string) => {
    const response = await t.app.inject({ method: 'GET', url: path, cookies: browser.cookies() })
    return { status: response.statusCode, body: response.rawPayload }
  }
  const storedPdf = (id: string) => pdf(`/files/charging-receipts/${id}/charging-receipt.pdf`)
  const method = (name: string, validFrom: string | null = null) =>
    api.mutate('assignments.setCostBasisMethod', { id: assignmentId, validFrom, method: name })
  const nextNumber = async () =>
    (await api.query<{ range: string; nextNumber: string }[]>('numberRanges.list')).find(
      (each) => each.range === 'chargingReceipt',
    )?.nextNumber

  beforeAll(async () => {
    // 20 January 2027.
    t = await startTestApp({
      citrineos: citrineos.reader,
      startAt: new Date('2027-01-20T08:00:00Z'),
    })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    ;({ id: customerId } = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
      defaultBillingMode: 'receiptOnly',
    }))
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const cardId = authorizations.find((each) => each.label === 'Testkarte Blau')?.id as string
    ;({ id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId,
      authorizationId: cardId,
      validFrom: '2026-11-01',
      costBasis: { method: 'strompreispauschale' },
      vehicleReference: 'K-EM 1234 E',
    }))
    first = await createDraft(december)
    await issue(first)
    issued = await receipt(first)
    original = (await storedPdf(first)).body
  })

  afterAll(() => t.stop())

  it('needs a reason, and an issued Charging Receipt', async () => {
    await expect(withdraw(first, '   ')).rejects.toThrow()
    const draft = await createDraft(november)
    expect(await refusalOf(withdraw(draft, 'Falscher Zeitraum'))).toBe('notAnIssuedChargingReceipt')
    await api.mutate('chargingReceipts.deleteDraft', { id: draft })

    expect((await receipt(first)).state).toBe('issued')
    expect(issued).toMatchObject({ withdrawal: null, replaces: null, replacedBy: null })
  })

  it('records the reason, the User and the time, and marks the Charging Receipt as withdrawn', async () => {
    t.advanceClock(hour)

    await withdraw(first, 'Falsches Kennzeichen')

    const withdrawn = await receipt(first)
    expect(withdrawn).toMatchObject({
      state: 'withdrawn',
      number: 'LB-2027-0001',
      issuedOn: '2027-01-20',
      withdrawal: {
        at: '2027-01-20T09:00:00.000Z',
        by: 'Erika Mustermann',
        reason: 'Falsches Kennzeichen',
      },
    })
    expect((await list()).find((each) => each.id === first)?.state).toBe('withdrawn')
  })

  it('creates no document, no number and no negative lines', async () => {
    expect(await list()).toHaveLength(1)
    expect(await nextNumber()).toBe('LB-2027-0002')
    const withdrawn = await receipt(first)
    expect(withdrawn.lines).toEqual(issued.lines)
    expect(withdrawn.lines.map((line) => line.amountCents)).toEqual([247, 680])
    expect(withdrawn.totalCents).toBe(927)
    const { rows } = await sql(`SELECT count(*)::int AS lines FROM charging_receipt_lines`)
    expect(rows[0].lines).toBe(2)
  })

  it('keeps the withdrawn Charging Receipt downloadable, its PDF untouched', async () => {
    const stored = await storedPdf(first)

    expect(stored.status).toBe(200)
    expect(stored.body.equals(original)).toBe(true)
    expect(createHash('sha256').update(stored.body).digest('hex')).toBe(issued.pdfSha256)
    expect((await receipt(first)).pdfSha256).toBe(issued.pdfSha256)
    expect(await textOf(stored.body)).not.toContain('Ersetzt')
  })

  it('cannot be withdrawn again', async () => {
    expect(await refusalOf(withdraw(first, 'Noch einmal'))).toBe('chargingReceiptAlreadyWithdrawn')
    expect((await receipt(first)).withdrawal?.reason).toBe('Falsches Kennzeichen')
  })

  it('releases the Transactions, which are Unreceipted Transactions again and follow CitrineOS', async () => {
    expect(await condition('1')).toBe('unreceipted')
    expect(await condition('70')).toBe('unreceipted')

    // A correction in CitrineOS reaches the copy again: 21 kWh instead of 20.
    citrineos.december.StopTransaction = { meterStop: 1_528_250, idTokenValue: null }
    citrineos.december.totalKwh = 21
    await api.mutate('sync.run')
    expect(await condition('70')).toBe('unreceipted')
  })

  describe('a Charging Receipt for the same Assignment and period afterwards', () => {
    let second: string

    it('is a Draft that holds the released Transactions, and names the one it replaces', async () => {
      second = await createDraft(december)

      const draft = await receipt(second)
      expect(draft.state).toBe('draft')
      expect(draft.lines.map((line) => line.quantity)).toEqual(['7.250', '21.000'])
      expect(draft.replaces).toEqual({ id: first, number: 'LB-2027-0001', issuedOn: '2027-01-20' })
      expect(await condition('70')).toBe('onDraft')
      const preview = await pdf(`/files/charging-receipts/${second}/preview.pdf`)
      expect(await textOf(preview.body)).toContain(
        'Ersetzt Ladebeleg Nr. LB-2027-0001 vom 20.01.2027.',
      )
    })

    it('is no replacement where the period is another', async () => {
      const other = await createDraft(november)

      expect((await receipt(other)).replaces).toBeNull()
      const preview = await pdf(`/files/charging-receipts/${other}/preview.pdf`)
      expect(await textOf(preview.body)).not.toContain('Ersetzt')
      await api.mutate('chargingReceipts.deleteDraft', { id: other })
    })

    it('prints the replacement note with number and date of the withdrawn one, and the Customer Number', async () => {
      await issue(second)

      const replacement = await receipt(second)
      expect(replacement).toMatchObject({
        state: 'issued',
        number: 'LB-2027-0002',
        replaces: { id: first, number: 'LB-2027-0001', issuedOn: '2027-01-20' },
        withdrawal: null,
      })
      const text = await textOf((await storedPdf(second)).body)
      expect(text).toContain('Belegnummer LB-2027-0002')
      expect(text).toContain('Ersetzt Ladebeleg Nr. LB-2027-0001 vom 20.01.2027.')
      expect(text).toContain('Kundennummer 10001')
      expect(await condition('70')).toBe('onIssuedDocument')
    })

    it('shows on the withdrawn one, whose PDF stays what it was', async () => {
      expect((await receipt(first)).replacedBy).toEqual({
        id: second,
        number: 'LB-2027-0002',
        issuedOn: '2027-01-20',
      })
      expect((await storedPdf(first)).body.equals(original)).toBe(true)
    })

    it('replaces the replacement once that is withdrawn in turn', async () => {
      await withdraw(second, 'Zählerstand korrigiert')
      const third = await createDraft(december)

      expect((await receipt(third)).replaces).toMatchObject({ id: second, number: 'LB-2027-0002' })
      await api.mutate('chargingReceipts.deleteDraft', { id: third })
    })
  })

  describe('the Cost Basis method of a year', () => {
    let third: string

    it('can change while every Charging Receipt of the year is withdrawn', async () => {
      await method('quantityOnly')
      await method('strompreispauschale')
    })

    it('cannot change once a Charging Receipt for the year is issued', async () => {
      third = await createDraft(november)
      await issue(third)

      expect(await refusalOf(method('quantityOnly'))).toBe('costBasisMethodBlocked')
      const draft = await createDraft(december)
      expect((await receipt(draft)).lines[0]?.amountCents).toBe(247)
      await api.mutate('chargingReceipts.deleteDraft', { id: draft })
    })

    it('can change from the first day of a year no Charging Receipt is issued for, and back', async () => {
      await method('quantityOnly', '2027-01-01')
      await api.mutate('assignments.removeCostBasisChange', {
        id: assignmentId,
        validFrom: '2027-01-01',
      })
    })

    it('cannot change for a later year either once that year has a Charging Receipt', async () => {
      await method('quantityOnly', '2027-01-01')
      const ofJanuary = await createDraft(january)
      await issue(ofJanuary)

      expect(
        await refusalOf(
          api.mutate('assignments.removeCostBasisChange', {
            id: assignmentId,
            validFrom: '2027-01-01',
          }),
        ),
      ).toBe('costBasisMethodBlocked')
      expect(await refusalOf(method('householdSupplierPrice', '2027-01-01'))).toBe(
        'costBasisMethodBlocked',
      )
      // The household price can change whatever is issued.
      await api.mutate('assignments.setHouseholdPrice', {
        id: assignmentId,
        validFrom: '2026-11-01',
        price: '0.3333',
      })
      await withdraw(ofJanuary, 'Methode falsch')
      await api.mutate('assignments.removeCostBasisChange', {
        id: assignmentId,
        validFrom: '2027-01-01',
      })
    })

    it('can change again once every Charging Receipt of the year is withdrawn', async () => {
      await withdraw(third, 'Methode falsch')

      await method('quantityOnly')
      expect(await condition('69')).toBe('unreceipted')
    })
  })

  describe('a withdrawn Charging Receipt', () => {
    it('keeps its Assignment from being deleted, though the Assignment can end', async () => {
      expect(await refusalOf(api.mutate('assignments.delete', { id: assignmentId }))).toBe(
        'assignmentOnIssuedInvoice',
      )
      await api.mutate('assignments.update', {
        id: assignmentId,
        validFrom: '2026-11-01',
        validTo: '2027-06-30',
      })
    })

    it('no longer keeps its Transactions from being dismissed', async () => {
      const copy = (await transactions()).find((each) => each.citrineosTransactionId === '69')
      await api.mutate('transactions.dismiss', { id: copy?.id, reason: 'Kulanz' })

      expect(await condition('69')).toBe('dismissed')
    })
  })

  describe('the database', () => {
    it('never lets a withdrawn Charging Receipt, its Withdrawal or its lines change', async () => {
      await expect(
        sql(`UPDATE charging_receipts SET withdrawal_reason = 'x' WHERE id = $1`, [first]),
      ).rejects.toThrow('an issued Charging Receipt cannot be changed')
      await expect(
        sql(
          `UPDATE charging_receipts SET withdrawn_at = NULL, withdrawn_by = NULL, withdrawal_reason = NULL WHERE id = $1`,
          [first],
        ),
      ).rejects.toThrow('an issued Charging Receipt cannot be changed')
      await expect(
        sql(`UPDATE charging_receipts SET pdf = '\\x00' WHERE id = $1`, [first]),
      ).rejects.toThrow('an issued Charging Receipt cannot be changed')
      await expect(sql(`DELETE FROM charging_receipts WHERE id = $1`, [first])).rejects.toThrow(
        'an issued Charging Receipt cannot be changed',
      )
      await expect(
        sql(`UPDATE charging_receipt_lines SET released = false WHERE charging_receipt_id = $1`, [
          first,
        ]),
      ).rejects.toThrow('the lines of an issued Charging Receipt cannot be changed')
    })

    it('lets a Withdrawal change nothing else, and releases no line without one', async () => {
      const draft = await createDraft(december)
      await expect(
        sql(`UPDATE charging_receipt_lines SET released = true WHERE charging_receipt_id = $1`, [
          draft,
        ]),
      ).rejects.toThrow('a line is released only by the Withdrawal of its Charging Receipt')
      await expect(
        sql(
          `UPDATE charging_receipts SET withdrawn_at = now(), withdrawn_by = issued_by, withdrawal_reason = 'x' WHERE id = $1`,
          [draft],
        ),
      ).rejects.toThrow(/charging_receipts_withdrawal_check/)
      await issue(draft)

      await expect(
        sql(`UPDATE charging_receipt_lines SET released = true WHERE charging_receipt_id = $1`, [
          draft,
        ]),
      ).rejects.toThrow('a line is released only by the Withdrawal of its Charging Receipt')
      await expect(
        sql(
          `UPDATE charging_receipts SET withdrawn_at = now(), withdrawn_by = issued_by, withdrawal_reason = 'x', total_cents = 1 WHERE id = $1`,
          [draft],
        ),
      ).rejects.toThrow('an issued Charging Receipt cannot be changed')
      await expect(
        sql(`UPDATE charging_receipts SET withdrawn_at = now() WHERE id = $1`, [draft]),
      ).rejects.toThrow(/charging_receipts_withdrawal_check/)
    })
  })
})
