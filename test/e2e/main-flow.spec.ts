import type { Page } from '@playwright/test'
import { extractText } from 'unpdf'
import { de } from '../../src/shared/i18n/de.ts'
import { operatorMasterData } from '../support/operator.ts'
import { accessClaim, expect, test } from './stack.ts'

// The browser asks for German (playwright.config.ts): elements are found by
// their role and the text the German catalogue has for them right now.
const m = de

const erika = { subject: 'user-erika', name: 'Erika Mustermann', email: 'erika@example.test' }

/** The Authorization of the recorded OCPP 1.6 Transaction, by its CitrineOS name. */
const card = 'Testkarte Blau'
const customerName = 'Anna Beispiel'

/** Calls an API procedure with the session of the page, as the web UI does. */
function apiOf(page: Page) {
  const unwrap = async <T>(response: Awaited<ReturnType<typeof page.request.get>>) => {
    const answer = (await response.json()) as { result?: { data: T }; error?: { message: string } }
    if (!answer.result) throw new Error(`${response.url()}: ${answer.error?.message}`)
    return answer.result.data
  }
  return {
    query: async <T>(procedure: string) => unwrap<T>(await page.request.get(`/trpc/${procedure}`)),
    mutate: async <T>(procedure: string, input?: unknown) =>
      unwrap<T>(
        await page.request.post(`/trpc/${procedure}`, {
          headers: { 'content-type': 'application/json' },
          ...(input === undefined ? {} : { data: input }),
        }),
      ),
  }
}

const monthOf = (day: string) => {
  const [year, month] = day.split('-').map(Number) as [number, number]
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { from: `${day.slice(0, 7)}-01`, to: `${day.slice(0, 7)}-${last}` }
}

/** The navigation shown at this width: the sidebar on desktop, the tab bar on a phone. */
const navigate = (page: Page, entry: string) =>
  page.getByRole('navigation').getByRole('link', { name: entry, exact: true }).click()

test('a User assigns an Authorization, runs the invoicing, reviews a Draft, issues it and opens the PDF', async ({
  page,
  stack,
}) => {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })

  // Log in: the first page leads through the provider and back into the application.
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()
  await expect(page).toHaveURL(`${stack.url}/`)

  // What the main flow starts from: synced Transactions, the Operator's
  // master data, a price and a Customer.
  const api = apiOf(page)
  await api.mutate('sync.run')
  await api.mutate('operator.save', operatorMasterData())
  const authorizations =
    await api.query<{ id: string; label: string; firstTransactionDay: string }[]>(
      'authorizations.list',
    )
  const authorization = authorizations.find((candidate) => candidate.label === card)
  if (!authorization) throw new Error(`the fixtures have no Authorization named ${card}`)
  const chargedOn = authorization.firstTransactionDay
  await api.mutate('priceVersions.create', { validFrom: chargedOn, energyPrice: '0.45' })
  await api.mutate('customers.create', {
    kind: 'private',
    name: customerName,
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
  })

  // Assign the Authorization to the Customer.
  await navigate(page, m.nav.customers)
  await page.getByRole('link', { name: customerName }).click()
  await expect(page.getByRole('heading', { level: 1, name: customerName })).toBeVisible()
  await page.getByRole('button', { name: m.assignments.add, exact: true }).click()
  const assigning = page.getByRole('dialog', { name: m.assignments.add })
  await assigning.getByLabel(m.authorizations.search).fill('blau')
  await assigning.getByRole('radio', { name: card }).check()
  await assigning.getByRole('button', { name: m.assignments.add, exact: true }).click()
  await expect(assigning).toHaveCount(0)
  await expect(page.getByRole('row').getByRole('link', { name: card })).toBeVisible()

  // Start the Invoicing run for the month of the Transaction and create the Drafts.
  await navigate(page, m.nav.invoicingRun)
  const start = page.getByRole('button', { name: m.run.start, exact: true })
  const run = page.locator('form').filter({ has: start })
  const period = monthOf(chargedOn)
  await run.getByLabel(m.common.periodFrom).fill(period.from)
  await run.getByLabel(m.common.periodTo).fill(period.to)
  await start.click()
  // Whatever the pre-check lists, the Drafts can be created.
  await page
    .getByRole('button', {
      name: new RegExp(`^(${m.run.createDrafts}|${m.run.createDraftsAnyway})$`),
    })
    .click()

  // Review the Draft: the Customer, and the Transaction of the card as its line.
  await page.getByRole('listitem').getByRole('link', { name: customerName }).click()
  await expect(page.getByRole('heading', { level: 2, name: customerName })).toBeVisible()
  await expect(page.getByRole('cell', { name: card })).toBeVisible()
  await expect(
    page.getByRole('row').filter({ hasText: card }).getByText('7,250', { exact: true }),
  ).toBeVisible()

  // Issue it: asked once more, then the Draft is gone from the review.
  await page.getByRole('button', { name: m.invoices.issue, exact: true }).click()
  await page.getByRole('button', { name: m.invoices.issueNow, exact: true }).click()
  await expect(page.getByText(m.invoices.noDrafts)).toBeVisible()

  // Open the PDF of the issued Invoice from the documents.
  await navigate(page, m.nav.documents)
  const row = page.getByRole('row').filter({ hasText: customerName })
  const number = (await row.getByRole('link').first().textContent())?.trim() ?? ''
  expect(number).not.toBe('')
  const openPdf = row.getByRole('link', { name: m.invoices.openPdf, exact: true })
  // It opens in a new tab: the answer to that tab's request is what is checked.
  const href = (await openPdf.getAttribute('href')) ?? ''
  const [sent] = await Promise.all([
    page.context().waitForEvent('response', (response) => response.url().endsWith(href)),
    openPdf.click(),
  ])
  expect(sent.status()).toBe(200)
  expect(sent.headers()['content-type']).toBe('application/pdf')

  // The browser hands a PDF to its viewer or its downloads, so the test
  // fetches the same file again to read it.
  const pdf = await page.request.get(href)
  const { text } = await extractText(new Uint8Array(await pdf.body()), { mergePages: true })
  expect(text).toContain(number)
  expect(text).toContain(customerName)
  expect(text).toContain(card)
})

test('a User runs the invoicing for a receipt-only Assignment, reviews the Charging Receipt Draft in the pane and issues it', async ({
  page,
  stack,
}) => {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()

  // A Customer whose card is valued by a household supplier price.
  const api = apiOf(page)
  await api.mutate('sync.run')
  await api.mutate('operator.save', operatorMasterData())
  const authorizations =
    await api.query<{ id: string; label: string; firstTransactionDay: string }[]>(
      'authorizations.list',
    )
  const authorization = authorizations.find((candidate) => candidate.label === card)
  if (!authorization) throw new Error(`the fixtures have no Authorization named ${card}`)
  const chargedOn = authorization.firstTransactionDay
  const customer = await api.mutate<{ id: string }>('customers.create', {
    kind: 'private',
    name: customerName,
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
    defaultBillingMode: 'receiptOnly',
  })
  await api.mutate('assignments.create', {
    customerId: customer.id,
    authorizationId: authorization.id,
    validFrom: chargedOn,
    costBasis: { method: 'householdSupplierPrice', householdPrice: '0.30' },
    vehicleReference: 'K-AB 1234 E',
  })

  // Start the Invoicing run for the month of the Transaction and create the Drafts.
  await navigate(page, m.nav.invoicingRun)
  const start = page.getByRole('button', { name: m.run.start, exact: true })
  const run = page.locator('form').filter({ has: start })
  const period = monthOf(chargedOn)
  await run.getByLabel(m.common.periodFrom).fill(period.from)
  await run.getByLabel(m.common.periodTo).fill(period.to)
  await start.click()
  await page
    .getByRole('button', {
      name: new RegExp(`^(${m.run.createDrafts}|${m.run.createDraftsAnyway})$`),
    })
    .click()

  // The review list tells the document type; the pane shows the Draft with its line.
  const entry = page.getByRole('listitem').getByRole('link', { name: customerName })
  await expect(entry).toContainText(m.run.kinds.chargingReceipt)
  await expect(entry).toContainText('K-AB 1234 E')
  await entry.click()
  await expect(page).toHaveURL(/\/invoicing-run\/charging-receipts\//)
  await expect(
    page.getByRole('heading', { level: 2, name: m.chargingReceipts.chargingReceipt }),
  ).toContainText(customerName)
  await expect(
    page.getByRole('row').filter({ hasText: card }).getByText('7,250', { exact: true }),
  ).toBeVisible()

  // Issue it: asked once more, then the Draft is gone from the review.
  await page.getByRole('button', { name: m.invoices.issue, exact: true }).click()
  await page.getByRole('button', { name: m.invoices.issueNow, exact: true }).click()
  await expect(page.getByText(m.invoices.noDrafts)).toBeVisible()
  const receipts =
    await api.query<{ state: string; number: string | null }[]>('chargingReceipts.list')
  expect(receipts).toMatchObject([{ state: 'issued', number: expect.stringMatching(/\d/) }])
})

test('a User sees a Discrepancy on an issued Charging Receipt, reads the old and the new value and acknowledges it', async ({
  page,
  stack,
}) => {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()

  // An issued Charging Receipt, and then another household supplier price for its line.
  const api = apiOf(page)
  await api.mutate('sync.run')
  await api.mutate('operator.save', operatorMasterData())
  const authorizations =
    await api.query<{ id: string; label: string; firstTransactionDay: string }[]>(
      'authorizations.list',
    )
  const authorization = authorizations.find((candidate) => candidate.label === card)
  if (!authorization) throw new Error(`the fixtures have no Authorization named ${card}`)
  const chargedOn = authorization.firstTransactionDay
  const customer = await api.mutate<{ id: string }>('customers.create', {
    kind: 'private',
    name: customerName,
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
    defaultBillingMode: 'receiptOnly',
  })
  const assignment = await api.mutate<{ id: string }>('assignments.create', {
    customerId: customer.id,
    authorizationId: authorization.id,
    validFrom: chargedOn,
    costBasis: { method: 'householdSupplierPrice', householdPrice: '0.30' },
    vehicleReference: 'K-AB 1234 E',
  })
  const drafts = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
    assignmentId: assignment.id,
    period: monthOf(chargedOn),
  })
  await api.mutate('chargingReceipts.issue', { id: drafts.ids[0] })
  await api.mutate('assignments.setHouseholdPrice', {
    id: assignment.id,
    validFrom: chargedOn,
    price: '0.35',
  })

  // The badge where the document is listed.
  await navigate(page, m.nav.documents)
  const row = page.getByRole('row').filter({ hasText: customerName })
  await expect(row.getByText('1 Abweichung', { exact: true })).toBeVisible()

  // The section on its page: the old and the new value.
  await row.getByRole('link').first().click()
  await expect(page.getByRole('heading', { name: m.discrepancies.title })).toBeVisible()
  const discrepancy = page.getByTestId('discrepancy')
  await expect(discrepancy).toContainText(m.discrepancies.fields.householdPrice)
  await expect(discrepancy).toContainText('0,30')
  await expect(discrepancy).toContainText('0,35')

  // Acknowledge it with a note: it stays, with the User, and the badge is gone.
  await discrepancy.getByRole('button', { name: m.discrepancies.acknowledge }).click()
  const asking = page.getByRole('dialog')
  await asking.getByLabel(m.discrepancies.note).fill('Mit dem Kunden geklärt')
  await asking.getByRole('button', { name: m.discrepancies.acknowledge }).click()
  await expect(discrepancy).toContainText(`Bestätigt von ${erika.name}`)
  await expect(discrepancy).toContainText('Mit dem Kunden geklärt')
  await navigate(page, m.nav.documents)
  await expect(page.getByRole('row').filter({ hasText: customerName })).toBeVisible()
  await expect(page.getByText('1 Abweichung', { exact: true })).toHaveCount(0)
})

test('an account without the access claim reaches the "no access" page', async ({
  page,
  stack,
}) => {
  stack.provider.signInAs({ ...erika, claims: {} })

  await page.goto('/')

  await expect(page).toHaveURL(`${stack.url}/no-access`)
  await expect(page.getByRole('heading', { level: 1, name: m.noAccess.title })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
})
