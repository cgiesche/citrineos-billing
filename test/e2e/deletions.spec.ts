import { de } from '../../src/shared/i18n/de.ts'
import { expect, test } from './stack.ts'
import { assignedCustomer, card, logIn } from './steps.ts'

// The browser asks for German (playwright.config.ts).
const m = de

/** One transparent pixel. */
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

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
  let answer = () => {}
  const answered = new Promise<void>((resolve) => {
    answer = resolve
  })
  await page.route(/assignments\.delete/, async (route) => {
    await answered
    await route.abort()
  })
  const menu = page.getByRole('button', { name: `${m.table.actions}: ${card}` })
  await menu.click()
  await page.getByRole('menuitem', { name: m.common.delete }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: m.assignments.delete }).click()
  // Until it is known what became of it, Escape does not close the dialog.
  await expect(dialog.getByRole('button', { name: m.common.cancel })).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  answer()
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
  await expect(dialog).toContainText('der einzige Ladevorgang des Entwurfs')
  await dialog.getByRole('button', { name: m.common.cancel }).click()

  await page.getByRole('button', { name: m.invoices.deleteDraft }).click()
  await dialog.getByRole('button', { name: m.invoices.deleteDraft }).click()
  await expect(page.getByText(m.invoices.noDrafts)).toBeVisible()

  const second = await api.mutate<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: { from: day, to: day },
  })
  await page.goto(`/invoicing-run/${second.id}`)
  await page.getByRole('button', { name: new RegExp(`^${m.table.actions}: `) }).click()
  await page.getByRole('menuitem', { name: m.invoices.removeLine }).click()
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
  await dialog.getByRole('button', { name: m.assignments.saveTariff }).click()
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
  await dialog.getByRole('button', { name: m.stations.save }).click()
  await expect(row.getByText(statement)).toBeVisible()
})

test('prices, Tariffs, Exemptions, Cost Basis entries and settings ask before they go', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer, authorization } = await assignedCustomer(api, {
    billingMode: 'receiptOnly',
    costBasis: { method: 'quantityOnly' },
  })
  const dialog = page.getByRole('dialog').last()
  /** Asks, checks that nothing is gone yet, then confirms. */
  const goes = async (
    thing: ReturnType<typeof page.getByText>,
    act: string,
    open: () => unknown,
  ) => {
    await expect(thing).toBeVisible()
    await open()
    await expect(dialog.getByRole('heading', { name: act })).toBeVisible()
    await expect(thing).toBeAttached()
    await dialog.getByRole('button', { name: act, exact: true }).click()
    await expect(page.getByRole('dialog', { name: act })).toHaveCount(0)
  }
  const deleteIn = (row: ReturnType<typeof page.getByRole>) => async () => {
    await row.getByRole('button', { name: m.table.actions }).click()
    await page.getByRole('menuitem', { name: m.common.delete }).click()
  }

  // A price, then its Tariff.
  const tariff = await api.mutate<{ id: string }>('tariffs.create', { name: 'Tarif Nord' })
  await api.mutate('priceVersions.create', {
    tariffId: tariff.id,
    validFrom: '2020-01-01',
    energyPrice: '0.33',
  })
  await page.goto(`/tariffs/${tariff.id}`)
  const price = page.getByRole('row').filter({ hasText: '01.01.2020' })
  await goes(price, m.tariffs.deletePriceVersion, deleteIn(price))
  await expect(page.getByText(m.tariffs.noPriceVersions)).toBeVisible()
  await goes(page.getByRole('heading', { name: 'Tarif Nord' }), m.tariffs.delete, () =>
    page.getByRole('button', { name: m.tariffs.delete }).click(),
  )
  await expect(page).toHaveURL(/\/tariffs$/)

  // An Exemption before the Assignment.
  await api.mutate('exemptions.create', {
    authorizationId: authorization.id,
    validFrom: '2020-01-01',
    validTo: '2020-01-31',
  })
  await page.goto(`/authorizations/${authorization.id}`)
  const exemption = page.getByRole('row').filter({ hasText: '31.01.2020' })
  await goes(exemption, m.exemptions.delete, deleteIn(exemption))
  await expect(exemption).toHaveCount(0)

  // The later Cost Basis of the Assignment, and a household price.
  const [assignment] = (
    await api.query<{ assignments: { id: string }[] }>(
      `customers.get?input=${encodeURIComponent(JSON.stringify({ id: customer.id }))}`,
    )
  ).assignments
  await api.mutate('assignments.setCostBasisMethod', {
    id: assignment?.id,
    validFrom: '2090-01-01',
    method: 'householdSupplierPrice',
  })
  await api.mutate('assignments.setHouseholdPrice', {
    id: assignment?.id,
    validFrom: '2091-01-01',
    price: '0.30',
  })
  await page.goto(`/customers/${customer.id}`)
  await page.getByRole('button', { name: `${m.table.actions}: ${card}` }).click()
  await page.getByRole('menuitem', { name: m.costBasis.change }).click()
  const householdPrice = page.getByRole('row').filter({ hasText: '01.01.2091' })
  await goes(householdPrice, m.costBasis.deletePrice, deleteIn(householdPrice))
  await expect(householdPrice).toHaveCount(0)
  const method = page.getByRole('row').filter({ hasText: '01.01.2090' })
  await goes(method, m.costBasis.deleteMethod, deleteIn(method))
  await expect(method).toHaveCount(0)

  // Logo, change of the Tax Regime and Override in the settings.
  await api.mutate('operator.saveLogo', { data: png })
  await api.mutate('taxRegime.set', { validFrom: '2090-01-01', taxRegime: 'kleinunternehmer' })
  await api.mutate('referenceValues.createOverride', {
    series: 'strompreispauschale',
    validFrom: '2091-01-01',
    value: 4000,
    reason: 'Testgrund',
  })
  await page.goto('/settings/company')
  const logo = page.getByRole('img', { name: m.settings.logoAlt })
  await goes(logo, m.settings.logoRemove, () =>
    page.getByRole('button', { name: m.settings.logoRemove }).click(),
  )
  await expect(logo).toHaveCount(0)
  await page.goto('/settings/tax')
  const removeIn = (row: ReturnType<typeof page.getByRole>) => async () => {
    await row.getByRole('button', { name: m.table.actions }).click()
    await page.getByRole('menuitem', { name: m.settings.taxRegime.remove }).click()
  }
  const regime = page.getByRole('row').filter({ hasText: '01.01.2090' })
  await goes(regime, m.settings.taxRegime.removeTitle, removeIn(regime))
  await expect(regime).toHaveCount(0)
  const override = page.getByRole('row').filter({ hasText: 'Testgrund' })
  await goes(override, m.settings.referenceValues.removeTitle, removeIn(override))
  // It stays as a record.
  await expect(override).toContainText(m.settings.referenceValues.removed)
  await expect(override.getByRole('button')).toHaveCount(0)
})
