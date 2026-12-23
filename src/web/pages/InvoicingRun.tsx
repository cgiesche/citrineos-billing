import { useMutation, useQuery } from '@tanstack/react-query'
import type { inferOutput } from '@trpc/tanstack-react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { Badge } from '@/components/Badge'
import { Card, Notice } from '@/components/Card'
import { CustomerPicker, type PickedCustomer } from '@/components/CustomerPicker'
import { ConfirmDialog, DialogText, FormDialog } from '@/components/Dialog'
import { DraftPane } from '@/components/DraftPane'
import { NotLoaded } from '@/components/NotLoaded'
import { PageHeader } from '@/components/PageHeader'
import { PeriodFields } from '@/components/PeriodFields'
import { SendAll } from '@/components/SendAll'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useFormat, usePreviousMonth } from '@/lib/format'
import { rememberIssued } from '@/lib/just-issued'
import { useFailureText } from '@/lib/refusal'
import { cn } from '@/lib/utils'
import type { TransactionCondition } from '../../shared/conditions.ts'
import { isDay } from '../../shared/days.ts'
import { ChargingReceiptDetail } from './ChargingReceiptDetail.tsx'

type Period = { from: string; to: string }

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
function PreCheckLine({ item, period }: { item: PreCheckItem; period: Period }) {
  const { t } = useTranslation()
  const format = useFormat()
  const fix = (to: string, text: string) => <Fix to={to}>{text}</Fix>
  /** The Transactions of the period of the run in a condition. */
  const inCondition = (condition: TransactionCondition) =>
    `/transactions?from=${period.from}&to=${period.to}&condition=${condition}`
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
          {fix(inCondition('held'), t('run.fix.held'))}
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
          {fix('/settings/tax', t('run.fix.noCostBasisValue'))}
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
          {fix(inCondition('ofArchivedCustomer'), t('run.fix.ofArchivedCustomer'))}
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
          {fix('/settings/company', t('run.fix.noIban'))}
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
          {fix('/stations?filter=notStated', t('run.fix.meteringStatement'))}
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
    from !== null && to !== null && isDay(from) && isDay(to) && from <= to
      ? { from, to }
      : undefined
  const previousMonth = usePreviousMonth()
  const [period, setPeriod] = useState<Period>(() => started ?? previousMonth)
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
    <>
      <Card title={t('run.steps.period')} intro={t('run.intro')}>
        <form
          className="grid gap-4 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault()
            create.reset()
            setSearch(period, { replace: true })
            sync.mutate()
          }}
        >
          <PeriodFields
            fromLabel={`${t('run.period')}: ${t('common.periodFrom')}`}
            toLabel={`${t('run.period')}: ${t('common.periodTo')}`}
            {...period}
            onChange={setPeriod}
          />
          <div className="flex items-end">
            <Button type="submit" disabled={sync.isPending}>
              {sync.isPending ? t('run.syncing') : t('run.start')}
            </Button>
          </div>
        </form>
      </Card>
      <Card title={t('run.steps.preCheck')}>
        {!started || sync.isPending ? (
          <p className="text-sm text-muted-foreground">
            {sync.isPending ? t('run.syncing') : t('run.preCheckFirst')}
          </p>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-medium">
              {t('run.periodChosen', {
                from: format.day(started.from),
                to: format.day(started.to),
              })}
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
                      <PreCheckLine key={item.kind} item={item} period={started} />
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
    </>
  )
}

/** The variant of the run for one Customer with a free period: its Drafts of both document types. */
function CustomerDraftsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { search } = useLocation()
  const [customer, setCustomer] = useState<PickedCustomer>()
  const [period, setPeriod] = useState(usePreviousMonth())
  const create = useMutation(
    api.invoicingRun.createDraftsForCustomer.mutationOptions({
      // The first of them opens; the others stand in the list of Drafts.
      onSuccess: ({ drafts }) => {
        const [first] = drafts
        if (first) {
          navigate(`${paneOf(first.kind, first.id)}${search}`, {
            state:
              drafts.length > 1
                ? ({ act: 'created', drafts: drafts.length } satisfies Outcome)
                : undefined,
          })
        }
        onClose()
      },
    }),
  )
  return (
    <FormDialog
      title={t('run.singleTitle')}
      submitLabel={t('run.createDrafts')}
      pending={create.isPending}
      disabled={!customer}
      error={create.error}
      onClose={onClose}
      onSubmit={() => customer && create.mutate({ customerId: customer.id, period })}
    >
      <DialogText>{t('run.singleIntro')}</DialogText>
      <CustomerPicker className="sm:col-span-2" value={customer} onChange={setCustomer} />
      <PeriodFields
        fromLabel={`${t('run.period')}: ${t('common.periodFrom')}`}
        toLabel={`${t('run.period')}: ${t('common.periodTo')}`}
        {...period}
        onChange={setPeriod}
      />
    </FormDialog>
  )
}

type DocumentKind = 'invoice' | 'chargingReceipt'

/** Where the pane of a Draft is, within the Invoicing run. */
const paneOf = (kind: DocumentKind, id: string) =>
  kind === 'invoice' ? `/invoicing-run/${id}` : `/invoicing-run/charging-receipts/${id}`

/**
 * What an act of the run came to. It goes with the navigation that follows
 * the act, so that it is gone with the next one.
 */
type Outcome =
  | { act: 'issued'; number: string }
  | { act: 'issuedAll'; issued: number; skipped: number }
  | { act: 'created'; drafts: number }

function OutcomeNotice({ outcome }: { outcome: Outcome }) {
  const { t } = useTranslation()
  if (outcome.act === 'issued') {
    return <Notice tone="success">{t('run.issuedOne', { number: outcome.number })}</Notice>
  }
  if (outcome.act === 'created') {
    return (
      <Notice tone="warning">
        {t('invoices.severalDraftsCreated', { count: outcome.drafts })}
      </Notice>
    )
  }
  return (
    <Notice tone={outcome.skipped > 0 ? 'warning' : 'success'}>
      {t('run.issuedAll', { issued: outcome.issued, skipped: outcome.skipped })}{' '}
      <Link to="/documents" className="font-medium underline">
        {t('nav.documents')}
      </Link>
    </Notice>
  )
}

/**
 * Review and Issue (spec section 7.2): the Drafts of both document types as
 * one list, and the chosen Draft with its preview and actions in a pane
 * beside it, which fills the screen where there is no room for both. "Issue
 * all" covers every Draft without missing data.
 */
function ReviewDrafts({ selected }: { selected: { kind: DocumentKind; id: string } | undefined }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { pathname, search, state } = useLocation()
  // Beside the Draft that opened by the act, or else above the list.
  const outcome = state && <OutcomeNotice outcome={state as Outcome} />
  const list = useQuery(api.invoicingRun.drafts.queryOptions())
  // In the order of the Customer Numbers.
  const drafts = list.data ?? []
  const complete = drafts.filter((draft) => !draft.issueBlocked)
  const at = drafts.findIndex((draft) => draft.id === selected?.id)
  // The one below it, or after the last one the first that is still there.
  const following = drafts[at + 1] ?? drafts.find((draft) => draft.id !== selected?.id)
  const toList = `/invoicing-run${search}`
  const next = following ? `${paneOf(following.kind, following.id)}${search}` : toList
  const pane = {
    list: toList,
    onIssued: (number: string) =>
      navigate(next, { state: { act: 'issued', number } satisfies Outcome }),
  }
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const issueAll = useMutation(
    api.invoicingRun.issueAll.mutationOptions({
      // By the time they are issued, the list may no longer have them.
      onMutate: () => drafts,
      onSuccess: ({ issued, skipped }, _, covered) => {
        // "Send all" covers them.
        rememberIssued(
          covered.flatMap(({ kind, id }) => (issued.includes(id) ? [{ kind, id }] : [])),
        )
        setConfirming(false)
        // The Draft in the pane may be none any more.
        const gone = selected && issued.includes(selected.id)
        navigate(gone ? toList : `${pathname}${search}`, {
          replace: !gone,
          state: {
            act: 'issuedAll',
            issued: issued.length,
            skipped: skipped.length,
          } satisfies Outcome,
        })
      },
    }),
  )

  return (
    <Card
      title={t('run.steps.review')}
      action={
        <Button
          disabled={complete.length === 0}
          onClick={() => {
            issueAll.reset()
            setConfirming(true)
          }}
        >
          {t('run.issueAll')}
        </Button>
      }
    >
      {outcome && !selected && <div className="mb-4">{outcome}</div>}
      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:gap-6">
        <div>
          {!list.data ? (
            <NotLoaded query={list} />
          ) : drafts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('invoices.noDrafts')}</p>
          ) : (
            <ul className="divide-y overflow-hidden rounded-md border">
              {drafts.map((draft) => (
                <li key={draft.id}>
                  <Link
                    to={`${paneOf(draft.kind, draft.id)}${search}`}
                    aria-current={draft.id === selected?.id ? 'true' : undefined}
                    className={cn(
                      'block px-3 py-2 text-sm text-foreground hover:bg-accent',
                      draft.id === selected?.id && 'bg-selected hover:bg-selected',
                    )}
                  >
                    <span className="flex justify-between gap-3 font-medium">
                      <span className="min-w-0 truncate">
                        {draft.customerName} ({draft.customerNumber})
                      </span>
                      <span className="whitespace-nowrap tabular-nums">
                        {/* A Charging Receipt with quantity only has no money total. */}
                        {draft.totalCents === null ? '–' : format.money(draft.totalCents)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <Badge tone={draft.kind}>{t(`run.kinds.${draft.kind}`)}</Badge>
                      {format.day(draft.period.from)} – {format.day(draft.period.to)}
                      {draft.vehicleReference && <span>{draft.vehicleReference}</span>}
                      {draft.priceKind && (
                        <Badge>{t(`invoices.priceKinds.${draft.priceKind}`)}</Badge>
                      )}
                      {draft.blockedLine ? (
                        <Badge tone="warning">{t('invoices.blockedLine')}</Badge>
                      ) : (
                        draft.issueBlocked && <Badge tone="warning">{t('run.missingData')}</Badge>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected ? (
          <div className="fixed inset-0 z-30 overflow-y-auto bg-background p-4 xl:static xl:z-auto xl:overflow-visible xl:p-0">
            <Button asChild variant="outline" size="sm" className="mb-4 xl:hidden">
              <Link to={toList}>{t('run.backToList')}</Link>
            </Button>
            {outcome && <div className="mb-4">{outcome}</div>}
            {selected.kind === 'invoice' ? (
              <DraftPane key={selected.id} id={selected.id} {...pane} />
            ) : (
              <ChargingReceiptDetail key={selected.id} pane={{ id: selected.id, ...pane }} />
            )}
          </div>
        ) : (
          drafts.length > 0 && (
            <p className="hidden text-sm text-muted-foreground xl:block">{t('run.selectDraft')}</p>
          )
        )}
      </div>
      {confirming && (
        <ConfirmDialog
          title={t('run.issueAll')}
          submitLabel={t('run.issueAllNow')}
          pending={issueAll.isPending}
          error={issueAll.error}
          onClose={() => setConfirming(false)}
          onConfirm={() => issueAll.mutate()}
        >
          <ul className="space-y-1 text-sm font-medium sm:col-span-2">
            {(['invoice', 'chargingReceipt'] as const).map((kind) => {
              const totals = complete.flatMap((draft) =>
                draft.kind === kind ? [draft.totalCents] : [],
              )
              const priced = totals.filter((total) => total !== null)
              return (
                totals.length > 0 && (
                  <li key={kind} className="flex justify-between gap-4 tabular-nums">
                    <span>{t(`run.issueAllOf.${kind}`, { count: totals.length })}</span>
                    <span>
                      {priced.length === 0
                        ? t('chargingReceipts.noTotal')
                        : format.money(priced.reduce((sum, total) => sum + total, 0))}
                      {priced.length > 0 &&
                        priced.length < totals.length &&
                        ` · ${t('run.issueAllWithoutTotal', { count: totals.length - priced.length })}`}
                    </span>
                  </li>
                )
              )
            })}
          </ul>
          <div className="sm:col-span-2">
            <Notice tone="warning">
              {t('run.issueAllConfirm', { count: complete.length })}
              {drafts.length > complete.length &&
                ` ${t('run.issueAllSkips', { count: drafts.length - complete.length })}`}
            </Notice>
          </div>
        </ConfirmDialog>
      )}
    </Card>
  )
}

/**
 * The Invoicing run (spec section 7): only a User starts it, there is no
 * scheduler. From top to bottom: the period, the pre-check, the review of the
 * Drafts with the pane of the chosen one, and sending. The variant for one
 * Customer is behind a button.
 */
export function InvoicingRun({ selects = 'invoice' }: { selects?: DocumentKind }) {
  const { t } = useTranslation()
  const { id } = useParams()
  const [creating, setCreating] = useState(false)
  return (
    <>
      <PageHeader title={t('nav.invoicingRun')}>
        <Button variant="outline" onClick={() => setCreating(true)}>
          {t('run.single')}
        </Button>
      </PageHeader>
      <CreateDrafts />
      <ReviewDrafts selected={id ? { kind: selects, id } : undefined} />
      <SendAll />
      {creating && <CustomerDraftsDialog onClose={() => setCreating(false)} />}
    </>
  )
}
