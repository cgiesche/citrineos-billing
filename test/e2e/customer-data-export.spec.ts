import { readFile } from 'node:fs/promises'
import { de } from '../../src/shared/i18n/de.ts'
import { operatorMasterData } from '../support/operator.ts'
import { entriesOf } from '../support/zip.ts'
import { accessClaim, expect, test } from './stack.ts'

// The browser asks for German (playwright.config.ts).
const m = de

const erika = { subject: 'user-erika', name: 'Erika Mustermann', email: 'erika@example.test' }

test('a User exports the data of a Customer from the Customer detail page, archived or not', async ({
  page,
  stack,
}) => {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()

  // A Customer with one issued Invoice for the recorded Transaction of the card, and nothing left to bill.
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
    result: { data: { id: string; label: string; firstTransactionDay: string }[] }
  }
  const card = authorizations.result.data.find((each) => each.label === 'Testkarte Blau')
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
    validTo: card.firstTransactionDay,
  })
  const draft = await post<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: { from: card.firstTransactionDay, to: card.firstTransactionDay },
  })
  await post('invoices.issue', { id: draft.id })

  const exported = async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: m.customerDataExport.download, exact: true }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^customer-data_\d+\.zip$/)
    const files = entriesOf(await readFile(await download.path()))
    const data = JSON.parse((files.get('customer-data.json') as Buffer).toString('utf8')) as {
      customer: { name: string; archivedAt: string | null }
      invoices: { pdfFile: string }[]
    }
    expect(data.customer.name).toBe('Anna Beispiel')
    expect(data.invoices).toHaveLength(1)
    expect(files.has(data.invoices[0]?.pdfFile ?? '')).toBe(true)
    expect(files.size).toBe(2)
    return data
  }

  await page.goto(`/customers/${customer.id}`)
  await expect(
    page.getByRole('heading', { level: 2, name: m.customerDataExport.title }),
  ).toBeVisible()
  expect((await exported()).customer.archivedAt).toBeNull()
  // The User stays on the page of the Customer.
  await expect(page.getByRole('heading', { level: 1, name: 'Anna Beispiel' })).toBeVisible()

  // An Archived Customer is exported the same way.
  await page.getByRole('button', { name: m.removal.archive }).click()
  await page.getByRole('dialog').getByRole('button', { name: m.removal.archive }).click()
  await expect(page.getByRole('button', { name: m.removal.restore })).toBeVisible()
  expect((await exported()).customer.archivedAt).not.toBeNull()
})
