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

test('a User edits the Label of an Authorization and resets it to the CitrineOS name', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { authorization } = await assignedCustomer(api)
  await page.goto(`/authorizations/${authorization.id}`)
  const heading = page.getByRole('heading', { level: 1 })
  await expect(heading).toHaveText(card)
  await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0)

  const edit = page.getByRole('main').getByRole('button', { name: m.common.edit })
  const dialog = page.getByRole('dialog')
  const own = dialog.getByLabel(m.authorizations.ownLabel)
  const reset = dialog.getByRole('button', { name: m.authorizations.resetToCitrineosName })
  await edit.click()
  await expect(reset).toHaveCount(0)
  await own.fill('Karte Werkstatt')
  await dialog.getByRole('button', { name: m.authorizations.saveLabel }).click()
  await expect(heading).toHaveText('Karte Werkstatt')
  // What the own text replaces is still said.
  await expect(page.getByRole('main').getByText(card, { exact: true })).toBeVisible()

  // The way back holds once it is saved, not before.
  await edit.click()
  await reset.click()
  await expect(own).toHaveValue('')
  await dialog.getByRole('button', { name: m.common.cancel }).click()
  await expect(heading).toHaveText('Karte Werkstatt')
  await edit.click()
  await reset.click()
  expect(await contrastProblems(page)).toEqual([])
  await dialog.getByRole('button', { name: m.authorizations.saveLabel }).click()
  await expect(heading).toHaveText(card)
})

test('a User adds an Exemption beside the Assignment of an Authorization, and changes it', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { authorization, customer, assignment } = await assignedCustomer(api)
  await page.goto(`/authorizations/${authorization.id}`)
  const add = page.getByRole('button', { name: m.exemptions.add })
  const dialog = page.getByRole('dialog')

  // Over the Assignment it is refused, and the dialog says with what it collides.
  await add.click()
  await dialog.getByLabel(m.exemptions.validFrom).fill('2020-01-01')
  await dialog.getByRole('button', { name: m.exemptions.exempt }).click()
  await expect(dialog.getByRole('alert')).toContainText(customerName)
  await dialog.getByLabel(m.exemptions.validTo).fill('2020-01-31')
  await dialog.getByRole('button', { name: m.exemptions.exempt }).click()
  await expect(dialog).toHaveCount(0)

  const exemption = page.getByRole('row').filter({ hasText: m.authorizations.kinds.exemption })
  await expect(exemption).toContainText('31.01.2020')
  await chooseInMenu(page, exemption, m.exemptions.change)
  await dialog.getByLabel(m.exemptions.validTo).fill('2020-02-29')
  await dialog.getByRole('button', { name: m.exemptions.save }).click()
  await expect(exemption).toContainText('29.02.2020')

  await page.getByRole('link', { name: m.authorizations.kinds.assignment, exact: true }).click()
  await expect(page).toHaveURL(
    new RegExp(`/customers/${customer.id}/assignments/${assignment.id}$`),
  )
})

test('a User creates a Tariff with its first price, changes the price and makes it the default', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer } = await assignedCustomer(api)
  // A second Assignment that names the gross Tariff itself: the Customer gets two Invoices then.
  const [gross] = await api.query<{ id: string }[]>('tariffs.list')
  const others = await api.query<{ id: string; label: string }[]>('authorizations.list')
  await api.mutate('assignments.create', {
    customerId: customer.id,
    authorizationId: others.find(({ label }) => label !== card)?.id,
    tariffId: gross?.id,
  })
  await page.goto('/tariffs')
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: m.tariffs.new }).click()
  await expect(dialog).toContainText(m.tariffs.priceKindHint)
  await dialog.getByLabel(m.tariffs.name).fill('Tarif Netto')
  await dialog.getByLabel(m.tariffs.priceKind).selectOption('net')
  expect(await contrastProblems(page)).toEqual([])
  await dialog.getByRole('button', { name: m.tariffs.create }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Tarif Netto' })).toBeVisible()
  await expect(page.getByText(m.tariffs.noPriceVersions)).toBeVisible()

  await page.getByRole('button', { name: m.tariffs.add }).click()
  await dialog.getByLabel(m.tariffs.validFrom).fill('2020-01-01')
  await dialog.getByLabel(/^Preis je kWh/).fill('0,33')
  await dialog.getByLabel(/^Pauschale/).fill('1,50')
  await dialog.getByRole('button', { name: m.tariffs.savePriceVersion }).click()
  const price = page.getByRole('row').filter({ hasText: '01.01.2020' })
  await expect(price).toContainText('0,33')
  await expect(price).toContainText('1,50')
  await expect(price).toContainText(m.common.states.current)
  await chooseInMenu(page, price, m.common.edit)
  await expect(dialog.getByLabel(/^Pauschale/)).toHaveValue('1.50')
  await dialog.getByLabel(/^Preis je kWh/).fill('0,36')
  await dialog.getByRole('button', { name: m.tariffs.savePriceVersion }).click()
  await expect(price).toContainText('0,36')

  await chooseInHeader(page, 'Tarif Netto', m.tariffs.rename)
  await dialog.getByLabel(m.tariffs.name).fill('Tarif Gewerbe')
  await dialog.getByRole('button', { name: m.tariffs.saveName }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Tarif Gewerbe' })).toBeVisible()

  await chooseInHeader(page, 'Tarif Gewerbe', m.tariffs.makeDefault)
  await dialog.getByRole('button', { name: m.tariffs.makeDefault }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('banner').or(page.getByRole('main')).last()).toContainText(
    m.tariffs.default,
  )
  // The default can neither be archived nor deleted, and the menu says why.
  await page.getByRole('button', { name: `${m.table.actions}: Tarif Gewerbe` }).click()
  await expect(page.getByRole('menuitem', { name: m.tariffs.archive })).toContainText(
    m.refusals.tariffIsDefault,
  )
  await expect(page.getByRole('menuitem', { name: m.tariffs.delete })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  expect(await contrastProblems(page)).toEqual([])
})

test('a change of the default Tariff that gives a Customer two Invoices warns', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  await api.mutate('taxRegime.set', { validFrom: '2020-01-01', taxRegime: 'regularVat' })
  const { customer } = await assignedCustomer(api)
  const [gross] = await api.query<{ id: string }[]>('tariffs.list')
  const others = await api.query<{ id: string; label: string }[]>('authorizations.list')
  await api.mutate('assignments.create', {
    customerId: customer.id,
    authorizationId: others.find(({ label }) => label !== card)?.id,
    tariffId: gross?.id,
  })
  const net = await api.mutate<{ id: string }>('tariffs.create', {
    name: 'Tarif Netto',
    priceKind: 'net',
  })
  await page.goto(`/tariffs/${net.id}`)
  await chooseInHeader(page, 'Tarif Netto', m.tariffs.makeDefault)
  await page.getByRole('dialog').getByRole('button', { name: m.tariffs.makeDefault }).click()
  await expect(page.getByRole('alert')).toContainText(customerName)

  // Archiving is asked once more, and taken back the same way.
  await page.goto(`/tariffs/${gross?.id}`)
  const name = (await page.getByRole('heading', { level: 1 }).textContent()) ?? ''
  for (const act of [m.tariffs.archive, m.tariffs.restore]) {
    await chooseInHeader(page, name, act)
    await page.getByRole('dialog').getByRole('button', { name: act }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
})

test('the Stations are filtered by those without a Metering Statement', async ({ page, stack }) => {
  const api = await logIn(page, stack)
  await api.mutate('sync.run')
  const stations = await api.query<{ id: string; name: string }[]>('stations.list')
  const [stated] = stations
  await api.mutate('stations.setMeteringStatement', {
    id: stated?.id,
    meteringStatement: 'signedRecords',
  })
  await page.goto('/stations')
  const row = page.getByRole('row').filter({ hasText: stated?.name ?? '' })
  await expect(row).toContainText('Erika Mustermann')
  await page
    .getByRole('group', { name: m.stations.filterLabel })
    .getByRole('button', { name: m.stations.filters.notStated })
    .click()
  await expect(page).toHaveURL(/\?filter=notStated$/)
  await expect(row).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(m.stations.notStatedMark)).toHaveCount(stations.length - 1)
  await expect(row).toHaveCount(0)
})
