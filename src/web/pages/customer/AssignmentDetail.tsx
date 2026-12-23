import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import {
  type Assignment,
  PeriodDialog,
  TariffDialog,
  useAssignmentActs,
  useTariffs,
} from '@/components/AssignmentActs'
import { Badge } from '@/components/Badge'
import { Card } from '@/components/Card'
import { ChargingReceiptList } from '@/components/ChargingReceiptList'
import { CostBasisTables } from '@/components/CostBasis'
import { CreateChargingReceipt } from '@/components/CreateChargingReceipt'
import { ArchivedCustomerNotice } from '@/components/CustomerActs'
import { EditButton } from '@/components/EditForm'
import { Facts } from '@/components/Facts'
import { PageHeader } from '@/components/PageHeader'
import { PriceKindNotices } from '@/components/PriceKindNotices'
import { RowMenu } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { VehicleAndEmployer } from '@/components/VehicleAndEmployer'
import { api } from '@/lib/api'
import { useFormat, useToday } from '@/lib/format'
import { NotFound } from '../NotFound.tsx'
import { isGone, PageNotLoaded } from '../PageNotLoaded.tsx'

type WithCustomer = Assignment & {
  customer: { id: string; name: string; archivedAt: string | null; bothPriceKinds: boolean }
}

/** An Assignment: its period, and what prices its Transactions. */
export function AssignmentDetail() {
  const { id: customerId = '', assignmentId: id = '' } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const assignment = useQuery(api.assignments.get.queryOptions({ id }, { retry: false }))
  const page = `/customers/${customerId}`
  const acts = useAssignmentActs({ onDeleted: () => navigate(page, { replace: true }) })
  const today = useToday()
  if (!assignment.data || isGone(assignment)) return <PageNotLoaded query={assignment} />
  if (assignment.data.customer.id !== customerId) return <NotFound />
  const { data } = assignment
  const locked = data.customer.archivedAt !== null
  const state = data.ended ? 'past' : data.validFrom > today ? 'future' : 'current'
  return (
    <>
      <PageHeader
        title={data.authorization.label}
        back={{ to: page, label: data.customer.name }}
        details={
          <span className="flex flex-wrap items-center gap-2">
            {t('assignments.assignment')} · {t('assignments.token')} {data.authorization.tokenValue}
            <Badge>{t(`common.states.${state}`)}</Badge>
          </span>
        }
      >
        {!locked && <RowMenu inHeader of={data.authorization.label} items={acts.itemsOf(data)} />}
      </PageHeader>
      <ArchivedCustomerNotice archivedAt={data.customer.archivedAt} />
      <div className="mb-6 space-y-3 empty:hidden">
        <PriceKindNotices
          // Only an invoiced Assignment that goes on is one of those that lead to it.
          bothPriceKinds={
            data.customer.bothPriceKinds && data.billingMode === 'invoiced' && !data.ended
          }
          assignments={[data]}
        />
      </div>
      <div className="gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
        <div className="min-w-0">
          {data.costBasis ? (
            <>
              <CostBasisTables
                assignment={{ ...data, costBasis: data.costBasis }}
                locked={locked}
              />
              <ChargingReceipts assignment={data} locked={locked} />
            </>
          ) : (
            <Tariff assignment={data} locked={locked} />
          )}
        </div>
        <div>
          <Period assignment={data} locked={locked} />
          {data.costBasis && <VehicleAndEmployer assignment={data} locked={locked} />}
        </div>
      </div>
      {acts.dialog}
    </>
  )
}

function Period({ assignment, locked }: { assignment: WithCustomer; locked: boolean }) {
  const { t } = useTranslation()
  const format = useFormat()
  const [editing, setEditing] = useState(false)
  return (
    <Card
      title={t('assignments.periodAndMode')}
      action={!locked && <EditButton onClick={() => setEditing(true)} />}
    >
      <Facts
        facts={[
          { label: t('assignments.validFrom'), value: format.day(assignment.validFrom) },
          {
            label: t('assignments.lastDay'),
            value: assignment.validTo ? format.day(assignment.validTo) : t('common.openEnded'),
          },
          {
            label: t('assignments.billingMode'),
            value: t(`assignments.billingModes.${assignment.billingMode}`),
          },
          {
            label: t('assignments.authorization'),
            value: (
              <Link to={`/authorizations/${assignment.authorization.id}`} className="underline">
                {assignment.authorization.label}
              </Link>
            ),
          },
        ]}
      />
      {editing && <PeriodDialog assignment={assignment} onClose={() => setEditing(false)} />}
    </Card>
  )
}

function Tariff({ assignment, locked }: { assignment: WithCustomer; locked: boolean }) {
  const { t } = useTranslation()
  const { nameOf, defaultId } = useTariffs()
  const [editing, setEditing] = useState(false)
  const tariffId = assignment.tariff?.id ?? defaultId
  const name = nameOf(assignment.tariff)
  return (
    <Card
      title={t('assignments.tariff')}
      intro={t('assignments.tariffHint')}
      action={!locked && <EditButton onClick={() => setEditing(true)} />}
    >
      <Facts
        facts={[
          {
            label: t('assignments.tariffOfAssignment'),
            value: tariffId ? (
              <Link to={`/tariffs/${tariffId}`} className="underline">
                {name}
              </Link>
            ) : (
              name
            ),
          },
        ]}
      />
      {editing && <TariffDialog assignment={assignment} onClose={() => setEditing(false)} />}
    </Card>
  )
}

function ChargingReceipts({ assignment, locked }: { assignment: WithCustomer; locked: boolean }) {
  const { t } = useTranslation()
  const receipts = useQuery(api.chargingReceipts.list.queryOptions({ assignmentId: assignment.id }))
  const [creating, setCreating] = useState(false)
  return (
    <>
      <ChargingReceiptList
        title={t('chargingReceipts.ofAssignment')}
        intro={t('chargingReceipts.intro')}
        query={receipts}
        receipts={receipts.data ?? []}
        empty={t('common.none')}
        action={
          !locked && (
            <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
              <Plus /> {t('chargingReceipts.create')}
            </Button>
          )
        }
      />
      {creating && (
        <CreateChargingReceipt assignment={assignment} onClose={() => setCreating(false)} />
      )}
    </>
  )
}
