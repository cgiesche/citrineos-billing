import type { Page } from '@playwright/test'
import { de } from '../../src/shared/i18n/de.ts'
import { contrastProblems } from '../support/contrast.ts'
import { operatorMasterData } from '../support/operator.ts'
import { expect, test } from './stack.ts'
import { chooseInMenu, logIn } from './steps.ts'

// The browser asks for German (playwright.config.ts).
const m = de
const s = m.settings

/** One transparent pixel. */
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

/** The buttons that save: never more than one at a time. */
const saves = (page: Page) =>
  page.getByRole('button', { name: new RegExp(`${m.common.save}$`, 'i') })

test('each topic of the settings has its own address, which survives a reload', async ({
  page,
  stack,
}) => {
  await logIn(page, stack)
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/settings\/company$/)

  const menu = page.getByRole('navigation', { name: s.pages.label })
  for (const [label, path, heading] of [
    [s.pages.tax, 'tax', s.taxRegime.title],
    [s.pages.numberRanges, 'number-ranges', s.numberRanges],
    [s.pages.email, 'email', m.delivery.settings.title],
    [s.pages.retention, 'retention', m.retention.horizon.title],
    [s.pages.users, 'users', m.retention.users.title],
    [s.pages.company, 'company', s.operator],
  ] as const) {
    await menu.getByRole('link', { name: label }).click()
    await expect(page).toHaveURL(new RegExp(`/settings/${path}$`))
    await page.reload()
    await expect(page.getByRole('heading', { level: 2, name: heading, exact: true })).toBeVisible()
    await expect(menu.getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page')
    await expect(saves(page)).toHaveCount(0)
  }
})

test('a User changes the company data in one form, and is asked before losing changes', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  await api.mutate('operator.save', operatorMasterData())
  await page.goto('/settings/company')
  const main = page.getByRole('main')
  const edit = main.getByRole('button', { name: m.common.edit })
  await expect(main.getByText('Ladepark Musterhof GmbH').first()).toBeVisible()

  // Cancel leaves everything as it is.
  await edit.click()
  await expect(main.getByLabel(s.companyName)).toBeFocused()
  await expect(saves(page)).toHaveCount(1)
  await expect(main.getByRole('button', { name: s.logoUpload })).toHaveCount(0)
  await main.getByLabel(s.companyName).fill('Verworfen GmbH')
  await main.getByRole('button', { name: m.common.cancel }).click()
  await expect(edit).toBeFocused()
  await expect(main.getByText('Verworfen GmbH')).toHaveCount(0)

  const users = page.getByRole('heading', { level: 2, name: m.retention.users.title })
  // An unchanged form is left without a question, a changed one is not.
  const menu = page.getByRole('navigation', { name: s.pages.label })
  await edit.click()
  await menu.getByRole('link', { name: s.pages.users }).click()
  await expect(users).toBeVisible()
  await page.goBack()
  await edit.click()
  await main.getByLabel(s.companyName).fill('Ladepark Neuhof GmbH')
  await main.getByLabel(s.iban).fill('DE89 3704 0044 0532 0130 00')
  await menu.getByRole('link', { name: s.pages.users }).click()
  const asking = page.getByRole('dialog', { name: m.common.leave.title })
  await expect(asking).toBeVisible()
  expect(await contrastProblems(page)).toEqual([])
  await asking.getByRole('button', { name: m.common.leave.stay }).click()
  await expect(page).toHaveURL(/\/settings\/company$/)
  await expect(main.getByLabel(s.companyName)).toHaveValue('Ladepark Neuhof GmbH')

  // While it is being saved, leaving waits for what becomes of it; a failure keeps the form.
  let answer = () => {}
  const answered = new Promise<void>((resolve) => {
    answer = resolve
  })
  await page.route(/operator\.save/, async (route) => {
    await answered
    await route.abort()
  })
  await main.getByRole('button', { name: s.saveOperator }).click()
  await expect(main.getByRole('button', { name: s.saveOperator })).toBeDisabled()
  await menu.getByRole('link', { name: s.pages.users }).click()
  await expect(asking).toHaveCount(0)
  answer()
  await asking.getByRole('button', { name: m.common.leave.stay }).click()
  await expect(main.getByRole('alert')).toBeVisible()
  await page.unroute(/operator\.save/)

  await main.getByRole('button', { name: s.saveOperator }).click()
  await expect(edit).toBeVisible()
  await expect(main.getByText('Ladepark Neuhof GmbH').first()).toBeVisible()
  await page.reload()
  await expect(main.getByText('Ladepark Neuhof GmbH').first()).toBeVisible()

  await edit.click()
  await main.getByLabel(s.companyName).fill('Verworfen GmbH')
  await menu.getByRole('link', { name: s.pages.users }).click()
  await asking.getByRole('button', { name: m.common.leave.discard }).click()
  await expect(users).toBeVisible()
  await page.goBack()
  await expect(main.getByText('Ladepark Neuhof GmbH').first()).toBeVisible()
})

test('a User uploads a logo; choosing a file alone saves nothing', async ({ page, stack }) => {
  await logIn(page, stack)
  await page.goto('/settings/company')
  const dialog = page.getByRole('dialog')
  const choose = (name: string, content: Buffer) =>
    dialog.getByLabel(s.logoFile).setInputFiles({ name, mimeType: 'image/png', buffer: content })
  await page.getByRole('button', { name: s.logoUpload }).click()
  await expect(dialog.getByRole('button', { name: s.logoSave })).toBeDisabled()
  await choose('logo.png', Buffer.from('no image'))
  await dialog.getByRole('button', { name: s.logoSave }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()

  await choose('logo.png', Buffer.from(png, 'base64'))
  await expect(page.getByText(s.logoNone)).toBeVisible()
  await dialog.getByRole('button', { name: s.logoSave }).click()
  await expect(page.getByRole('img', { name: s.logoAlt })).toBeVisible()
  await expect(page.getByRole('button', { name: s.logoReplace })).toBeVisible()
})

test('a User sets a Tax Regime, and creates and removes an Override', async ({ page, stack }) => {
  const api = await logIn(page, stack)
  const all =
    await api.query<
      { key: string; name: { de: string }; isVatRate: boolean; shipped: { value: number }[] }[]
    >('referenceValues.list')
  const vatRate = all.find((series) => series.isVatRate)
  if (!vatRate) throw new Error('no VAT rate is shipped')
  await page.goto('/settings/tax')
  const dialog = page.getByRole('dialog')

  await page.getByRole('button', { name: s.taxRegime.add }).click()
  await expect(saves(page)).toHaveCount(1)
  // The entered prices stay: the dialog warns before anything is saved.
  await expect(dialog.getByRole('alert')).toContainText(s.taxRegime.priceWarning)
  expect(await contrastProblems(page)).toEqual([])
  await dialog.getByLabel(s.taxRegime.regime).selectOption('kleinunternehmer')
  await dialog.getByLabel(s.taxRegime.validFrom).fill('2090-01-01')
  await dialog.getByRole('button', { name: s.taxRegime.save }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: '01.01.2090' })).toContainText(
    s.taxRegime.states.future,
  )
  await expect(page.getByRole('row').filter({ hasText: s.taxRegime.initial })).toContainText(
    s.taxRegime.states.current,
  )

  await page.getByRole('button', { name: s.referenceValues.add }).click()
  await expect(saves(page)).toHaveCount(1)
  // A value dated by year asks for a year, the VAT rate for a day.
  await dialog.getByLabel(s.referenceValues.name).selectOption('strompreispauschale')
  await expect(dialog.getByLabel(s.referenceValues.year)).toBeVisible()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await dialog.getByLabel(s.referenceValues.name).selectOption(vatRate.key)
  await expect(dialog.getByRole('alert')).toContainText(s.taxRegime.priceWarning)
  await dialog.getByLabel(s.referenceValues.validFrom).fill('2026-01-01')
  await dialog.getByLabel(s.referenceValues.value.percent).fill('viel')
  await dialog.getByLabel(s.referenceValues.reason).fill('Neuer Satz')
  await dialog.getByRole('button', { name: s.referenceValues.save }).click()
  await expect(dialog.getByText(s.referenceValues.valueInvalid)).toBeVisible()
  await dialog.getByLabel(s.referenceValues.value.percent).fill('21,5')
  await dialog.getByRole('button', { name: s.referenceValues.save }).click()
  await expect(dialog).toHaveCount(0)

  // The shipped value stays beside it, and the difference is said.
  const override = page.getByRole('row').filter({ hasText: 'Neuer Satz' })
  await expect(override).toContainText(/21,5\s%/)
  await expect(override).toContainText(/19\s%/)
  await expect(override).toContainText(s.referenceValues.differs)
  const value = page.getByRole('row').filter({ hasText: s.referenceValues.byOverride })
  await expect(value).toContainText(vatRate.name.de)
  await expect(value).toContainText(/19\s%/)

  await chooseInMenu(page, override, s.referenceValues.remove)
  await expect(dialog.getByRole('alert')).toContainText(s.taxRegime.priceWarning)
  await dialog.getByRole('button', { name: s.referenceValues.removeTitle }).click()
  await expect(override).toContainText(s.referenceValues.removed)
  await expect(value).toHaveCount(0)
})

test('a User changes a number range and sees the next number before saving', async ({
  page,
  stack,
}) => {
  await logIn(page, stack)
  await page.goto('/settings/number-ranges')
  const row = page.getByRole('row').filter({ hasText: s.ranges.chargingReceipt })
  await chooseInMenu(page, row, s.changeRange)
  const dialog = page.getByRole('dialog')
  await expect(saves(page)).toHaveCount(1)
  await dialog.getByLabel(s.prefix).fill('BELEG')
  await dialog.getByLabel(s.withYear).uncheck()
  await dialog.getByLabel(s.counterDigits).fill('5')
  await dialog.getByLabel(s.nextCounter).fill('42')
  await expect(dialog.getByText('BELEG-00042')).toBeVisible()

  await dialog.getByRole('button', { name: m.common.cancel }).click()
  await expect(row).not.toContainText('BELEG')

  await chooseInMenu(page, row, s.changeRange)
  await dialog.getByLabel(s.prefix).fill('BELEG')
  await dialog.getByLabel(s.withYear).uncheck()
  await dialog.getByLabel(s.nextCounter).fill('42')
  await dialog.getByRole('button', { name: s.saveRange }).click()
  await expect(dialog).toHaveCount(0)
  await expect(row).toContainText(/BELEG-0*42/)
})
