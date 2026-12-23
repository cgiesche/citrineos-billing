// PROTOTYPE: Transactions with a default period of twelve months.
import {
  authorizationOf,
  type Customer,
  customerOf,
  fmt,
  stations,
  type Transaction,
  useDb,
} from './data.ts'
import { Badge, type Column, Filter, PageHeader, SearchBox, Table, useListParams } from './ui.tsx'

const conditions: Record<
  Transaction['condition'],
  [string, 'neutral' | 'info' | 'good' | 'warn' | 'bad']
> = {
  uninvoiced: ['Nicht abgerechnet', 'info'],
  onDraft: ['Auf einem Entwurf', 'info'],
  issued: ['Auf ausgestelltem Dokument', 'good'],
  unassigned: ['Nicht zugeordnet', 'warn'],
  held: ['Zurückgehalten', 'bad'],
  dismissed: ['Verworfen', 'neutral'],
}
const periods: Record<string, [string, string, string]> = {
  '12m': ['Letzte 12 Monate', '2025-12-23', '2026-12-23'],
  month: ['Dezember 2026', '2026-12-01', '2026-12-31'],
  last: ['November 2026', '2026-11-01', '2026-11-30'],
  y2026: ['Jahr 2026', '2026-01-01', '2026-12-31'],
  y2025: ['Jahr 2025', '2025-01-01', '2025-12-31'],
  all: ['Gesamter Zeitraum', '', '9999'],
}
const needsWork = (t: Transaction) => t.condition === 'unassigned' || t.condition === 'held'

export function TransactionTable({ customer }: { customer?: Customer }) {
  const { transactions } = useDb()
  const list = useListParams('t')
  const [period, search, condition, station] = [
    list.get('period', '12m'),
    list.get('search'),
    list.get('condition'),
    list.get('station'),
  ]
  const [, from, to] = periods[period] ?? (periods['12m'] as [string, string, string])
  const own = transactions.filter((t) => !customer || t.customerId === customer.id)
  const inPeriod = (t: Transaction) => t.start.slice(0, 10) >= from && t.start.slice(0, 10) <= to
  const rows = own.filter((t) => {
    if (
      !inPeriod(t) ||
      (condition && t.condition !== condition) ||
      (station && t.station !== station)
    )
      return false
    const { label, token } = authorizationOf(t.authorizationId)
    return `${label} ${token} ${customerOf(t.customerId)?.name ?? ''}`
      .toLowerCase()
      .includes(search.toLowerCase())
  })
  const outside = own.filter((t) => needsWork(t) && !inPeriod(t)).length
  const columns: Column<Transaction>[] = [
    { label: 'Beginn', cell: (t) => <span className="tabular-nums">{fmt.time(t.start)}</span> },
    {
      label: 'Dauer',
      right: true,
      cell: (t) => `${Math.floor(t.minutes / 60)}:${String(t.minutes % 60).padStart(2, '0')} h`,
    },
    { label: 'Ladestation', cell: (t) => t.station },
    { label: 'Autorisierung', cell: (t) => authorizationOf(t.authorizationId).label },
    { label: 'Kunde', cell: (t) => customerOf(t.customerId)?.name ?? '–' },
    {
      label: 'Zustand',
      cell: (t) => <Badge tone={conditions[t.condition][1]}>{conditions[t.condition][0]}</Badge>,
    },
    { label: 'Menge (kWh)', right: true, cell: (t) => fmt.kwh(t.kwh) },
  ]
  return (
    <Table
      name="t"
      title="Ladevorgänge"
      rows={rows}
      rowKey={(t) => t.id}
      filtered={!!search || !!condition || !!station || period !== '12m'}
      empty="In diesem Zeitraum gibt es keine Ladevorgänge."
      columns={customer ? columns.filter((c) => c.label !== 'Kunde') : columns}
      filters={
        <>
          <SearchBox
            value={search}
            onChange={(value) => list.set({ search: value })}
            placeholder={customer ? 'Autorisierung' : 'Kunde oder Autorisierung'}
          />
          <Filter
            label="Zeitraum"
            value={period}
            onChange={(value) => list.set({ period: value === '12m' ? '' : value })}
            options={Object.entries(periods).map(([key, [name]]) => [key, name])}
          />
          <Filter
            label="Zustand"
            value={condition}
            onChange={(value) => list.set({ condition: value })}
            options={[
              ['', 'Alle'],
              ...Object.entries(conditions).map(([key, [name]]) => [key, name] as [string, string]),
            ]}
          />
          <Filter
            label="Ladestation"
            value={station}
            onChange={(value) => list.set({ station: value })}
            options={[['', 'Alle'], ...stations.map((s) => [s, s] as [string, string])]}
          />
        </>
      }
      note={
        outside > 0 && (
          <>
            {fmt.count(outside)} nicht zugeordnete oder zurückgehaltene Ladevorgänge liegen
            außerhalb dieses Zeitraums.{' '}
            <button
              type="button"
              className="font-semibold underline"
              onClick={() =>
                list.set({ period: 'all', condition: 'unassigned', search: '', station: '' })
              }
            >
              Nicht zugeordnete aus allen Zeiträumen zeigen
            </button>
          </>
        )
      }
    />
  )
}
export const TransactionsPage = () => (
  <>
    <PageHeader title="Ladevorgänge" />
    <TransactionTable />
  </>
)
