import { de } from '../../src/shared/i18n/de.ts'
import { expect, test } from './stack.ts'
import { assignedCustomer, card, logIn } from './steps.ts'

// The browser asks for German (playwright.config.ts).
const m = de

test('an Assignment is deleted only once the User has confirmed it', async ({ page, stack }) => {
  const api = await logIn(page, stack)
  const { customer } = await assignedCustomer(api)
  await page.goto(`/customers/${customer.id}`)
  const menu = page.getByRole('button', { name: `${m.table.actions}: ${card}` })
  const dialog = page.getByRole('dialog', { name: m.assignments.delete })

  await menu.click()
  await page.getByRole('menuitem', { name: m.common.delete }).click()
  await expect(dialog).toContainText(card)
  await dialog.getByRole('button', { name: m.common.cancel }).click()
  await expect(dialog).toHaveCount(0)
  await expect(menu).toBeFocused()
  await page.reload()
  await expect(menu).toBeVisible()

  await menu.click()
  await page.getByRole('menuitem', { name: m.common.delete }).click()
  await dialog.getByRole('button', { name: m.assignments.delete }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText(m.assignments.empty)).toBeVisible()
})

test('a deletion that fails says so in its dialog, and nothing is gone', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer } = await assignedCustomer(api)
  await page.goto(`/customers/${customer.id}`)
  await page.route(/assignments\.delete/, (route) => route.abort())
  const menu = page.getByRole('button', { name: `${m.table.actions}: ${card}` })
  await menu.click()
  await page.getByRole('menuitem', { name: m.common.delete }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: m.assignments.delete }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await dialog.getByRole('button', { name: m.common.cancel }).click()
  await expect(menu).toBeVisible()
})

test('a Draft is deleted only after confirmation, also with its last line', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer, day } = await assignedCustomer(api)
  const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: { from: day, to: day },
  })
  await page.goto(`/invoicing-run/${draft.id}`)
  const dialog = page.getByRole('dialog', { name: m.invoices.deleteDraft })
  await page.getByRole('button', { name: new RegExp(`^${m.table.actions}: `) }).click()
  await page.getByRole('menuitem', { name: m.invoices.removeLine }).click()
  await dialog.getByRole('button', { name: m.common.cancel }).click()

  await page.getByRole('button', { name: m.invoices.deleteDraft }).click()
  await dialog.getByRole('button', { name: m.invoices.deleteDraft }).click()
  await expect(page.getByText(m.invoices.noDrafts)).toBeVisible()
})

test('the Tariff of an Assignment changes only with Save', async ({ page, stack }) => {
  const api = await logIn(page, stack)
  const { customer } = await assignedCustomer(api)
  await api.mutate('tariffs.create', { name: 'Tarif Nord', priceKind: 'gross' })
  await page.goto(`/customers/${customer.id}`)
  const row = page.getByRole('row').filter({ hasText: card })
  const open = async () => {
    await row.getByRole('button', { name: `${m.table.actions}: ${card}` }).click()
    await page.getByRole('menuitem', { name: m.assignments.changeTariff }).click()
  }
  const dialog = page.getByRole('dialog')

  await open()
  await expect(dialog).toContainText(m.assignments.tariffHint)
  await dialog.getByLabel(m.assignments.tariff).selectOption('Tarif Nord')
  await dialog.getByRole('button', { name: m.common.cancel }).click()
  await page.reload()
  await expect(row).toBeVisible()
  await expect(row.getByText('Tarif Nord')).toHaveCount(0)

  await open()
  await dialog.getByLabel(m.assignments.tariff).selectOption('Tarif Nord')
  await dialog.getByRole('button', { name: m.common.save }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row.getByText('Tarif Nord')).toBeVisible()
})

test('the Metering Statement of a Station changes only with Save', async ({ page, stack }) => {
  const api = await logIn(page, stack)
  await api.mutate('sync.run')
  await page.goto('/stations')
  const row = page.getByRole('row').filter({ hasText: 'SIM-16' })
  const open = async () => {
    await row.getByRole('button', { name: `${m.table.actions}: SIM-16` }).click()
    await page.getByRole('menuitem', { name: m.stations.change }).click()
  }
  const dialog = page.getByRole('dialog')
  const statement = m.stations.statements.conformityAssessedMeter

  await open()
  await dialog.getByLabel(m.stations.meteringStatement, { exact: true }).selectOption(statement)
  await dialog.getByRole('button', { name: m.common.cancel }).click()
  await page.reload()
  await expect(row.getByText(m.stations.notStatedMark)).toBeVisible()

  await open()
  await dialog.getByLabel(m.stations.meteringStatement, { exact: true }).selectOption(statement)
  await dialog.getByRole('button', { name: m.common.save }).click()
  await expect(row.getByText(statement)).toBeVisible()
})
