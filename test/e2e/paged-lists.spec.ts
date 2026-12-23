import { de } from '../../src/shared/i18n/de.ts'
import { contrastProblems } from '../support/contrast.ts'
import { expect, test } from './stack.ts'
import { assignedCustomer, card, customerName, logIn } from './steps.ts'

// The browser asks for German (playwright.config.ts).
const m = de

test('a User pages through the Customers, opens one, and comes back to the same page', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  await Promise.all(
    Array.from({ length: 60 }, (_, index) =>
      api.mutate('customers.create', {
        kind: 'private',
        name: `Kunde ${String(index + 1).padStart(2, '0')}`,
        street: '',
        postalCode: '',
        city: '',
        country: '',
      }),
    ),
  )
  await page.goto('/customers')
  const pages = page.getByRole('navigation', { name: m.nav.customers })
  // A row per Customer, and on desktop the head of the table.
  const names = page.getByRole('main').getByRole('link', { name: /^Kunde \d\d$/ })
  await expect(pages).toContainText('1–25 von 60')
  await expect(names).toHaveCount(25)
  await expect(pages.getByRole('button', { name: m.table.previous })).toBeDisabled()
  expect(await contrastProblems(page)).toEqual([])

  await pages.getByRole('button', { name: m.table.next }).click()
  await expect(pages).toContainText('26–50 von 60')
  await expect(page).toHaveURL(/\?page=2$/)
  // The new page is read from its first row on.
  await expect(names.first()).toBeInViewport()
  const opened = (await names.nth(3).textContent()) ?? ''
  await names.nth(3).click()
  await expect(page.getByRole('heading', { level: 1, name: opened })).toBeVisible()

  // By the history of the browser, and by the way back on the page.
  await page.goBack()
  await expect(pages).toContainText('26–50 von 60')
  await expect(names.nth(3)).toHaveText(opened)
  await names.nth(3).click()
  await expect(page.getByRole('heading', { level: 1, name: opened })).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: m.nav.customers, exact: true }).click()
  await expect(page).toHaveURL(/\/customers\?page=2$/)
  await page.reload()
  await expect(pages).toContainText('26–50 von 60')

  // A search starts on the first page, stands in the address, and is cleared as a whole.
  const search = page.getByLabel(m.common.search)
  await search.fill('kunde 1')
  await expect(names).toHaveCount(10)
  await expect(page).toHaveURL(/\?search=kunde\+1$/)
  await page.reload()
  await expect(search).toHaveValue('kunde 1')
  await search.fill('niemand')
  await page.getByRole('button', { name: m.table.reset }).click()
  await expect(search).toHaveValue('')
  await expect(names).toHaveCount(25)

  await pages.getByLabel(m.table.size).selectOption('100')
  await expect(names).toHaveCount(60)
  await expect(page).toHaveURL(/\?size=100$/)
})

test('a User narrows the Authorizations down, and the documents by Customer and day', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer, day } = await assignedCustomer(api)
  await page.goto('/authorizations')
  const table = page.getByRole('main').getByRole('table')
  const filters = page.getByRole('group', { name: m.authorizations.filterLabel })
  await filters.getByRole('button', { name: m.authorizations.filters.assigned }).click()
  await expect(table.getByRole('link', { name: card })).toBeVisible()
  await expect(page).toHaveURL(/filter=assigned/)
  await filters.getByRole('button', { name: m.authorizations.filters.neither }).click()
  await expect(table.getByRole('link', { name: card })).toHaveCount(0)
  await page.getByLabel(m.common.search).fill('gibt es nicht')
  await expect(page.getByText(m.authorizations.noMatch)).toBeVisible()

  const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: { from: day, to: day },
  })
  // The Draft is on the page of the Customer and nowhere among the documents.
  await page.goto('/documents')
  await expect(page.getByText(m.documents.empty)).toBeVisible()
  await page.goto(`/customers/${customer.id}/documents`)
  await expect(table.getByRole('link', { name: m.invoices.review })).toHaveAttribute(
    'href',
    `/invoicing-run/${id}`,
  )
  await api.mutate('invoices.issue', { id })
  await page.reload()
  await expect(table).toContainText(m.invoices.status.open)
  expect(await contrastProblems(page)).toEqual([])

  await page.goto('/documents')
  await page.getByLabel(m.common.search).fill(customerName.slice(0, 4))
  await expect(page).toHaveURL(/search=Anna/)
  await expect(table).toContainText(customerName)
  // The Bookkeeping Export below has a span of its own.
  await page.getByLabel(m.documents.issuedTo).first().fill('2020-01-01')
  await expect(page.getByText(m.documents.emptyFilter)).toBeVisible()
  await page.getByRole('button', { name: m.table.reset }).click()
  await expect(page).toHaveURL(/\/documents$/)
  await expect(table).toContainText(customerName)
})

test('a User assigns an Unassigned card to a Customer found by a search', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  await assignedCustomer(api)
  const emil = await api.mutate<{ id: string }>('customers.create', {
    kind: 'private',
    name: 'Emil Beispiel',
    street: '',
    postalCode: '',
    city: '',
    country: '',
    defaultBillingMode: 'receiptOnly',
  })
  await page.goto('/')
  const unassigned = page
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: m.unassigned.assign }) })
    .first()
  await unassigned.getByRole('button', { name: m.unassigned.assign }).click()
  const dialog = page.getByRole('dialog')
  const submit = dialog.getByRole('button', { name: m.unassigned.assign })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel(m.customers.search).fill('emil')
  await expect(dialog.getByRole('radio')).toHaveCount(1)
  await dialog.getByRole('radio', { name: 'Emil Beispiel' }).check()
  // The Customer brings its Billing Mode; the choice stays in view while searching on.
  await expect(dialog.getByLabel(m.assignments.billingMode)).toHaveValue('receiptOnly')
  await dialog.getByLabel(m.assignments.billingMode).selectOption('invoiced')
  await dialog.getByLabel(m.customers.search).fill('anna')
  await expect(dialog.getByRole('radio')).toHaveCount(2)
  await expect(dialog.getByRole('radio', { name: 'Emil Beispiel' })).toBeChecked()
  await submit.click()
  await expect(dialog).toHaveCount(0)
  await page.goto(`/customers/${emil.id}`)
  await expect(page.getByRole('main').getByRole('table').getByRole('row')).not.toHaveCount(0)
})
