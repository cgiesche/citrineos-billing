import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { ArchivedCustomerNotice, useCustomerActs } from '@/components/CustomerActs'
import { DocumentTable } from '@/components/DocumentTable'
import { KeyFigures } from '@/components/KeyFigures'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu } from '@/components/RowMenu'
import { Tabs } from '@/components/Tabs'
import { TransactionTable } from '@/components/TransactionTable'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { isGone, PageNotLoaded } from '../PageNotLoaded.tsx'
import { Assignments } from './Assignments.tsx'
import { MasterData } from './MasterData.tsx'

type Tab = 'assignments' | 'transactions' | 'documents' | 'masterData'

/** The address of each tab below that of the Customer; the first is the page itself. */
export const customerTabs: Record<Tab, string> = {
  assignments: '',
  transactions: '/transactions',
  documents: '/documents',
  masterData: '/master-data',
}

/** A Customer: how it stands, and one tab each for its Assignments, Transactions, documents and master data. */
export function CustomerDetail({ tab }: { tab: Tab }) {
  const { id = '' } = useParams()
  const customer = useQuery(api.customers.get.queryOptions({ id }, { retry: false }))
  if (!customer.data || isGone(customer)) return <PageNotLoaded query={customer} />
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
      {tab === 'transactions' && (
        <TransactionTable title={t('nav.transactions')} customerId={customer.id} />
      )}
      {tab === 'documents' && (
        <DocumentTable
          title={t('documents.ofCustomer')}
          empty={t('documents.noneOfCustomer')}
          customerId={customer.id}
        />
      )}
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
    number: string | null
    issuedOn: string | null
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
          note: lastDocument?.issuedOn && format.day(lastDocument.issuedOn),
        },
      ]}
    />
  )
}
