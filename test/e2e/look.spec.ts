import type { Page } from '@playwright/test'
import { de } from '../../src/shared/i18n/de.ts'
import { contrastProblems } from '../support/contrast.ts'
import { operatorMasterData } from '../support/operator.ts'
import { accessClaim, expect, type Stack, test } from './stack.ts'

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

async function logIn(page: Page, stack: Stack) {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()
  return apiOf(page)
}

/** A Customer with an Assignment, and what prices it. */
async function assignedCustomer(api: ReturnType<typeof apiOf>, assignment: object = {}) {
  await api.mutate('sync.run')
  await api.mutate('operator.save', operatorMasterData())
  const authorizations =
    await api.query<{ id: string; label: string; firstTransactionDay: string }[]>(
      'authorizations.list',
    )
  const authorization = authorizations.find((candidate) => candidate.label === card)
  if (!authorization) throw new Error(`the fixtures have no Authorization named ${card}`)
  const day = authorization.firstTransactionDay
  await api.mutate('priceVersions.create', { validFrom: day, energyPrice: '0.45' })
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
    validFrom: day,
    ...assignment,
  })
  return { customer, authorization, day }
}

test('every main page has the contrast the spec demands, and fits its width', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer, authorization, day } = await assignedCustomer(api)
  const draftOf = () =>
    api.mutate<{ id: string }>('invoices.createDraft', {
      customerId: customer.id,
      period: { from: day, to: day },
    })
  const cancelled = await draftOf()
  await api.mutate('invoices.issue', { id: cancelled.id })
  await api.mutate('invoices.cancel', { id: cancelled.id, reason: 'Falscher Tarif' })
  const draft = await draftOf()
  const [tariff] = await api.query<{ id: string }[]>('tariffs.list')

  const problems: Record<string, string[]> = {}
  for (const path of [
    '/',
    '/customers',
    `/customers/${customer.id}`,
    '/invoicing-run',
    `/invoicing-run/${draft.id}`,
    '/documents',
    `/documents/${cancelled.id}`,
    '/transactions',
    '/authorizations',
    `/authorizations/${authorization.id}`,
    '/stations',
    '/tariffs',
    `/tariffs/${tariff?.id}`,
    '/settings',
    '/more',
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.waitForLoadState('networkidle')
    const found = await contrastProblems(page)
    const tooWide = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    if (tooWide) found.push('the page scrolls sideways')
    if (found.length > 0) problems[path] = found
  }
  expect(problems).toEqual({})
})

test('a list that failed to load says so and can be tried again', async ({ page, stack }) => {
  const api = await logIn(page, stack)
  await assignedCustomer(api)
  const list = /\/trpc\/[^?]*customers\.list/
  await page.route(list, (route) => route.fulfill({ status: 500, body: 'broken' }))
  await page.goto('/customers')

  // Not "no Customers yet": nobody knows whether there are any.
  await expect(page.getByRole('alert')).toContainText(m.table.failed, { timeout: 15_000 })
  await expect(page.getByText(m.customers.empty)).toHaveCount(0)

  await page.unroute(list)
  await page.getByRole('button', { name: m.table.retry }).click()
  await expect(page.getByRole('link', { name: customerName })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a search without a match can be reset', async ({ page, stack }) => {
  const api = await logIn(page, stack)
  await assignedCustomer(api)
  await page.goto('/customers')
  await expect(page.getByRole('link', { name: customerName })).toBeVisible()

  await page.getByLabel(m.common.search).fill('Niemand')
  await expect(page.getByText(m.customers.noMatch)).toBeVisible()
  await page.getByRole('button', { name: m.table.reset }).click()
  await expect(page.getByLabel(m.common.search)).toHaveValue('')
  await expect(page.getByRole('link', { name: customerName })).toBeVisible()
})

test('a User opens the menu of a row by keyboard, and goes back to the list', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer } = await assignedCustomer(api)
  await page.goto(`/customers/${customer.id}`)

  const menu = page.getByRole('button', { name: `${m.table.actions}: ${card}` })
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: m.assignments.change })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('heading', { name: m.assignments.edit.replace('{{label}}', card) }),
  ).toBeVisible()

  await page.getByRole('main').getByRole('link', { name: m.nav.customers, exact: true }).click()
  await expect(page).toHaveURL(/\/customers$/)
})

test('the menu of a row works within a dialog, and Escape closes only the menu', async ({
  page,
  stack,
}) => {
  const api = await logIn(page, stack)
  const { customer } = await assignedCustomer(api, {
    billingMode: 'receiptOnly',
    costBasis: { method: 'householdSupplierPrice', householdPrice: '0.30' },
  })
  await page.goto(`/customers/${customer.id}`)
  await page.getByRole('button', { name: `${m.table.actions}: ${card}` }).click()
  await page.getByRole('menuitem', { name: m.costBasis.change }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: m.table.actions }).last().click()
  await expect(page.getByRole('menuitem', { name: m.common.edit })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menuitem')).toHaveCount(0)
  await expect(dialog).toBeVisible()

  await dialog.getByRole('button', { name: m.table.actions }).last().click()
  await page.getByRole('menuitem', { name: m.common.delete }).hover()
  expect(await contrastProblems(page)).toEqual([])
  await page.getByRole('menuitem', { name: m.common.edit }).click()
  await expect(dialog.getByLabel(m.costBasis.householdPrice)).toHaveValue('0.3')
  expect(await contrastProblems(page)).toEqual([])

  // Closed, the dialog gives the focus back to the row it was opened from.
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: `${m.table.actions}: ${card}` })).toBeFocused()
  const add = page.getByRole('button', { name: m.assignments.add, exact: true })
  await add.hover()
  // The colour changes over a moment.
  await add.evaluate((button) => Promise.all(button.getAnimations().map((each) => each.finished)))
  expect(await contrastProblems(page)).toEqual([])
})
