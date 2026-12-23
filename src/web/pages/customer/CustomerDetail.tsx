import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ChargingReceiptList } from '@/components/ChargingReceiptList'
import { ArchivedCustomerNotice, useCustomerActs } from '@/components/CustomerActs'
import { InvoiceList } from '@/components/InvoiceList'
import { KeyFigures } from '@/components/KeyFigures'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu } from '@/components/RowMenu'
import { Tabs } from '@/components/Tabs'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { NotFound } from '../NotFound.tsx'
import { Assignments } from './Assignments.tsx'
import { MasterData } from './MasterData.tsx'

type Tab = 'assignments' | 'documents' | 'masterData'

/** The address of each tab below that of the Customer; the first is the page itself. */
export const customerTabs: Record<Tab, string> = {
  assignments: '',
  documents: '/documents',
  masterData: '/master-data',
}

/** A Customer: how it stands, and one tab each for its Assignments, documents and master data. */
export function CustomerDetail({ tab }: { tab: Tab }) {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const customer = useQuery(api.customers.get.queryOptions({ id }, { retry: false }))
  if (customer.isError) return <NotFound />
  if (!customer.data) return <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
  // Another tab or another Customer starts over: nothing is being edited there.
  return <Loaded key={`${id}${tab}`} tab={tab} customer={customer.data} />
}

type Customer = Parameters<typeof useCustomerActs>[0] &
  Parameters<typeof Assignments>[0]['customer'] &
  Parameters<typeof MasterData>[0]['customer'] & { keyFigures: Figures }

function Loaded({ tab, customer }: { tab: Tab; customer: Customer }) {
  const { t } = useTranslation()
  const acts = useCustomerActs(customer)
  const [editing, setEditing] = useState(false)
  const page = `/customers/${customer.id}`
  return (
    <>
      <PageHeader
        title={customer.name}
        back={{ to: '/customers', label: t('nav.customers') }}
        details={`${t('customers.customerNumber')} ${customer.customerNumber} · ${t(`customers.kinds.${customer.kind}`)}`}
      >
        <RowMenu inHeader of={customer.name} items={acts.items} disabled={editing} />
      </PageHeader>
      <ArchivedCustomerNotice archivedAt={customer.archivedAt} />
      <CustomerFigures figures={customer.keyFigures} />
      <Tabs
        label={t('customers.tabs.label')}
        tabs={(Object.keys(customerTabs) as Tab[]).map((each) => ({
          to: `${page}${customerTabs[each]}`,
          label: t(`customers.tabs.${each}`),
        }))}
      />
      {tab === 'assignments' && <Assignments customer={customer} />}
      {tab === 'documents' && <Documents customer={customer} />}
      {tab === 'masterData' && (
        <MasterData customer={customer} editing={editing} onEditing={setEditing} />
      )}
      {acts.dialog}
    </>
  )
}

type Figures = {
  currentAssignments: number
  openInvoices: number
  overdueInvoices: number
  openCents: number
  lastDocument: {
    type: 'invoice' | 'cancellationInvoice' | 'chargingReceipt'
    id: string
    number: string
    issuedOn: string
  } | null
}

function CustomerFigures({ figures }: { figures: Figures }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { lastDocument } = figures
  return (
    <KeyFigures
      figures={[
        { label: t('customers.figures.currentAssignments'), value: figures.currentAssignments },
        {
          label: t('customers.figures.openInvoices'),
          value: figures.openInvoices,
          note:
            figures.overdueInvoices > 0 &&
            t('customers.figures.overdue', { count: figures.overdueInvoices }),
        },
        {
          label: t('customers.figures.openAmount'),
          value: format.money(figures.openCents),
        },
        {
          label: t('customers.figures.lastDocument'),
          value: lastDocument ? (
            <Link
              to={
                lastDocument.type === 'chargingReceipt'
                  ? `/charging-receipts/${lastDocument.id}`
                  : `/documents/${lastDocument.id}`
              }
              className="underline"
            >
              {lastDocument.number}
            </Link>
          ) : (
            '–'
          ),
          note: lastDocument && format.day(lastDocument.issuedOn),
        },
      ]}
    />
  )
}

/** The Invoices of the Customer, and its Charging Receipts where it can have any. */
function Documents({
  customer: { id, assignments },
}: {
  customer: { id: string; assignments: { billingMode: string }[] }
}) {
  const { t } = useTranslation()
  const invoices = useQuery(api.invoices.list.queryOptions({ customerId: id }))
  const receipts = useQuery(api.chargingReceipts.list.queryOptions({ customerId: id }))
  return (
    <>
      <InvoiceList
        title={t('invoices.ofCustomer')}
        query={invoices}
        invoices={invoices.data ?? []}
        empty={t('common.none')}
      />
      {(assignments.some((assignment) => assignment.billingMode === 'receiptOnly') ||
        receipts.isError ||
        (receipts.data ?? []).length > 0) && (
        <ChargingReceiptList
          title={t('chargingReceipts.ofCustomer')}
          intro={t('chargingReceipts.intro')}
          query={receipts}
          receipts={receipts.data ?? []}
          empty={t('common.none')}
        />
      )}
    </>
  )
}
