import { readFile } from 'node:fs/promises'
import { exportPresets } from '../../src/shared/export-spans.ts'
import { de } from '../../src/shared/i18n/de.ts'
import { operatorMasterData } from '../support/operator.ts'
import { entriesOf, rowsOf } from '../support/zip.ts'
import { accessClaim, expect, test } from './stack.ts'

// The browser asks for German (playwright.config.ts).
const m = de

const erika = { subject: 'user-erika', name: 'Erika Mustermann', email: 'erika@example.test' }

test('a User downloads the Bookkeeping Export of a span from the Documents screen', async ({
  page,
  stack,
}) => {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()

  // An Invoice issued today for the recorded Transaction of the card.
  const post = async <T>(procedure: string, input?: unknown) => {
    const response = await page.request.post(`/trpc/${procedure}`, {
      headers: { 'content-type': 'application/json' },
      ...(input === undefined ? {} : { data: input }),
    })
    const answer = (await response.json()) as { result?: { data: T }; error?: { message: string } }
    if (!answer.result) throw new Error(`${procedure}: ${answer.error?.message}`)
    return answer.result.data
  }
  await post('sync.run')
  await post('operator.save', operatorMasterData())
  const authorizations = (await (await page.request.get('/trpc/authorizations.list')).json()) as {
    result: { data: { rows: { id: string; label: string; firstTransactionDay: string }[] } }
  }
  const card = authorizations.result.data.rows.find((each) => each.label === 'Testkarte Blau')
  if (!card) throw new Error('the fixtures have no Authorization named Testkarte Blau')
  await post('priceVersions.create', { validFrom: card.firstTransactionDay, energyPrice: '0.45' })
  const customer = await post<{ id: string }>('customers.create', {
    kind: 'private',
    name: 'Anna Beispiel',
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
  })
  await post('assignments.create', {
    customerId: customer.id,
    authorizationId: card.id,
    validFrom: card.firstTransactionDay,
  })
  const draft = await post<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: { from: card.firstTransactionDay, to: card.firstTransactionDay },
  })
  await post('invoices.issue', { id: draft.id })

  await page
    .getByRole('navigation')
    .getByRole('link', { name: m.nav.documents, exact: true })
    .click()
  await expect(
    page.getByRole('heading', { level: 2, name: m.bookkeepingExport.title }),
  ).toBeVisible()
  const block = page.locator('section').filter({
    has: page.getByRole('heading', { level: 2, name: m.bookkeepingExport.title }),
  })
  const from = block.getByLabel(m.bookkeepingExport.from)
  const to = block.getByLabel(m.bookkeepingExport.to)

  // The span starts as the previous month; a preset sets both days.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date())
  const presets = exportPresets(today)
  await expect(from).toHaveValue(presets.previousMonth.from)
  await expect(to).toHaveValue(presets.previousMonth.to)
  await page
    .getByRole('button', { name: m.bookkeepingExport.presets.previousYear, exact: true })
    .click()
  await expect(from).toHaveValue(presets.previousYear.from)
  await expect(to).toHaveValue(presets.previousYear.to)
  await page
    .getByRole('button', { name: m.bookkeepingExport.presets.previousQuarter, exact: true })
    .click()
  await expect(from).toHaveValue(presets.previousQuarter.from)
  await expect(to).toHaveValue(presets.previousQuarter.to)

  // A span that ends before it starts offers no download.
  await from.fill(today)
  await expect(page.getByText(m.bookkeepingExport.invalidSpan)).toBeVisible()
  await expect(page.getByRole('link', { name: m.bookkeepingExport.download })).toHaveCount(0)

  // Any from-day and to-day: today, the day the Invoice was issued.
  await to.fill(today)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: m.bookkeepingExport.download, exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toBe(`bookkeeping-export_${today}_${today}.zip`)
  const files = entriesOf(await readFile(await download.path()))
  const [row] = rowsOf(files.get('invoices.csv') as Buffer)
  expect(row).toMatchObject({ issue_date: today, customer_name: 'Anna Beispiel' })
  expect(files.has(row?.pdf_file ?? '')).toBe(true)
  expect(files.has('description.txt')).toBe(true)
  // The User stays on the Documents screen.
  await expect(
    page.getByRole('heading', { level: 2, name: m.bookkeepingExport.title }),
  ).toBeVisible()
})
