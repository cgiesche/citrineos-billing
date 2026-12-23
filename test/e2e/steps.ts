import type { Locator, Page } from '@playwright/test'
import { de } from '../../src/shared/i18n/de.ts'
import { operatorMasterData } from '../support/operator.ts'
import { accessClaim, expect, type Stack } from './stack.ts'

export const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
}
export const card = 'Testkarte Blau'
export const customerName = 'Anna Beispiel'

/** Calls an API procedure with the session of the page, as the web UI does. */
export function apiOf(page: Page) {
  const unwrap = async <T>(response: Awaited<ReturnType<typeof page.request.get>>) => {
    const answer = (await response.json()) as { result?: { data: T }; error?: { message: string } }
    if (!answer.result) throw new Error(`${response.url()}: ${answer.error?.message}`)
    return answer.result.data
  }
  const query = async <T>(procedure: string, input?: unknown) =>
    unwrap<T>(
      await page.request.get(`/trpc/${procedure}`, {
        params: input === undefined ? {} : { input: JSON.stringify(input) },
      }),
    )
  return {
    query,
    /** The rows of a paged list; no fixture has more than one page of them. */
    all: async <T>(procedure: string) =>
      (await query<{ rows: T[] }>(procedure, { size: 100 })).rows,
    mutate: async <T>(procedure: string, input?: unknown) =>
      unwrap<T>(
        await page.request.post(`/trpc/${procedure}`, {
          headers: { 'content-type': 'application/json' },
          ...(input === undefined ? {} : { data: input }),
        }),
      ),
  }
}

export async function logIn(page: Page, stack: Stack) {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()
  return apiOf(page)
}

/** A Customer with an Assignment, and what prices it. */
export async function assignedCustomer(api: ReturnType<typeof apiOf>, assignment: object = {}) {
  await api.mutate('sync.run')
  await api.mutate('operator.save', operatorMasterData())
  const authorizations = await api.all<{ id: string; label: string; firstTransactionDay: string }>(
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
  const created = await api.mutate<{ id: string }>('assignments.create', {
    customerId: customer.id,
    authorizationId: authorization.id,
    validFrom: day,
    ...assignment,
  })
  return { customer, authorization, assignment: created, day }
}

/** Chooses an act in the menu of a table row. */
export async function chooseInMenu(page: Page, row: Locator, act: string) {
  await row.getByRole('button', { name: de.table.actions }).click()
  await page.getByRole('menuitem', { name: act }).click()
}

/** Chooses an act in the menu in the head of the page of an object, which `of` names. */
export async function chooseInHeader(page: Page, of: string, act: string) {
  await page.getByRole('button', { name: `${de.table.actions}: ${of}`, exact: true }).click()
  await page.getByRole('menuitem', { name: act }).click()
}
