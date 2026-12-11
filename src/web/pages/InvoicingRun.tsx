import { useMutation, useQuery } from '@tanstack/react-query'
import type { inferOutput } from '@trpc/tanstack-react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { DraftPane } from '@/components/DraftPane'
import { Field } from '@/components/Field'
import { PageTitle } from '@/components/PageTitle'
import { SendAll } from '@/components/SendAll'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { previousMonth, useFormat } from '@/lib/format'
import { rememberIssued } from '@/lib/just-issued'
import { useFailureText } from '@/lib/refusal'
import { cn } from '@/lib/utils'
import { ChargingReceiptDetail } from './ChargingReceiptDetail.tsx'

type Period = { from: string; to: string }

const isDay = (text: string | null): text is string => /^\d{4}-\d{2}-\d{2}$/.test(text ?? '')

/** The two date fields of a period. */
function PeriodFields({
  period,
  onChange,
}: {
  period: Period
  onChange: (period: Period) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <Field label={`${t('invoices.billingPeriod')}: ${t('common.periodFrom')}`}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            value={period.from}
            onChange={(event) => onChange({ ...period, from: event.target.value })}
          />
        )}
      </Field>
      <Field label={`${t('invoices.billingPeriod')}: ${t('common.periodTo')}`}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            min={period.from}
            value={period.to}
            onChange={(event) => onChange({ ...period, to: event.target.value })}
          />
        )}
      </Field>
    </>
  )
}

/** A link to where an item of the pre-check is fixed. */
function Fix({ to, children }: { to: string; children: string }) {
  return (
    <Link to={to} className="ml-1 whitespace-nowrap font-medium underline">
      {children}
    </Link>
  )
}

type PreCheckItem = inferOutput<typeof api.invoicingRun.preCheck>['items'][number]

/** One item of the pre-check with the link to where it is fixed. */
function PreCheckLine({ item }: { item: PreCheckItem }) {
  const { t } = useTranslation()
  const format = useFormat()
  const fix = (to: string, text: string) => <Fix to={to}>{text}</Fix>
  switch (item.kind) {
    case 'unassigned':
      return (
        <li>
          {t('run.items.unassigned', { count: item.transactions })}
          {fix('/', t('run.fix.unassigned'))}
        </li>
      )
    case 'held':
      return (
        <li>
          {t('run.items.held', { count: item.transactions })}
          {fix('/transactions', t('run.fix.held'))}
        </li>
      )
    case 'noPriceVersion':
      return (
        <li>
          {t('run.items.noPriceVersion', { count: item.transactions })}
          {fix('/tariffs', t('run.fix.noPriceVersion'))}
        </li>
      )
    case 'noCostBasisValue':
      return (
        <li>
          {t('run.items.noCostBasisValue', { count: item.transactions })}
          {item.customers.map((customer) => (
            <Fix key={customer.id} to={`/customers/${customer.id}`}>
              {customer.name}
            </Fix>
          ))}
          {fix('/settings', t('run.fix.noCostBasisValue'))}
        </li>
      )
    case 'ofArchivedCustomer':
      return (
        <li>
          {t('run.items.ofArchivedCustomer', { count: item.transactions })}
          {item.customers.map((customer) => (
            <Fix key={customer.id} to={`/customers/${customer.id}`}>
              {customer.name}
            </Fix>
          ))}
          {fix('/transactions?condition=ofArchivedCustomer', t('run.fix.ofArchivedCustomer'))}
        </li>
      )
    case 'bareTokenLabel':
      return (
        <li>
          {t('run.items.bareTokenLabel')}
          {item.authorizations.map((authorization) => (
            <span key={authorization.id}>
              {fix(`/authorizations/${authorization.id}`, authorization.tokenValue)}
            </span>
          ))}
        </li>
      )
    case 'noIban':
      return (
        <li>
          {t('run.items.noIban', { count: item.drafts })}
          {fix('/settings', t('run.fix.noIban'))}
        </li>
      )
    case 'taxRegimeSwitch':
      return (
        <li>
          {t('run.items.taxRegimeSwitch', {
            days: item.switchDays.map((day) => format.day(day)).join(', '),
          })}
          {item.customers.map((customer) => (
            <Fix key={customer.id} to={`/customers/${customer.id}`}>
              {customer.name}
            </Fix>
          ))}
        </li>
      )
    case 'meteringStatement':
      return (
        <li>
          {t('run.items.meteringStatement')}{' '}
          {item.stations
            .map(
              (station) =>
                `${station.name} (${t(`stations.statements.${station.meteringStatement}`)})`,
            )
            .join(', ')}
          {fix('/stations', t('run.fix.meteringStatement'))}
        </li>
      )
    case 'receiptMeteringStatement':
      return (
        <li>
          {t('run.items.receiptMeteringStatement')}{' '}
          {item.stations.map((station) => station.name).join(', ')}
          {fix('/stations', t('run.fix.meteringStatement'))}
        </li>
      )
  }
}

/**
 * "Create Drafts for a period" (spec section 7.1): the User chooses the
 * period and starts the run, which syncs first; then the pre-check is shown
 * as a warning with links to where each item is fixed, and the User creates
 * the Drafts, whatever it lists. The period of a started run is kept in the
 * address, so that it is still there after an item was fixed elsewhere.
 */
function CreateDrafts() {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const [search, setSearch] = useSearchParams()
  const [from, to] = [search.get('from'), search.get('to')]
  const started: Period | undefined =
    isDay(from) && isDay(to) && from <= to ? { from, to } : undefined
  const [period, setPeriod] = useState<Period>(() => started ?? previousMonth())
  const sync = useMutation(api.invoicingRun.sync.mutationOptions())
  const preCheck = useQuery(
    api.invoicingRun.preCheck.queryOptions(
      { period: started ?? period },
      { enabled: started !== undefined && !sync.isPending },
    ),
  )
  const create = useMutation(api.invoicingRun.createDrafts.mutationOptions())
  // A sync that could not even be asked for did not happen either.
  const syncProblem = sync.isError ? 'failed' : sync.data?.outcome

  return (
    <Card title={t('run.title')} intro={t('run.intro')}>
      <form
        className="grid gap-4 sm:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault()
          create.reset()
          setSearch(period, { replace: true })
          sync.mutate()
        }}
      >
        <PeriodFields period={period} onChange={setPeriod} />
        <div className="flex items-end">
          <Button type="submit" disabled={sync.isPending}>
            {sync.isPending ? t('run.syncing') : t('run.start')}
          </Button>
        </div>
      </form>

      {started && !sync.isPending && (
        <div className="mt-5 space-y-3 border-t pt-4">
          <p className="text-sm font-medium">
            {t('run.periodChosen', { from: format.day(started.from), to: format.day(started.to) })}
          </p>
          {syncProblem && syncProblem !== 'done' && (
            <Notice tone="warning">
              {t('run.syncNotDone')} {t(`run.syncOutcomes.${syncProblem}`)}
            </Notice>
          )}
          {preCheck.isError && <Notice tone="error">{failureText(preCheck.error)}</Notice>}
          {preCheck.data &&
            (preCheck.data.items.length === 0 ? (
              <Notice tone="success">{t('run.preCheckClean')}</Notice>
            ) : (
              <Notice tone="warning">
                <p className="font-medium">{t('run.preCheckTitle')}</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {preCheck.data.items.map((item) => (
                    <PreCheckLine key={item.kind} item={item} />
                  ))}
                </ul>
                <p className="mt-2">{t('run.preCheckProceed')}</p>
              </Notice>
            ))}
          {preCheck.data && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={create.isPending || preCheck.data.drafts === 0}
                onClick={() => create.mutate({ period: started })}
              >
                {preCheck.data.items.length > 0
                  ? t('run.createDraftsAnyway')
                  : t('run.createDrafts')}
              </Button>
              <p className="text-sm text-muted-foreground">
                {preCheck.data.drafts === 0
                  ? t('run.nothingDue')
                  : t('run.draftsDue', { count: preCheck.data.drafts })}
              </p>
            </div>
          )}
          {create.isSuccess && (
            <Notice tone="success">{t('run.created', { count: create.data.created })}</Notice>
          )}
          {create.isError && <Notice tone="error">{failureText(create.error)}</Notice>}
        </div>
      )}
    </Card>
  )
}

/** The variant of the run for one Customer with a free Billing Period. */
function CreateSingleDraft() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { search } = useLocation()
  const failureText = useFailureText()
  const customers = useQuery(api.customers.list.queryOptions())
  const [customerId, setCustomerId] = useState('')
  const [period, setPeriod] = useState(previousMonth)
  const create = useMutation(
    api.invoices.createDraft.mutationOptions({
      // The first of them opens; the others stand in the list of Drafts.
      onSuccess: (created) => navigate(`/invoicing-run/${created.id}${search}`),
    }),
  )
  return (
    <Card title={t('run.singleTitle')} intro={t('invoices.createDraftIntro')}>
      <form
        className="grid gap-4 sm:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault()
          create.mutate({ customerId, period })
        }}
      >
        <Field label={t('invoices.customer')}>
          {(id) => (
            <Select
              id={id}
              required
              value={customerId}
              onChange={(event) => setCustomerId(event.target.value)}
            >
              <option value="">{t('invoices.chooseCustomer')}</option>
              {customers.data?.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} ({customer.customerNumber})
                </option>
              ))}
            </Select>
          )}
        </Field>
        <PeriodFields period={period} onChange={setPeriod} />
        <div className="sm:col-span-3">
          <Button type="submit" variant="outline" disabled={create.isPending}>
            {t('invoices.createDraft')}
          </Button>
        </div>
        {create.isError && (
          <div className="sm:col-span-3">
            <Notice tone="error">{failureText(create.error)}</Notice>
          </div>
        )}
        {create.data && create.data.drafts.length > 1 && (
          <div className="sm:col-span-3">
            <Notice tone="warning">
              {t('invoices.severalDraftsCreated', { count: create.data.drafts.length })}
            </Notice>
          </div>
        )}
      </form>
    </Card>
  )
}

const badge =
  'rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900'

type DocumentKind = 'invoice' | 'chargingReceipt'

/** The colour of a document type, by which the two are told apart at a glance. */
const kindBadge: Record<DocumentKind, string> = {
  invoice: 'border-sky-300 bg-sky-50 text-sky-900',
  chargingReceipt: 'border-violet-300 bg-violet-50 text-violet-900',
}

/** Where the pane of a Draft is, within the Invoicing run. */
const paneOf = (kind: DocumentKind, id: string) =>
  kind === 'invoice' ? `/invoicing-run/${id}` : `/invoicing-run/charging-receipts/${id}`

/**
 * Review and Issue (spec section 7.2): the Drafts of both document types as
 * one list, and the chosen Draft with its preview and actions in a pane
 * beside it, which fills the screen where there is no room for both. "Issue
 * all" covers every Draft without missing data.
 */
function ReviewDrafts({ selected }: { selected: { kind: DocumentKind; id: string } | undefined }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { search } = useLocation()
  const failureText = useFailureText()
  const list = useQuery(api.invoicingRun.drafts.queryOptions())
  // In the order of the Customer Numbers.
  const drafts = list.data ?? []
  const complete = drafts.filter((draft) => !draft.issueBlocked).length
  const [confirming, setConfirming] = useState(false)
  const issueAll = useMutation(
    api.invoicingRun.issueAll.mutationOptions({
      // "Send all" covers them.
      onSuccess: ({ issued }) =>
        rememberIssued(
          drafts.flatMap(({ kind, id }) => (issued.includes(id) ? [{ kind, id }] : [])),
        ),
      onSettled: () => setConfirming(false),
    }),
  )

  return (
    <Card title={t('run.reviewTitle')}>
      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:gap-6">
        <div>
          {drafts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {list.isPending ? t('app.loading') : t('invoices.noDrafts')}
            </p>
          ) : (
            <ul className="divide-y rounded-md border">
              {drafts.map((draft) => (
                <li key={draft.id}>
                  <Link
                    to={`${paneOf(draft.kind, draft.id)}${search}`}
                    aria-current={draft.id === selected?.id ? 'true' : undefined}
                    className={cn(
                      'block px-3 py-2 text-sm hover:bg-accent',
                      draft.id === selected?.id && 'bg-accent',
                    )}
                  >
                    <span className="flex justify-between gap-3 font-medium">
                      <span className="min-w-0 truncate">
                        {draft.customerName} ({draft.customerNumber})
                      </span>
                      <span className="whitespace-nowrap">
                        {/* A Charging Receipt with quantity only has no money total. */}
                        {draft.totalCents === null ? '–' : format.money(draft.totalCents)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span
                        className={cn(
                          'rounded-md border px-1.5 py-0.5 font-medium',
                          kindBadge[draft.kind],
                        )}
                      >
                        {t(`run.kinds.${draft.kind}`)}
                      </span>
                      {format.day(draft.period.from)} – {format.day(draft.period.to)}
                      {draft.vehicleReference && <span>{draft.vehicleReference}</span>}
                      {draft.priceKind && (
                        <span className="rounded-md border px-1.5 py-0.5 font-medium">
                          {t(`invoices.priceKinds.${draft.priceKind}`)}
                        </span>
                      )}
                      {draft.blockedLine ? (
                        <span className={badge}>{t('invoices.blockedLine')}</span>
                      ) : (
                        draft.issueBlocked && <span className={badge}>{t('run.missingData')}</span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 space-y-3">
            {confirming ? (
              <>
                <Notice tone="warning">
                  {t('run.issueAllConfirm', { count: complete })}
                  {drafts.length > complete &&
                    ` ${t('run.issueAllSkips', { count: drafts.length - complete })}`}
                </Notice>
                <div className="flex flex-wrap gap-3">
                  <Button disabled={issueAll.isPending} onClick={() => issueAll.mutate()}>
                    {t('run.issueAllNow')}
                  </Button>
                  <Button variant="outline" onClick={() => setConfirming(false)}>
                    {t('common.cancel')}
                  </Button>
                </div>
              </>
            ) : (
              <Button
                disabled={complete === 0}
                onClick={() => {
                  issueAll.reset()
                  setConfirming(true)
                }}
              >
                {t('run.issueAll')}
              </Button>
            )}
            {issueAll.isSuccess && (
              <Notice tone={issueAll.data.skipped.length > 0 ? 'warning' : 'success'}>
                {t('run.issuedAll', {
                  issued: issueAll.data.issued.length,
                  skipped: issueAll.data.skipped.length,
                })}{' '}
                <Link to="/documents" className="font-medium underline">
                  {t('nav.documents')}
                </Link>
              </Notice>
            )}
            {issueAll.isError && <Notice tone="error">{failureText(issueAll.error)}</Notice>}
          </div>
        </div>

        {selected ? (
          <div className="fixed inset-0 z-30 overflow-y-auto bg-background p-4 xl:static xl:z-auto xl:overflow-visible xl:p-0">
            <Button asChild variant="outline" size="sm" className="mb-4 xl:hidden">
              <Link to={`/invoicing-run${search}`}>{t('run.backToList')}</Link>
            </Button>
            {selected.kind === 'invoice' ? (
              <DraftPane key={selected.id} id={selected.id} />
            ) : (
              <ChargingReceiptDetail
                key={selected.id}
                pane={{ id: selected.id, list: `/invoicing-run${search}` }}
              />
            )}
          </div>
        ) : (
          drafts.length > 0 && (
            <p className="hidden text-sm text-muted-foreground xl:block">{t('run.selectDraft')}</p>
          )
        )}
      </div>
    </Card>
  )
}

/**
 * The Invoicing run (spec section 7): only a User starts it, there is no
 * scheduler. Drafts for a period with the pre-check, the review list with
 * the pane of the chosen Draft, and the variant for one Customer.
 */
export function InvoicingRun({ selects = 'invoice' }: { selects?: DocumentKind }) {
  const { t } = useTranslation()
  const { id } = useParams()
  return (
    <>
      <PageTitle>{t('nav.invoicingRun')}</PageTitle>
      <CreateDrafts />
      <ReviewDrafts selected={id ? { kind: selects, id } : undefined} />
      <SendAll />
      <CreateSingleDraft />
    </>
  )
}
