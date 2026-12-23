import type { Page } from '@playwright/test'
import { de } from '../../src/shared/i18n/de.ts'
import { contrastProblems } from '../support/contrast.ts'
import { expect, test } from './stack.ts'
import {
  assignedCustomer,
  card,
  chooseInHeader,
  chooseInMenu,
  customerName,
  logIn,
} from './steps.ts'

// The browser asks for German (playwright.config.ts).
const m = de

/** A titled block of the page. */
const block = (page: Page, title: string) =>
  page
    .getByRole('main')
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) })

test('a User enters a Customer on a page of its own, and assigns to it', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  await api.mutate('sync.run')
  await page.goto('/customers')
  await page.getByRole('link', { name: m.customers.new }).click()
  await expect(page).toHaveURL(/\/customers\/new$/)
  await page.getByLabel(m.customers.name, { exact: true }).fill(customerName)

  // What is typed is not lost by accident.
  await page.getByRole('main').getByRole('link', { name: m.nav.customers, exact: true }).click()
  const asking = page.getByRole('dialog', { name: m.common.leave.title })
  await asking.getByRole('button', { name: m.common.leave.stay }).click()
  await page.getByRole('button', { name: m.customers.create }).click()
  await expect(page.getByRole('heading', { level: 1, name: customerName })).toBeVisible()
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}$/)
  await expect(page.getByText(m.assignments.empty)).toBeVisible()

  // Invoiced, found by the search; the search field does not submit the form.
  const add = page.getByRole('button', { name: m.assignments.add, exact: true })
  const dialog = page.getByRole('dialog', { name: m.assignments.add })
  await add.click()
  await dialog.getByLabel(m.authorizations.search).fill('gibt es nicht')
  await expect(dialog.getByText(m.assignments.noFreeAuthorization)).toBeVisible()
  await dialog.getByLabel(m.authorizations.search).fill('BLAU')
  await dialog.getByLabel(m.authorizations.search).press('Enter')
  await dialog.getByRole('radio', { name: card }).check()
  // What is chosen stays in view, whatever is searched for next.
  await dialog.getByLabel(m.authorizations.search).fill('gibt es nicht')
  await expect(dialog.getByRole('radio', { name: card })).toBeChecked()
  expect(await contrastProblems(page)).toEqual([])
  await dialog.getByRole('button', { name: m.assignments.add }).click()
  await expect(dialog).toHaveCount(0)
  const row = page.getByRole('row').filter({ hasText: card })
  await expect(row).toContainText(m.assignments.billingModes.invoiced)

  // Receipt-only: the card just assigned is no longer free, but found on request.
  await add.click()
  await expect(dialog.getByRole('radio')).not.toHaveCount(0)
  await expect(dialog.getByRole('radio', { name: card })).toHaveCount(0)
  await dialog.getByLabel(m.assignments.alsoTaken).check()
  await expect(dialog.getByRole('radio', { name: card })).toBeVisible()
  await dialog.getByLabel(m.assignments.alsoTaken).uncheck()
  await dialog.getByRole('radio').first().check()
  await dialog.getByLabel(m.assignments.billingMode).selectOption('receiptOnly')
  await expect(dialog.getByRole('alert')).toContainText(m.costBasis.receiptOnlyExplanation)
  await dialog.getByLabel(m.costBasis.title, { exact: true }).selectOption('quantityOnly')
  await dialog.getByRole('button', { name: m.assignments.add }).click()
  await expect(dialog).toHaveCount(0)
  await expect(
    page.getByRole('row').filter({ hasText: m.assignments.billingModes.receiptOnly }),
  ).toContainText(m.costBasis.methods.quantityOnly)
  await expect(page.getByRole('definition').first()).toHaveText('2')
})

test('the tabs of a Customer have addresses; its master data are read first and edited alone', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer } = await assignedCustomer(api)
  await page.goto(`/customers/${customer.id}`)
  const tabs = page.getByRole('navigation', { name: m.customers.tabs.label })
  await tabs.getByRole('link', { name: m.customers.tabs.documents }).click()
  await expect(page).toHaveURL(/\/documents$/)
  await page.reload()
  await expect(page.getByRole('heading', { name: m.documents.ofCustomer })).toBeVisible()
  await tabs.getByRole('link', { name: m.customers.tabs.masterData }).click()
  await expect(page).toHaveURL(/\/master-data$/)

  const menu = page.getByRole('button', { name: `${m.table.actions}: ${customerName}` })
  const card = block(page, m.customers.masterData)
  await expect(card.getByRole('textbox')).toHaveCount(0)
  await expect(card).toContainText(m.customers.noEmail)
  await card.getByRole('button', { name: m.common.edit }).click()
  await expect(menu).toBeDisabled()
  await card.getByLabel(m.customers.email).fill('anna@example.test')

  await tabs.getByRole('link', { name: m.customers.tabs.assignments }).click()
  await page
    .getByRole('dialog', { name: m.common.leave.title })
    .getByRole('button', { name: m.common.leave.stay })
    .click()

  // The browser asks as well, before a reload or closing the tab.
  const asked = page.waitForEvent('dialog')
  // Not page.reload(), which waits for a load that never comes once it is refused.
  await page.evaluate(() => setTimeout(() => location.reload()))
  const question = await asked
  expect(question.type()).toBe('beforeunload')
  await question.dismiss()
  await expect(card.getByLabel(m.customers.email)).toHaveValue('anna@example.test')
  await card.getByRole('button', { name: m.customers.save }).click()
  await expect(card).toContainText('anna@example.test')
  await expect(menu).toBeEnabled()
})

test('a User changes Cost Basis, household price and vehicle on the page of an Assignment', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  await assignedCustomer(api, {
    billingMode: 'receiptOnly',
    costBasis: { method: 'quantityOnly' },
  })
  await page.goto('/customers')
  await page.getByRole('link', { name: customerName }).click()
  await page.getByRole('link', { name: card }).click()
  await expect(page.getByRole('heading', { level: 1, name: card })).toBeVisible()
  const dialog = page.getByRole('dialog')

  // Another method from the start on: a change within a year warns.
  const methods = block(page, m.costBasis.methodsTitle)
  await expect(page.getByRole('heading', { name: m.costBasis.householdPrices })).toHaveCount(0)
  await chooseInMenu(page, methods.getByRole('row').last(), m.common.edit)
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await dialog
    .getByLabel(m.costBasis.method, { exact: true })
    .selectOption('householdSupplierPrice')
  await expect(dialog.getByRole('alert')).toContainText(m.costBasis.changeWithinYear)
  expect(await contrastProblems(page)).toEqual([])
  await dialog.getByRole('button', { name: m.costBasis.setMethod }).click()
  await expect(dialog).toHaveCount(0)
  await expect(methods.getByRole('alert')).toContainText(m.costBasis.valueMissing)

  // The first entry cannot be deleted, and the menu says why.
  await methods.getByRole('button', { name: m.table.actions }).click()
  const refused = page.getByRole('menuitem', { name: m.common.delete })
  await expect(refused).toContainText(m.costBasis.firstMethodStays)
  // The browser test holds itself back from what is marked as disabled.
  await refused.click({ force: true })
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press('Escape')

  const prices = block(page, m.costBasis.householdPrices)
  await prices.getByRole('button', { name: m.costBasis.addPrice }).click()
  await dialog.getByLabel(m.costBasis.validFrom).fill('2020-01-01')
  await dialog.getByLabel(m.costBasis.householdPrice).fill('0,3289')
  await dialog.getByRole('button', { name: m.costBasis.setPrice }).click()
  await expect(prices.getByRole('row').last()).toContainText('0,3289')
  // Another price for the same day would replace it.
  await prices.getByRole('button', { name: m.costBasis.addPrice }).click()
  await dialog.getByLabel(m.costBasis.validFrom).fill('2020-01-01')
  await expect(dialog.getByText(m.costBasis.replacesEntry)).toBeVisible()
  await dialog.getByRole('button', { name: m.common.cancel }).click()
  await expect(methods.getByRole('alert')).toHaveCount(0)
  await chooseInMenu(page, prices.getByRole('row').last(), m.common.edit)
  await expect(dialog.getByLabel(m.costBasis.validFrom)).toBeDisabled()
  await dialog.getByLabel(m.costBasis.householdPrice).fill('0,35')
  await dialog.getByRole('button', { name: m.costBasis.setPrice }).click()
  await expect(prices.getByRole('row').last()).toContainText('0,35')
  await expect(prices.getByRole('row').filter({ hasText: '01.01.2020' })).toHaveCount(1)

  const details = block(page, m.costBasis.detailsTitle)
  await details.getByRole('button', { name: m.common.edit }).click()
  await dialog.getByLabel(m.costBasis.vehicleReference).fill('K-AB 1234 E')
  await dialog.getByRole('button', { name: m.costBasis.saveDetails }).click()
  await expect(details).toContainText('K-AB 1234 E')
  await expect(details.getByRole('alert')).toHaveCount(0)
})

test('a User ends an Assignment; one on an issued document says why it cannot be deleted', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer, assignment, day } = await assignedCustomer(api)
  const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: { from: day, to: day },
  })
  await api.mutate('invoices.issue', { id: draft.id })
  await page.goto(`/customers/${customer.id}/assignments/${assignment.id}`)
  const menu = page.getByRole('button', { name: `${m.table.actions}: ${card}` })
  await menu.click()
  await expect(page.getByRole('menuitem', { name: m.assignments.delete })).toContainText(
    m.refusals.assignmentOnIssuedInvoice,
  )
  await page.keyboard.press('Escape')

  await chooseInHeader(page, card, m.assignments.end)
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(m.assignments.lastDay).fill(day)
  await dialog.getByRole('button', { name: m.assignments.end }).click()
  await expect(dialog).toHaveCount(0)
  const period = block(page, m.assignments.periodAndMode)
  await expect(period).not.toContainText(m.common.openEnded)
  await menu.click()
  await expect(page.getByRole('menuitem', { name: m.assignments.end })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  await page.keyboard.press('Escape')

  // A failure to load is not a page that does not exist, and the way out of it.
  const get = /\/trpc\/[^?]*assignments\.get/
  await page.route(get, (route) => route.fulfill({ status: 500, body: 'broken' }))
  await page.reload()
  await expect(page.getByRole('alert')).toContainText(m.table.failed)
  await page.unroute(get)
  await page.getByRole('button', { name: m.table.retry }).click()

  // The page of the Customer says how it stands.
  await page.getByRole('main').getByRole('link', { name: customerName }).click()
  const figures = page.getByRole('main').getByRole('definition')
  await expect(figures.first()).toHaveText('0')
  await expect(figures.nth(1)).toHaveText('1')
})

test('a Customer with a Draft is not archived but told what is in the way; archived, it can be restored', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer, assignment, day } = await assignedCustomer(api)
  const period = { from: day, to: day }
  const createDraft = () =>
    api.mutate<{ id: string }>('invoices.createDraft', { customerId: customer.id, period })
  const first = await createDraft()
  await api.mutate('invoices.issue', { id: first.id })
  await api.mutate('invoices.cancel', { id: first.id, reason: 'Falscher Tarif' })
  const second = await createDraft()
  await api.mutate('assignments.update', { id: assignment.id, validFrom: day, validTo: day })
  await page.goto(`/customers/${customer.id}`)
  const dialog = page.getByRole('dialog', { name: m.removal.archive })
  await chooseInHeader(page, customerName, m.removal.archive)
  await expect(dialog.getByRole('link', { name: /Rechnungsentwurf/ })).toBeVisible()
  await expect(dialog.getByRole('button', { name: m.removal.archive })).toHaveCount(0)
  await dialog.getByRole('button', { name: m.common.close }).click()

  await api.mutate('invoices.issue', { id: second.id })
  await page.reload()
  await chooseInHeader(page, customerName, m.removal.archive)
  await dialog.getByRole('button', { name: m.removal.archive }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('archiviert')
  await chooseInHeader(page, customerName, m.removal.restore)
  await page
    .getByRole('dialog', { name: m.removal.restore })
    .getByRole('button', { name: m.removal.restore })
    .click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: m.assignments.add })).toBeVisible()
})
