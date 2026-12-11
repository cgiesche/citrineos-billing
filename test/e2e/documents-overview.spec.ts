import type { Page } from '@playwright/test'
import { de } from '../../src/shared/i18n/de.ts'
import { operatorMasterData } from '../support/operator.ts'
import { accessClaim, expect, test } from './stack.ts'

// The browser asks for German (playwright.config.ts).
const m = de

const erika = { subject: 'user-erika', name: 'Erika Mustermann', email: 'erika@example.test' }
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

test('a User sees on the Overview what needs attention, and finds the open Invoice in the Documents list', async ({
  page,
  stack,
}) => {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()

  // One issued Invoice, which is open, and nothing else to do for its Customer.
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
    validFrom: chargedOn,
  })
  const invoice = await api.mutate<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: monthOf(chargedOn),
  })
  await api.mutate('invoices.issue', { id: invoice.id })

  // The Overview: the tiles, the primary action, and the Invoice among the recently issued.
  await page.goto('/')
  const tiles = page.getByRole('list', { name: m.overview.tilesLabel })
  const tile = (name: string) => tiles.getByRole('link', { name })
  await expect(tile(m.overview.tiles.openInvoices)).toContainText('1')
  await expect(tile(m.overview.tiles.documentsToCheck)).toContainText('0')
  await expect(tile(m.overview.tiles.draftsToReview)).toContainText('0')
  await expect(tile(m.overview.tiles.unassignedTransactions)).toBeVisible()
  await expect(tile(m.overview.tiles.heldTransactions)).toBeVisible()
  await expect(tile(m.overview.tiles.transactionsOfArchivedCustomers)).toHaveCount(0)
  await expect(page.getByRole('link', { name: m.run.createDrafts, exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: m.unassigned.title })).toBeVisible()
  await expect(page.getByRole('heading', { name: m.overview.recentlyIssued })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: customerName })).toBeVisible()

  // The tile of the open Invoices leads to the Documents list, filtered.
  await tile(m.overview.tiles.openInvoices).click()
  await expect(page).toHaveURL(/\/documents\?filter=open$/)
  const filters = page.getByRole('group', { name: m.documents.filterLabel })
  await expect(filters.getByRole('button', { name: m.documents.filters.open })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const row = page.getByRole('row').filter({ hasText: customerName })
  await expect(row).toContainText(m.invoices.status.open)

  // No document needs checking, and there is no Charging Receipt.
  await filters.getByRole('button', { name: m.documents.filters.toCheck }).click()
  await expect(page.getByText(m.documents.emptyFilter)).toBeVisible()
  await filters.getByRole('button', { name: m.documents.filters.chargingReceipts }).click()
  await expect(page.getByText(m.documents.emptyFilter)).toBeVisible()
  await filters.getByRole('button', { name: m.documents.filters.invoices }).click()
  await expect(row).toBeVisible()

  // Paid, it is no longer among the open ones; the list of all still holds it.
  await api.mutate('invoices.markPaid', { id: invoice.id, paidOn: chargedOn, note: '' })
  await filters.getByRole('button', { name: m.documents.filters.open, exact: true }).click()
  await expect(page.getByText(m.documents.emptyFilter)).toBeVisible()
  await filters.getByRole('button', { name: m.documents.filters.all }).click()
  await expect(row).toContainText(m.invoices.status.paid)

  // From the list to the detail page of the document.
  await row.getByRole('link').first().click()
  await expect(page).toHaveURL(new RegExp(`/documents/${invoice.id}$`))
})
