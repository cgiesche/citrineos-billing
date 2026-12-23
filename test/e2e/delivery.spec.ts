import { de } from '../../src/shared/i18n/de.ts'
import { operatorMasterData } from '../support/operator.ts'
import { accessClaim, expect, test } from './stack.ts'
import { apiOf } from './steps.ts'

// The browser asks for German (playwright.config.ts).
const m = de

const erika = { subject: 'user-erika', name: 'Erika Mustermann', email: 'erika@example.test' }
const card = 'Testkarte Blau'
const customerName = 'Anna Beispiel'
const customerEmail = 'anna@example.test'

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
    .filter({ has: page.getByRole('heading', { name: m.run.steps.send, exact: true }) })
  await expect(sendAll.getByRole('listitem')).toContainText(`${customerName}: ${customerEmail}`)
  await sendAll.getByRole('button', { name: m.delivery.sendAll.action, exact: true }).click()
  const asking = page.getByRole('dialog', { name: m.delivery.sendAll.title })
  await expect(asking.getByRole('listitem')).toContainText(customerEmail)
  expect(stack.smtp.received).toHaveLength(0)
  await asking.getByRole('button', { name: m.delivery.sendAll.now, exact: true }).click()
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
  await page.getByRole('button', { name: m.delivery.send, exact: true }).click()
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

  await page.goto('/settings/email')
  await page.getByRole('button', { name: m.common.edit }).click()
  await page.getByLabel(m.delivery.settings.bcc).fill('archiv@example.test')
  await page.getByRole('button', { name: m.delivery.settings.save }).click()
  await expect(page.getByText('archiv@example.test')).toBeVisible()

  await page.getByRole('button', { name: m.delivery.settings.test, exact: true }).click()

  await expect(page.getByRole('main').getByRole('status')).toContainText(erika.email)
  expect(stack.smtp.received.at(-1)?.envelope.to).toEqual([erika.email, 'archiv@example.test'])
})
