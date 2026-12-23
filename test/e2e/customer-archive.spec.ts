import { de } from '../../src/shared/i18n/de.ts'
import { operatorMasterData } from '../support/operator.ts'
import { accessClaim, expect, test } from './stack.ts'
import { apiOf, chooseInHeader } from './steps.ts'

// The browser asks for German (playwright.config.ts).
const m = de

const erika = { subject: 'user-erika', name: 'Erika Mustermann', email: 'erika@example.test' }
const card = 'Testkarte Blau'
const customerName = 'Anna Beispiel'

const monthOf = (day: string) => {
  const [year, month] = day.split('-').map(Number) as [number, number]
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { from: `${day.slice(0, 7)}-01`, to: `${day.slice(0, 7)}-${last}` }
}

test('a User archives a Customer, is told of a Transaction that turns up for it, and restores the Customer', async ({
  page,
  stack,
}) => {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()

  // A Customer with one issued Invoice, and nothing left to bill.
  const api = apiOf(page)
  await api.mutate('sync.run')
  await api.mutate('operator.save', operatorMasterData())
  const authorizations = await api.all<{ id: string; label: string; firstTransactionDay: string }>(
    'authorizations.list',
  )
  const authorization = authorizations.find((candidate) => candidate.label === card)
  if (!authorization) throw new Error(`the fixtures have no Authorization named ${card}`)
  const chargedOn = authorization.firstTransactionDay
  await api.mutate('priceVersions.create', { validFrom: chargedOn, energyPrice: '0.45' })
  const customer = await api.mutate<{ id: string }>('customers.create', {
    kind: 'private',
    name: customerName,
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
  })
  await api.mutate('assignments.create', {
    customerId: customer.id,
    authorizationId: authorization.id,
    validTo: chargedOn,
  })
  const invoice = await api.mutate<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: monthOf(chargedOn),
  })
  await api.mutate('invoices.issue', { id: invoice.id })

  // Archive the Customer on its page.
  await page.goto(`/customers/${customer.id}`)
  await chooseInHeader(page, customerName, m.removal.archive)
  await page.getByRole('dialog').getByRole('button', { name: m.removal.archive }).click()
  await expect(page.getByRole('alert')).toContainText('archiviert')
  // It gets nothing new, and no Assignment of it changes.
  await expect(page.getByRole('row').getByRole('link', { name: card })).toBeVisible()
  await expect(page.getByRole('button', { name: m.assignments.add })).toHaveCount(0)

  // It is hidden from the list, and found among the Archived Customers.
  await page.goto('/customers')
  await expect(page.getByRole('link', { name: m.customers.new })).toBeVisible()
  await expect(page.getByRole('link', { name: customerName })).toHaveCount(0)
  await page.getByRole('button', { name: m.customers.filters.archived }).click()
  await expect(page.getByRole('link', { name: customerName })).toBeVisible()

  // Cancelling its Invoice stays possible, and releases the Transaction to an Archived Customer.
  await api.mutate('invoices.cancel', { id: invoice.id, reason: 'Falscher Tarif' })
  await page.goto('/')
  const tile = page.getByRole('link', { name: m.overview.tiles.transactionsOfArchivedCustomers })
  await expect(tile).toContainText('1')
  await tile.click()
  await expect(page).toHaveURL(/\/transactions\?period=all&condition=ofArchivedCustomer$/)

  // One of the two options: restore the Customer.
  await expect(page.getByRole('heading', { level: 1, name: m.nav.transactions })).toBeVisible()
  await page.getByRole('main').getByRole('button', { name: m.table.actions }).click()
  await page.getByRole('menuitem', { name: m.transactions.restoreCustomer }).click()
  await expect(page.getByText(m.transactions.emptyFilter)).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: m.nav.overview })).toBeVisible()
  // The tile is shown only while there are any.
  await expect(page.getByRole('link', { name: m.overview.tiles.draftsToReview })).toBeVisible()
  await expect(
    page.getByRole('link', { name: m.overview.tiles.transactionsOfArchivedCustomers }),
  ).toHaveCount(0)
})
