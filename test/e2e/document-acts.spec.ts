import type { Page } from '@playwright/test'
import { de } from '../../src/shared/i18n/de.ts'
import { contrastProblems } from '../support/contrast.ts'
import { expect, type Stack, test } from './stack.ts'
import { assignedCustomer, card, chooseInHeader, customerName, logIn } from './steps.ts'

// The browser asks for German (playwright.config.ts).
const m = de
const driver = 'Berta Beispiel'

/** Two Drafts: an Invoice for the first Customer and a Charging Receipt for the second. */
async function twoDrafts(page: Page, stack: Stack) {
  const api = await logIn(page, stack)
  const { customer, day } = await assignedCustomer(api)
  const authorizations = await api.all<{ id: string; label: string }>('authorizations.list')
  const other = authorizations.find(({ label }) => label !== card)
  const second = await api.mutate<{ id: string }>('customers.create', {
    kind: 'private',
    name: driver,
    street: 'Heidestraße 18',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
  })
  await api.mutate('assignments.create', {
    customerId: second.id,
    authorizationId: other?.id,
    validFrom: day,
    billingMode: 'receiptOnly',
    costBasis: { method: 'householdSupplierPrice', householdPrice: '0.30' },
    vehicleReference: 'K-AB 1234 E',
  })
  await api.mutate('invoicingRun.createDrafts', { period: { from: day, to: day } })
  return { api, customer, day }
}

test('after an Issue the next Draft opens, and after the last one the empty list', async ({
  page,
  stack,
}) => {
  await twoDrafts(page, stack)
  await page.goto('/invoicing-run')
  await page.getByRole('listitem').getByRole('link', { name: customerName }).click()
  const issue = async () => {
    await page.getByRole('button', { name: m.invoices.issue, exact: true }).click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: m.invoices.issueNow, exact: true })
      .click()
  }
  await issue()
  await expect(page).toHaveURL(/\/invoicing-run\/charging-receipts\//)
  await expect(page.getByRole('heading', { level: 2, name: driver })).toBeVisible()
  await expect(page.getByText(/^RE\S+ ist ausgestellt\.$/)).toBeVisible()
  expect(await contrastProblems(page)).toEqual([])
  await issue()
  await expect(page).toHaveURL(/\/invoicing-run$/)
  await expect(page.getByText(m.invoices.noDrafts)).toBeVisible()
  const issued = page.getByText(/ ist ausgestellt\.$/)
  await expect(issued).toBeVisible()
  // It is said once, not on the next visit.
  await page.getByRole('navigation').getByRole('link', { name: m.nav.invoicingRun }).click()
  await expect(issued).toHaveCount(0)
})

test('"Issue all" is confirmed with how many documents there are and their totals', async ({
  page,
  stack,
}) => {
  const { api } = await twoDrafts(page, stack)
  // Look at the Invoice as a Draft first, then go back to the list.
  await page.goto('/invoicing-run')
  await page.getByRole('listitem').getByRole('link', { name: customerName }).click()
  await expect(page.getByRole('heading', { level: 2, name: customerName })).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: m.run.issueAll, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: m.run.issueAll })
  await expect(dialog.getByRole('listitem').filter({ hasText: '1 Rechnung' })).toContainText(
    '3,26 €',
  )
  await expect(dialog.getByRole('listitem').filter({ hasText: '1 Ladebeleg' })).toContainText(
    '3,45 €',
  )
  expect(await contrastProblems(page)).toEqual([])
  await dialog.getByRole('button', { name: m.run.issueAllNow }).click()
  await expect(page.getByText('Ausgestellt: 2. Übersprungen: 0.')).toBeVisible()
  await expect(page.getByText(m.invoices.noDrafts)).toBeVisible()
  expect(await api.all('documents.list')).toHaveLength(2)

  // "Send all" covers both, and the Invoice opens as issued.
  const sending = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: m.run.steps.send, exact: true }) })
  await expect(sending.getByRole('listitem')).toHaveCount(2)
  await sending.getByRole('link', { name: m.run.kinds.invoice }).click()
  await expect(page.getByRole('button', { name: m.invoices.payment.markPaid })).toBeVisible()
  await expect(page).toHaveURL(/\/documents\//)
})

test('the Drafts of a single Customer are created from a dialog', async ({ page, stack }) => {
  const api = await logIn(page, stack)
  const { day } = await assignedCustomer(api)
  await page.goto('/invoicing-run')
  await page.getByRole('button', { name: m.run.single }).click()
  const dialog = page.getByRole('dialog', { name: m.run.singleTitle })
  await dialog.getByRole('radio', { name: customerName }).check()
  await dialog.getByLabel(m.common.periodFrom).fill(day)
  await dialog.getByLabel(m.common.periodTo).fill(day)
  await dialog.getByRole('button', { name: m.run.createDrafts }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/invoicing-run\/[0-9a-f-]+$/)
  await expect(page.getByRole('heading', { level: 2, name: customerName })).toBeVisible()
})

test('a paid Invoice is marked open again, and cancelled with a reason', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer, day } = await assignedCustomer(api)
  const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: { from: day, to: day },
  })
  // The address of a Draft leads to its review.
  await page.goto(`/documents/${id}`)
  await expect(page).toHaveURL(new RegExp(`/invoicing-run/${id}$`))
  const { number } = await api.mutate<{ number: string }>('invoices.issue', { id })
  await api.mutate('invoices.markPaid', { id, paidOn: day, note: 'Bar' })

  await page.goto(`/documents/${id}`)
  const markPaid = page.getByRole('button', { name: m.invoices.payment.markPaid })
  await expect(page.getByText('Bar', { exact: true })).toBeVisible()
  await expect(markPaid).toHaveCount(0)
  const dialog = page.getByRole('dialog')
  await chooseInHeader(page, number, m.invoices.cancel.action)
  await expect(dialog).toContainText(m.invoices.cancel.paidWarning)
  await dialog.getByRole('button', { name: m.common.cancel }).click()
  await chooseInHeader(page, number, m.invoices.payment.markOpen)
  await dialog.getByRole('button', { name: m.invoices.payment.markOpen }).click()
  await expect(markPaid).toBeVisible()
  await expect(page.getByText('Bar', { exact: true })).toHaveCount(0)
  expect(await contrastProblems(page)).toEqual([])

  await chooseInHeader(page, number, m.invoices.cancel.action)
  const cancel = dialog.getByRole('button', { name: m.invoices.cancel.now })
  await expect(cancel).toBeDisabled()
  await dialog.getByLabel(m.invoices.cancellationReason).fill('Falscher Tarif')
  expect(await contrastProblems(page)).toEqual([])
  await cancel.click()

  // The Cancellation Invoice opens; it can neither be paid nor be cancelled.
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText(number)
  await expect(page.getByText('Falscher Tarif')).toBeVisible()
  await expect(markPaid).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('button', { name: m.table.actions })).toHaveCount(0)
  await page.getByRole('main').getByRole('link', { name: number }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(number)
  await expect(page.getByRole('main').getByRole('button', { name: m.table.actions })).toHaveCount(0)
})

test('an issued Charging Receipt is withdrawn with a reason', async ({ page, stack }) => {
  const { api } = await twoDrafts(page, stack)
  const drafts = await api.query<{ kind: string; id: string }[]>('invoicingRun.drafts')
  const id = drafts.find(({ kind }) => kind === 'chargingReceipt')?.id
  // On its own page a Draft is issued from the head, too, and stays open.
  await page.goto(`/charging-receipts/${id}`)
  await page.getByRole('button', { name: m.invoices.issue, exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: m.invoices.issueNow }).click()
  await expect(dialog).toHaveCount(0)
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText(/\d$/)
  const number = ((await heading.textContent()) ?? '').split(' ').at(-1) ?? ''

  await chooseInHeader(page, number, m.chargingReceipts.withdraw.action)
  const withdraw = dialog.getByRole('button', { name: m.chargingReceipts.withdraw.now })
  await expect(withdraw).toBeDisabled()
  await dialog.getByLabel(m.chargingReceipts.withdrawalReason).fill('Falsches Kennzeichen')
  await withdraw.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('Falsches Kennzeichen')
  await expect(page.getByRole('main').getByRole('button', { name: m.table.actions })).toHaveCount(0)
})
