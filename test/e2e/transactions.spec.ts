import { de } from '../../src/shared/i18n/de.ts'
import { contrastProblems } from '../support/contrast.ts'
import { expect, test } from './stack.ts'
import { assignedCustomer, card, chooseInMenu, customerName, logIn } from './steps.ts'

// The browser asks for German (playwright.config.ts).
const m = de.transactions

test('the list shows the last twelve months and leads to what is Unassigned before them', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  await assignedCustomer(api)
  // The recorded Transactions are of 11 December 2026.
  await page.clock.setFixedTime(new Date('2027-12-10T12:00:00Z'))
  await page.goto('/transactions')
  const period = page.getByRole('group', { name: m.period })
  await expect(period.getByRole('button', { pressed: true })).toHaveText(m.periods.lastTwelveMonths)
  await expect(page.getByLabel(m.startedFrom)).toHaveValue('2026-12-11')
  await expect(page.getByLabel(m.startedTo)).toHaveValue('2027-12-10')
  const authorization = page.getByRole('main').getByRole('link', { name: card })
  await expect(authorization).toBeVisible()
  await expect(page.getByText(m.outside.intro)).toHaveCount(0)

  await page.clock.setFixedTime(new Date('2027-12-11T12:00:00Z'))
  await page.reload()
  await expect(page.getByText(m.emptyPeriod)).toBeVisible()
  await page.getByRole('link', { name: '2 nicht zugeordnete Ladevorgänge' }).click()
  await expect(page).toHaveURL(/\?period=all&condition=unassigned$/)
  await expect(period.getByRole('button', { pressed: true })).toHaveText(m.periods.all)
  await expect(page.getByLabel(m.condition)).toHaveValue('unassigned')
  await expect(authorization).toHaveCount(0)
  await expect(page.getByRole('button', { name: de.table.details })).toHaveCount(2)
  expect(await contrastProblems(page)).toEqual([])
})

test('a User narrows the list, unfolds a row, and dismisses and restores from its menu', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer } = await assignedCustomer(api)
  await page.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'))
  await page.goto('/transactions')
  const rows = page.getByRole('button', { name: de.table.details })
  await expect(rows).toHaveCount(3)

  // One of many Customers is found by a search.
  await page.getByRole('button', { name: `${m.customer}: ${m.allCustomers}` }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(de.customers.search).fill('anna')
  await dialog.getByRole('radio', { name: customerName }).check()
  await dialog.getByRole('button', { name: de.table.filter, exact: true }).click()
  await expect(rows).toHaveCount(1)
  await expect(page).toHaveURL(new RegExp(`\\?customer=${customer.id}$`))
  await expect(page.getByRole('button', { name: `${m.customer}: ${customerName}` })).toBeVisible()

  await expect(page.getByText(m.meterStart)).toHaveCount(0)
  await rows.click()
  await expect(rows).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText(m.meterStart)).toBeVisible()
  expect(await contrastProblems(page)).toEqual([])

  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: card }) })
  await chooseInMenu(page, row, m.dismiss)
  await dialog.getByLabel(m.dismissReason).fill('Testladung')
  await dialog.getByRole('button', { name: m.dismiss }).click()
  await expect(page.getByText(/^Testladung \(Erika Mustermann, /)).toBeVisible()
  await chooseInMenu(page, row, m.restore)
  await expect(page.getByText(/^Testladung \(/)).toHaveCount(0)

  // Dropping the filter shows all of them again.
  await page.getByRole('button', { name: `${m.customer}: ${m.allCustomers}` }).click()
  await expect(rows).toHaveCount(3)

  // The Customer page has the same list of its own.
  await page.goto(`/customers/${customer.id}`)
  await page
    .getByRole('navigation', { name: de.customers.tabs.label })
    .getByRole('link', { name: de.customers.tabs.transactions })
    .click()
  await expect(page).toHaveURL(new RegExp(`/customers/${customer.id}/transactions$`))
  await expect(rows).toHaveCount(1)
})
