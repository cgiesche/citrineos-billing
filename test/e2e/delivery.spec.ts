import type { Page } from '@playwright/test'
import { de } from '../../src/shared/i18n/de.ts'
import { operatorMasterData } from '../support/operator.ts'
import { accessClaim, expect, test } from './stack.ts'

// The browser asks for German (playwright.config.ts).
const m = de

const erika = { subject: 'user-erika', name: 'Erika Mustermann', email: 'erika@example.test' }
const card = 'Testkarte Blau'
const customerName = 'Anna Beispiel'
const customerEmail = 'anna@example.test'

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

test('a User issues a Draft in the Invoicing run, sends all, then sends the Invoice again and downloads it', async ({
  page,
  stack,
}) => {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()

  // A Customer with an email address and a Draft of its Invoice.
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
    email: customerEmail,
  })
  await api.mutate('assignments.create', {
    customerId: customer.id,
    authorizationId: authorization.id,
  })
  const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
    customerId: customer.id,
    period: { from: chargedOn, to: chargedOn },
  })

  // Issue the Draft in the pane of the Invoicing run.
  await page.goto(`/invoicing-run/${draft.id}`)
  await page.getByRole('button', { name: m.invoices.issue, exact: true }).click()
  await page.getByRole('button', { name: m.invoices.issueNow, exact: true }).click()
  await expect(page.getByText(m.invoices.noDrafts)).toBeVisible()

  // "Send all" lists the document just issued with its recipient, and asks once more.
  const sendAll = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: m.delivery.sendAll.title, exact: true }) })
  await expect(sendAll.getByRole('listitem')).toContainText(`${customerName}: ${customerEmail}`)
  await sendAll.getByRole('button', { name: m.delivery.sendAll.action, exact: true }).click()
  await expect(sendAll.getByRole('alert')).toContainText(customerEmail)
  expect(stack.smtp.received).toHaveLength(0)
  await sendAll.getByRole('button', { name: m.delivery.sendAll.now, exact: true }).click()
  await expect(sendAll.getByRole('status')).toContainText('1 an den Mailserver übergeben')
  expect(stack.smtp.received.map((mail) => mail.envelope.to)).toEqual([[customerEmail]])
  // Sent, the document is no longer covered.
  await expect(sendAll.getByRole('listitem')).toHaveCount(0)

  // The Invoice shows the Delivery: handed to the mail server, never "delivered".
  await page.goto(`/documents/${draft.id}`)
  const delivery = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: m.delivery.title, exact: true }) })
  await expect(delivery.getByRole('row').filter({ hasText: customerEmail })).toContainText(
    m.delivery.outcomes.accepted,
  )
  await expect(delivery.getByText(m.delivery.notYetSent)).toHaveCount(0)

  // The send dialog starts with the Customer's address; the User adds one for this send.
  await delivery.getByRole('button', { name: m.delivery.send, exact: true }).click()
  const dialog = page.getByRole('dialog')
  const recipients = dialog.getByLabel(m.delivery.dialog.recipients)
  await expect(recipients).toHaveValue(customerEmail)
  await recipients.fill(`${customerEmail}, buchhaltung@example.test`)
  await dialog.getByRole('button', { name: m.delivery.dialog.sendNow, exact: true }).click()
  await expect(dialog.getByRole('status')).toHaveText(m.delivery.result.accepted)
  expect(stack.smtp.received.at(-1)?.envelope.to).toEqual([
    customerEmail,
    'buchhaltung@example.test',
  ])
  await dialog.getByRole('button', { name: m.delivery.dialog.close, exact: true }).click()
  await expect(
    delivery.getByRole('row').filter({ hasText: 'buchhaltung@example.test' }),
  ).toBeVisible()

  // The explicit "Download" hands the file over and is recorded.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    delivery.getByRole('link', { name: m.delivery.download, exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^Rechnung-.+\.pdf$/)
  await expect(
    delivery.getByRole('row').filter({ hasText: m.delivery.channels.download }),
  ).toBeVisible()
})

test('the settings page sends a test email to the logged-in User', async ({ page, stack }) => {
  stack.provider.signInAs({ ...erika, claims: { [accessClaim.name]: [accessClaim.value] } })
  await page.goto('/')
  await expect(page.getByRole('navigation')).toBeVisible()
  await apiOf(page).mutate('operator.save', operatorMasterData())

  await page.goto('/settings')
  const email = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: m.delivery.settings.title, exact: true }) })
  await email.getByLabel(m.delivery.settings.bcc).fill('archiv@example.test')
  await email.getByRole('button', { name: m.common.save, exact: true }).click()
  await expect(email.getByText(m.common.saved)).toBeVisible()

  await email.getByRole('button', { name: m.delivery.settings.test, exact: true }).click()

  await expect(email.getByRole('status')).toContainText(erika.email)
  expect(stack.smtp.received.at(-1)?.envelope.to).toEqual([erika.email, 'archiv@example.test'])
})
