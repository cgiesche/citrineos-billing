// PROTOTYPE - Variant A: classic admin. Sidebar navigation by object type, dense tables,
// run = list of Drafts next to a preview pane. Mobile: bottom tab bar, tables become stacked rows.
import { useState, type ReactNode } from 'react'
import { AlertTriangle, CircleCheck, FileText, LayoutDashboard, Mail, Play, Plus, RefreshCw, Users, X } from 'lucide-react'
import { assignments, auth, customer, customers, held, unassigned, type Doc } from './data'
import { Badge, Btn, DocState, DocType, LangToggle, PdfPreview, date, go, kwh, money, month, useNav, useStore, useT } from './shared'

export default function VariantA() {
  const { screen } = useNav()
  const t = useT()
  const items = [
    { s: 'overview', icon: LayoutDashboard, label: t('Übersicht', 'Overview') },
    { s: 'customers', icon: Users, label: t('Kunden', 'Customers') },
    { s: 'run', icon: Play, label: t('Abrechnung', 'Invoicing run') },
    { s: 'documents', icon: FileText, label: t('Dokumente', 'Documents') },
  ]
  const active = (s: string) => screen === s || (s === 'customers' && screen === 'customer')
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <aside className="fixed inset-y-0 hidden w-60 flex-col border-r border-zinc-200 bg-white md:flex">
        <div className="px-5 py-5 text-sm font-bold tracking-tight">CitrineOS Billing</div>
        <nav className="flex-1 space-y-1 px-3">
          {items.map((i) => (
            <button key={i.s} onClick={() => go({ screen: i.s })} className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${active(i.s) ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-600 hover:bg-zinc-50'}`}>
              <i.icon size={16} /> {i.label}
            </button>
          ))}
        </nav>
        <div className="space-y-3 border-t border-zinc-200 p-4 text-xs text-zinc-500">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> {t('Sync vor 12 Min.', 'Synced 12 min ago')}
            <button className="ml-auto rounded p-1 hover:bg-zinc-100" title="Sync now">
              <RefreshCw size={12} />
            </button>
          </div>
          <LangToggle />
        </div>
      </aside>
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 md:hidden">
        <span className="text-sm font-bold">CitrineOS Billing</span>
        <LangToggle />
      </header>
      <main className="px-4 pb-40 pt-5 md:ml-60 md:px-8 md:pt-8">
        <div className="mx-auto max-w-6xl">
          {screen === 'overview' && <Overview />}
          {screen === 'customers' && <Customers />}
          {screen === 'customer' && <CustomerDetail />}
          {screen === 'run' && <Run />}
          {screen === 'documents' && <Documents />}
        </div>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-zinc-200 bg-white md:hidden">
        {items.map((i) => (
          <button key={i.s} onClick={() => go({ screen: i.s })} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active(i.s) ? 'font-semibold text-zinc-900' : 'text-zinc-500'}`}>
            <i.icon size={18} /> {i.label}
          </button>
        ))}
      </nav>
    </div>
  )
}

const H1 = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
    <h1 className="text-2xl font-semibold tracking-tight">{children}</h1>
    {action}
  </div>
)
const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`rounded-lg border border-zinc-200 bg-white ${className}`}>{children}</div>

function Overview() {
  const t = useT()
  const { lang } = useNav()
  const { docs } = useStore()
  const drafts = docs.filter((d) => d.state === 'draft')
  const open = docs.filter((d) => d.type === 'invoice' && d.state === 'issued' && !d.paid)
  const tiles = [
    { n: unassigned.reduce((s, u) => s + u.tx, 0), label: t('Nicht zugeordnete Ladevorgänge', 'Unassigned Transactions'), tone: 'text-amber-600', to: 'customers' },
    { n: held.length, label: t('Zurückgehaltene Ladevorgänge', 'Held Transactions'), tone: 'text-amber-600', to: 'run' },
    { n: drafts.length, label: t('Entwürfe zu prüfen', 'Drafts to review'), tone: 'text-zinc-900', to: 'run' },
    { n: open.length, label: t('Offene Rechnungen', 'Open Invoices'), tone: 'text-zinc-900', to: 'documents' },
  ]
  return (
    <>
      <H1 action={<Btn kind="primary" onClick={() => go({ screen: 'run' })}><Play size={14} /> {t('Entwürfe erstellen', 'Create Drafts')}</Btn>}>{t('Übersicht', 'Overview')}</H1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((x) => (
          <button key={x.label} onClick={() => go({ screen: x.to })} className="rounded-lg border border-zinc-200 bg-white p-4 text-left hover:border-zinc-400">
            <div className={`text-3xl font-semibold tabular-nums ${x.n ? x.tone : 'text-zinc-300'}`}>{x.n}</div>
            <div className="mt-1 text-xs text-zinc-500">{x.label}</div>
          </button>
        ))}
      </div>
      <h2 className="mb-2 mt-8 text-sm font-semibold">{t('Nicht zugeordnet', 'Unassigned')}</h2>
      <Card>
        {unassigned.map((u) => (
          <div key={u.authId} className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
            <div className="font-mono text-xs">{auth(u.authId).token}</div>
            <div className="text-zinc-600">
              {u.tx} {t('Ladevorgänge', 'Transactions')} · {kwh(u.kwh, lang)} · {date(u.first, lang)} – {date(u.last, lang)}
            </div>
            <div className="ml-auto flex gap-2">
              <Btn>{t('Zuordnen', 'Assign')}</Btn>
              <Btn kind="ghost">{t('Ausnehmen', 'Exempt')}</Btn>
            </div>
          </div>
        ))}
      </Card>
      <h2 className="mb-2 mt-8 text-sm font-semibold">{t('Zuletzt ausgestellt', 'Recently issued')}</h2>
      <DocTable docs={docs.filter((d) => d.state !== 'draft').slice(0, 4)} />
    </>
  )
}

function Customers() {
  const t = useT()
  return (
    <>
      <H1 action={<Btn kind="primary"><Plus size={14} /> {t('Kunde anlegen', 'New Customer')}</Btn>}>{t('Kunden', 'Customers')}</H1>
      <Card className="divide-y divide-zinc-100">
        <div className="hidden grid-cols-[6rem_1fr_8rem_1fr] gap-4 px-4 py-2 text-xs font-medium text-zinc-500 md:grid">
          <div>{t('Nr.', 'No.')}</div>
          <div>{t('Name', 'Name')}</div>
          <div>{t('Art', 'Kind')}</div>
          <div>{t('Autorisierungen', 'Authorizations')}</div>
        </div>
        {customers.map((c) => {
          const as = assignments.filter((a) => a.customerId === c.id && !a.to)
          return (
            <button key={c.id} onClick={() => go({ screen: 'customer', id: c.id })} className="block w-full px-4 py-3 text-left text-sm hover:bg-zinc-50 md:grid md:grid-cols-[6rem_1fr_8rem_1fr] md:items-center md:gap-4">
              <div className="font-mono text-xs text-zinc-500">{c.number}</div>
              <div className="font-medium">{c.name}</div>
              <div className="text-zinc-600">{c.kind === 'business' ? t('Unternehmen', 'Business') : t('Privatperson', 'Private person')}</div>
              <div className="mt-1 flex flex-wrap gap-1 md:mt-0">
                {as.map((a) => (
                  <Badge key={a.id} tone={a.mode === 'receipt' ? 'violet' : 'neutral'}>{auth(a.authId).label}</Badge>
                ))}
              </div>
            </button>
          )
        })}
      </Card>
    </>
  )
}

function CustomerDetail() {
  const t = useT()
  const { id, lang } = useNav()
  const { docs } = useStore()
  const c = customer(id ?? 'c1')
  const as = assignments.filter((a) => a.customerId === c.id)
  return (
    <>
      <button onClick={() => go({ screen: 'customers' })} className="mb-2 text-xs text-zinc-500 hover:underline">← {t('Kunden', 'Customers')}</button>
      <H1 action={<Btn>{t('Bearbeiten', 'Edit')}</Btn>}>{c.name}</H1>
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <Card className="h-fit space-y-3 p-4 text-sm">
          <Field l={t('Kundennummer', 'Customer number')} v={c.number} />
          <Field l={t('Art', 'Kind')} v={c.kind === 'business' ? t('Unternehmen', 'Business') : t('Privatperson', 'Private person')} />
          {c.contact && <Field l={t('Ansprechperson', 'Contact')} v={c.contact} />}
          <Field l={t('Anschrift', 'Address')} v={c.street ? `${c.street}, ${c.city}` : <span className="text-red-600">{t('fehlt', 'missing')}</span>} />
          <Field l="E-Mail" v={c.email} />
          <Field l={t('Dokumentsprache', 'Document language')} v={c.lang === 'de' ? 'Deutsch' : 'English'} />
          {c.vatId && <Field l={t('USt-IdNr.', 'VAT ID')} v={c.vatId} />}
        </Card>
        <div className="space-y-6">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t('Zuordnungen', 'Assignments')}</h2>
              <Btn><Plus size={14} /> {t('Zuordnung', 'Assignment')}</Btn>
            </div>
            <Card className="divide-y divide-zinc-100">
              {as.map((a) => (
                <div key={a.id} className={`gap-4 px-4 py-3 text-sm md:grid md:grid-cols-[1fr_11rem_9rem_1fr] md:items-center ${a.to ? 'text-zinc-400' : ''}`}>
                  <div>
                    <div className="font-medium">{auth(a.authId).label}</div>
                    <div className="font-mono text-xs text-zinc-400">{auth(a.authId).token}</div>
                  </div>
                  <div className="text-xs">
                    {date(a.from, lang)} – {a.to ? date(a.to, lang) : t('offen', 'ongoing')}
                  </div>
                  <div className="my-1 md:my-0">{a.mode === 'receipt' ? <Badge tone="violet">{t('Nur Ladebeleg', 'Receipt-only')}</Badge> : <Badge tone="blue">{t('Rechnung', 'Invoiced')}</Badge>}</div>
                  <div className="text-xs text-zinc-500">
                    {a.mode === 'receipt' ? `${t('Strompreispauschale', 'Statutory flat rate')} · ${a.vehicle}` : `${t('Tarif', 'Tariff')}: ${a.tariff ?? t('Standard', 'Default')}`}
                  </div>
                </div>
              ))}
            </Card>
          </div>
          <div>
            <h2 className="mb-2 text-sm font-semibold">{t('Dokumente', 'Documents')}</h2>
            <DocTable docs={docs.filter((d) => d.customerId === c.id)} hideCustomer />
          </div>
        </div>
      </div>
    </>
  )
}
const Field = ({ l, v }: { l: string; v: ReactNode }) => (
  <div>
    <div className="text-xs text-zinc-500">{l}</div>
    <div>{v}</div>
  </div>
)

function DocTable({ docs, hideCustomer, onPick, picked, compact }: { docs: Doc[]; hideCustomer?: boolean; onPick?: (d: Doc) => void; picked?: string; compact?: boolean }) {
  const t = useT()
  const { lang } = useNav()
  if (!docs.length) return <Card className="p-6 text-center text-sm text-zinc-400">{t('Keine Dokumente', 'No documents')}</Card>
  return (
    <Card className="divide-y divide-zinc-100">
      {docs.map((d) => (
        <button key={d.id} onClick={() => onPick?.(d)} className={`block w-full px-4 py-3 text-left text-sm hover:bg-zinc-50 md:grid md:items-center md:gap-3 ${compact ? 'md:grid-cols-[minmax(0,1fr)_8.5rem_5.5rem_7.5rem]' : 'md:grid-cols-[7.5rem_9rem_minmax(0,1fr)_7rem_6rem_7.5rem]'} ${picked === d.id ? 'bg-zinc-100' : ''} ${d.state === 'cancelled' ? 'text-zinc-400' : ''}`}>
          {!compact && <div className="font-mono text-xs">{d.number ?? '—'}</div>}
          {!compact && <div className="my-1 md:my-0"><DocType d={d} /></div>}
          <div className="font-medium">{hideCustomer ? month(d.period, lang) : customer(d.customerId).name}{compact && d.number && <span className="ml-2 font-mono text-xs font-normal text-zinc-500">{d.number}</span>}</div>
          {compact && <div className="my-1 md:my-0"><DocType d={d} /></div>}
          <div className={`hidden text-xs text-zinc-500 ${compact ? '' : 'md:block'}`}>{hideCustomer ? date(d.date, lang) : month(d.period, lang)}</div>
          <div className="inline-block w-24 tabular-nums md:w-auto md:text-right">{money(d.total, lang)}</div>
          <div className="inline-block md:text-right"><DocState d={d} /></div>
        </button>
      ))}
    </Card>
  )
}

function Run() {
  const t = useT()
  const { lang } = useNav()
  const { docs, issue, issueAll } = useStore()
  const run = docs.filter((d) => d.period === '2026-11')
  const drafts = run.filter((d) => d.state === 'draft')
  const [sel, setSel] = useState<string | undefined>(drafts[0]?.id)
  const [mobilePreview, setMobilePreview] = useState(false)
  const d = run.find((x) => x.id === sel)
  const side = d && (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">{customer(d.customerId).name}</div>
          <div className="text-xs text-zinc-500">
            {d.tx} {t('Ladevorgänge', 'Transactions')} · {kwh(d.kwh, lang)}
          </div>
        </div>
        {d.state === 'draft' ? (
          <Btn kind="primary" disabled={!!d.missing} onClick={() => issue(d.id)}>{t('Ausstellen', 'Issue')}</Btn>
        ) : (
          <Btn><Mail size={14} /> {t('Senden', 'Send')}</Btn>
        )}
      </div>
      {d.missing?.map((m) => (
        <div key={m.de} className="flex gap-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800">
          <AlertTriangle size={14} /> {t(m.de, m.en)}
        </div>
      ))}
      <PdfPreview d={d} />
    </div>
  )
  return (
    <>
      <H1 action={<Btn kind="primary" disabled={!drafts.some((x) => !x.missing)} onClick={issueAll}>{t('Alle ausstellen', 'Issue all')} ({drafts.filter((x) => !x.missing).length})</Btn>}>
        {t('Abrechnung', 'Invoicing run')} · {month('2026-11', lang)}
      </H1>
      <Card className="mb-4 divide-y divide-amber-100 border-amber-200 bg-amber-50 text-sm text-amber-900">
        <div className="flex items-center gap-2 px-4 py-2.5">
          <AlertTriangle size={15} /> {t('3 nicht zugeordnete Ladevorgänge im Zeitraum', '3 Unassigned Transactions in this period')}
          <button className="ml-auto text-xs font-medium underline">{t('Zuordnen', 'Assign')}</button>
        </div>
        <div className="flex items-center gap-2 px-4 py-2.5">
          <AlertTriangle size={15} /> {t('1 zurückgehaltener Ladevorgang (Endzählerstand fehlt)', '1 Held Transaction (end meter reading missing)')}
          <button className="ml-auto text-xs font-medium underline">{t('Ansehen', 'View')}</button>
        </div>
      </Card>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <DocTable compact docs={run} picked={sel} onPick={(x) => { setSel(x.id); setMobilePreview(true) }} />
        <div className="hidden lg:block">{side}</div>
      </div>
      {mobilePreview && (
        <div className="fixed inset-0 z-30 overflow-auto bg-zinc-50 p-4 pb-40 lg:hidden">
          <button onClick={() => setMobilePreview(false)} className="mb-3 flex items-center gap-1 text-sm text-zinc-600"><X size={16} /> {t('Schließen', 'Close')}</button>
          {side}
        </div>
      )}
    </>
  )
}

function Documents() {
  const t = useT()
  const { docs } = useStore()
  const [f, setF] = useState<'all' | 'invoice' | 'receipt' | 'open'>('all')
  const tabs = [
    ['all', t('Alle', 'All')],
    ['invoice', t('Rechnungen', 'Invoices')],
    ['receipt', t('Ladebelege', 'Charging Receipts')],
    ['open', t('Offen', 'Open')],
  ] as const
  const list = docs.filter((d) => d.state !== 'draft').filter((d) => f === 'all' || (f === 'open' ? d.type === 'invoice' && d.state === 'issued' && !d.paid : f === 'invoice' ? d.type !== 'receipt' : d.type === 'receipt'))
  return (
    <>
      <H1>{t('Dokumente', 'Documents')}</H1>
      <div className="mb-3 inline-flex rounded-md bg-zinc-200/70 p-1 text-sm">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setF(k)} className={`rounded px-3 py-1 ${f === k ? 'bg-white font-medium shadow-sm' : 'text-zinc-600'}`}>{l}</button>
        ))}
      </div>
      <DocTable docs={list} />
      <p className="mt-3 flex items-center gap-1.5 text-xs text-zinc-400"><CircleCheck size={12} /> {t('Ausgestellte Dokumente sind unveränderlich.', 'Issued documents are immutable.')}</p>
    </>
  )
}
