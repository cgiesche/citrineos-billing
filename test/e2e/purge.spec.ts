import type { Page } from '@playwright/test'
import { de } from '../../src/shared/i18n/de.ts'
import { operatorMasterData } from '../support/operator.ts'
import { accessClaim, expect, test } from './stack.ts'

// The browser asks for German (playwright.config.ts).
const m = de

const claims = { [accessClaim.name]: [accessClaim.value] }
const erika = { subject: 'user-erika', name: 'Erika Mustermann', email: 'erika@example.test' }
const nina = { subject: 'user-nina', name: 'Nina Niemals', email: 'nina@example.test' }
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

const yearMs = 366 * 24 * 60 * 60 * 1000

test('a User sets the retention horizon, purges an Invoice after its Retention Period and deletes a User who never acted', async ({
  page,
  browser,
  stack,
}) => {
  // Nina logs in once and never does anything.
  stack.provider.signInAs({ ...nina, claims })
  const other = await browser.newContext({ baseURL: stack.url })
  const ninaPage = await other.newPage()
  await ninaPage.goto('/')
  await expect(ninaPage.getByRole('navigation')).toBeVisible()
  await other.close()

  stack.provider.signInAs({ ...erika, claims })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()

  // A Customer with one issued Invoice.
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
  })
  const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: monthOf(chargedOn),
  })
  await api.mutate('invoices.issue', { id: draft.id })
  const { number } = await api
    .query<{ number: string }[]>('invoices.list')
    .then((all) => all[0] as { number: string })

  // Nothing has passed its Retention Period yet; the horizon is set in the settings.
  await page.goto('/settings/retention')
  await expect(page.getByText(m.retention.purge.empty)).toBeVisible()
  const horizonCard = page.locator('section', {
    has: page.getByRole('heading', { name: m.retention.horizon.title }),
  })
  const horizon = horizonCard.locator('dd').first()
  await expect(horizon).toHaveText('3')
  await horizonCard.getByRole('button', { name: m.retention.horizon.change }).click()
  await page.getByRole('dialog').getByLabel(m.retention.horizon.years).fill('4')
  await page.getByRole('dialog').getByRole('button', { name: m.retention.horizon.save }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(horizon).toHaveText('4')

  // The User list is read-only; the User who never acted can be deleted.
  await page.goto('/settings/users')
  const users = page.locator('section', {
    has: page.getByRole('heading', { name: m.retention.users.title }),
  })
  await expect(users.getByText(erika.name)).toBeVisible()
  await expect(users.getByText(m.retention.users.named)).toHaveCount(1)
  await users.getByRole('button', { name: `${m.retention.users.delete}: ${nina.name}` }).click()
  await page.getByRole('dialog').getByRole('button', { name: m.retention.users.delete }).click()
  await expect(users.getByText(nina.name)).toHaveCount(0)

  // Ten years on, the Retention Period of the Invoice has ended. The session has run out too.
  stack.advanceClock(10 * yearMs)
  await page.goto('/auth/login')
  await page.goto('/settings/retention')
  const purgeList = page.locator('section', {
    has: page.getByRole('heading', { name: m.retention.purge.title }),
  })
  await expect(purgeList.getByText(number)).toBeVisible()
  await expect(purgeList.getByText(customerName)).toBeVisible()

  // Select all, and confirm once, with the word.
  await purgeList.getByRole('button', { name: m.retention.purge.selectAll }).click()
  await purgeList.getByRole('button', { name: /^Auswahl löschen \(\d+\)$/ }).click()
  const purgeDialog = page.getByRole('dialog')
  const purgeNow = purgeDialog.getByRole('button', { name: m.retention.purge.confirmButton })
  await expect(purgeNow).toBeDisabled()
  // Only the word the dialog names opens the way.
  const word = purgeDialog.getByRole('textbox')
  await word.fill('ja')
  await expect(purgeNow).toBeDisabled()
  await word.press('Enter')
  await expect(purgeDialog).toBeVisible()
  await word.fill(m.retention.purge.word)
  await purgeNow.click()
  await expect(purgeList.getByRole('status')).toBeVisible()
  await expect(purgeList.getByText(number)).toHaveCount(0)

  // The document is gone from the documents.
  await page.goto('/documents')
  await expect(page.getByText(m.documents.empty)).toBeVisible()
  await expect(page.getByText(number)).toHaveCount(0)
})
