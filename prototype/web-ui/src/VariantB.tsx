// PROTOTYPE - Variant B: task-first. One narrow column on every screen size, the start page is a
// to-do list with one primary action per item, the run is a 3-step wizard that reviews one Draft
// at a time. No tables anywhere; phone and desktop are the same layout.
import { useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, Check, ChevronRight, CreditCard, FileText, Home, Mail, PauseCircle, Search, Users } from 'lucide-react'
import { assignments, auth, customer, customers, held, unassigned, type Doc } from './data'
import { Badge, Btn, DocState, DocType, LangToggle, PdfPreview, date, go, kwh, money, month, useNav, useStore, useT } from './shared'

export default function VariantB() {
  const { screen } = useNav()
  const t = useT()
  const tabs = [
    { s: 'overview', icon: Home, label: t('Heute', 'Today') },
    { s: 'customers', icon: Users, label: t('Kunden', 'Customers') },
    { s: 'documents', icon: FileText, label: t('Dokumente', 'Documents') },
  ]
  const inRun = screen === 'run'
  return (
    <div className="min-h-screen bg-stone-100 text-stone-900">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-stone-100/90 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-emerald-600 text-xs font-black text-white">C</span>
          <nav className="flex gap-1 text-sm">
            {tabs.map((x) => (
              <button key={x.s} onClick={() => go({ screen: x.s })} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 ${screen === x.s || (x.s === 'customers' && screen === 'customer') ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-200'}`}>
                <x.icon size={14} /> <span className="hidden sm:inline">{x.label}</span>
              </button>
            ))}
          </nav>
          <div className="ml-auto"><LangToggle /></div>
        </div>
      </header>
      <main className={`mx-auto px-4 pb-40 pt-6 ${inRun ? 'max-w-2xl' : 'max-w-xl'}`}>
        {screen === 'overview' && <Today />}
        {screen === 'customers' && <Customers />}
        {screen === 'customer' && <CustomerDetail />}
        {screen === 'run' && <Wizard />}
        {screen === 'documents' && <Documents />}
      </main>
    </div>
  )
}

const Panel = ({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) => (
  <div onClick={onClick} className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200 ${onClick ? 'cursor-pointer hover:ring-stone-400' : ''} ${className}`}>{children}</div>
)

function Today() {
  const t = useT()
  const { lang } = useNav()
  const { docs } = useStore()
  const drafts = docs.filter((d) => d.state === 'draft')
  const unsent = docs.filter((d) => d.state === 'issued' && !d.sent)
  const overdue = docs.filter((d) => d.overdue && !d.paid)
  const u = unassigned[0]
  const tasks: { icon: ReactNode; title: string; sub: string; action: string; to?: () => void; primary?: boolean }[] = []
  if (drafts.length)
    tasks.push({ icon: <FileText size={18} />, title: t(`${month('2026-11', lang)} abrechnen`, `Bill ${month('2026-11', lang)}`), sub: t(`${drafts.length} Entwürfe warten auf Prüfung`, `${drafts.length} Drafts waiting for review`), action: t('Prüfen', 'Review'), to: () => go({ screen: 'run' }), primary: true })
  if (unsent.length) tasks.push({ icon: <Mail size={18} />, title: t(`${unsent.length} Dokumente versenden`, `Send ${unsent.length} documents`), sub: t('Ausgestellt, aber noch nicht per E-Mail verschickt', 'Issued but not emailed yet'), action: t('Senden', 'Send'), to: () => go({ screen: 'documents' }) })
  tasks.push({ icon: <CreditCard size={18} />, title: t(`Unbekannte Karte ${auth(u.authId).token}`, `Unknown card ${auth(u.authId).token}`), sub: t(`${u.tx} Ladevorgänge, ${kwh(u.kwh, lang)} – wem gehört sie?`, `${u.tx} Transactions, ${kwh(u.kwh, lang)} – whose is it?`), action: t('Zuordnen', 'Assign') })
  held.forEach((h) => tasks.push({ icon: <PauseCircle size={18} />, title: t('Ladevorgang zurückgehalten', 'Transaction held'), sub: `${auth(h.authId).label} · ${date(h.date, lang)} · ${t(h.reason.de, h.reason.en)}`, action: t('Ansehen', 'View') }))
  overdue.forEach((d) => tasks.push({ icon: <AlertTriangle size={18} />, title: t(`${d.number} ist überfällig`, `${d.number} is overdue`), sub: `${customer(d.customerId).name} · ${money(d.total, lang)}`, action: t('Als bezahlt markieren', 'Mark paid') }))
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">{t('Zu erledigen', 'To do')}</h1>
      <p className="mb-5 mt-1 text-sm text-stone-500">{t('Letzter Sync vor 12 Minuten', 'Last sync 12 minutes ago')} · <button className="underline">{t('Jetzt synchronisieren', 'Sync now')}</button></p>
      <div className="space-y-3">
        {tasks.map((x, i) => (
          <Panel key={i} className="flex items-center gap-3">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${x.primary ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{x.icon}</span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold leading-tight">{x.title}</div>
              <div className="text-sm text-stone-500">{x.sub}</div>
            </div>
            <Btn kind={x.primary ? 'primary' : 'outline'} onClick={x.to} className="shrink-0 rounded-full">{x.action}</Btn>
          </Panel>
        ))}
      </div>
      <h2 className="mb-2 mt-8 text-xs font-semibold uppercase tracking-wide text-stone-500">{t('Dieses Jahr', 'This year')}</h2>
      <Panel className="grid grid-cols-3 divide-x divide-stone-100 text-center">
        <Stat n={String(docs.filter((d) => d.state === 'issued').length)} l={t('Dokumente', 'Documents')} />
        <Stat n={money(docs.filter((d) => d.state === 'issued' && d.type !== 'receipt').reduce((s, d) => s + (d.total ?? 0), 0), lang)} l={t('Berechnet', 'Invoiced')} />
        <Stat n={money(docs.filter((d) => d.type === 'invoice' && d.state === 'issued' && !d.paid).reduce((s, d) => s + (d.total ?? 0), 0), lang)} l={t('Offen', 'Open')} />
      </Panel>
    </>
  )
}
const Stat = ({ n, l }: { n: string; l: string }) => (
  <div className="px-1">
    <div className="text-lg font-bold tabular-nums">{n}</div>
    <div className="text-xs text-stone-500">{l}</div>
  </div>
)
const initials = (n: string) => n.split(' ').slice(0, 2).map((w) => w[0]).join('')

function Customers() {
  const t = useT()
  return (
    <>
      <h1 className="mb-4 text-3xl font-bold tracking-tight">{t('Kunden', 'Customers')}</h1>
      <div className="mb-3 flex items-center gap-2 rounded-full bg-white px-4 py-2.5 ring-1 ring-stone-200">
        <Search size={16} className="text-stone-400" />
        <input placeholder={t('Name, Karte oder Kundennummer', 'Name, card or customer number')} className="w-full bg-transparent text-sm outline-none" />
      </div>
      <div className="space-y-2">
        {customers.map((c) => {
          const n = assignments.filter((a) => a.customerId === c.id && !a.to).length
          return (
            <Panel key={c.id} onClick={() => go({ screen: 'customer', id: c.id })} className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-stone-200 text-sm font-bold text-stone-600">{initials(c.name)}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{c.name}</div>
                <div className="text-sm text-stone-500">{c.number} · {n} {n === 1 ? t('Karte', 'card') : t('Karten', 'cards')}</div>
              </div>
              {!c.street && <Badge tone="red">{t('Anschrift fehlt', 'Address missing')}</Badge>}
              <ChevronRight size={18} className="text-stone-400" />
            </Panel>
          )
        })}
      </div>
      <Btn kind="primary" className="mt-4 w-full rounded-full">{t('Kunde anlegen', 'New Customer')}</Btn>
    </>
  )
}

function CustomerDetail() {
  const t = useT()
  const { id, lang } = useNav()
  const { docs } = useStore()
  const c = customer(id ?? 'c1')
  const as = assignments.filter((a) => a.customerId === c.id).reverse()
  const mine = docs.filter((d) => d.customerId === c.id)
  return (
    <>
      <button onClick={() => go({ screen: 'customers' })} className="mb-3 text-sm text-stone-500">← {t('Kunden', 'Customers')}</button>
      <div className="flex items-center gap-4">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-stone-900 text-xl font-bold text-white">{initials(c.name)}</span>
        <div>
          <h1 className="text-2xl font-bold leading-tight tracking-tight">{c.name}</h1>
          <div className="text-sm text-stone-500">{c.number} · {c.kind === 'business' ? t('Unternehmen', 'Business') : t('Privatperson', 'Private person')} · {c.lang.toUpperCase()}</div>
        </div>
      </div>
      <Panel className="mt-4 space-y-1 text-sm">
        <div>{c.street ? `${c.street}, ${c.city}` : <span className="font-medium text-red-600">{t('Anschrift fehlt – Rechnung kann nicht ausgestellt werden', 'Address missing – Invoice cannot be issued')}</span>}</div>
        <div className="text-stone-500">{c.email}{c.vatId && ` · ${c.vatId}`}</div>
        <button className="pt-1 text-sm font-medium underline">{t('Stammdaten bearbeiten', 'Edit master data')}</button>
      </Panel>
      <h2 className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-stone-500">{t('Karten (Zuordnungen)', 'Cards (Assignments)')}</h2>
      <div className="relative space-y-2 pl-5 before:absolute before:bottom-4 before:left-1.5 before:top-4 before:w-px before:bg-stone-300">
        {as.map((a) => (
          <div key={a.id} className="relative">
            <span className={`absolute -left-5 top-5 h-3 w-3 rounded-full ring-4 ring-stone-100 ${a.to ? 'bg-stone-300' : 'bg-emerald-500'}`} />
            <Panel className={a.to ? 'opacity-60' : ''}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{auth(a.authId).label}</div>
                  <div className="font-mono text-xs text-stone-400">{auth(a.authId).token}</div>
                </div>
                {a.mode === 'receipt' ? <Badge tone="violet">{t('Nur Ladebeleg', 'Receipt-only')}</Badge> : <Badge tone="blue">{t('Rechnung', 'Invoiced')}</Badge>}
              </div>
              <div className="mt-2 text-sm text-stone-600">
                {t('seit', 'since')} {date(a.from, lang)}{a.to && ` ${t('bis', 'until')} ${date(a.to, lang)}`}
                {' · '}
                {a.mode === 'receipt' ? `${t('Strompreispauschale', 'Statutory flat rate')} · ${a.vehicle} · ${a.employer}` : `${t('Tarif', 'Tariff')} ${a.tariff ?? t('Standard', 'Default')}`}
              </div>
              {!a.to && <button className="mt-2 text-sm font-medium underline">{t('Beenden', 'End')}</button>}
            </Panel>
          </div>
        ))}
      </div>
      <Btn className="mt-3 w-full rounded-full">{t('Karte zuordnen', 'Assign a card')}</Btn>
      <h2 className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-stone-500">{t('Dokumente', 'Documents')}</h2>
      <div className="space-y-2">{mine.map((d) => <DocCard key={d.id} d={d} />)}</div>
    </>
  )
}

function DocCard({ d, showCustomer }: { d: Doc; showCustomer?: boolean }) {
  const { lang } = useNav()
  return (
    <Panel className={`flex items-center gap-3 ${d.state === 'cancelled' ? 'opacity-50' : ''}`}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{showCustomer ? customer(d.customerId).name : month(d.period, lang)}</span>
          <DocType d={d} />
        </div>
        <div className="text-sm text-stone-500">{d.number ?? '—'}{showCustomer && ` · ${month(d.period, lang)}`}</div>
      </div>
      <div className="text-right">
        <div className="font-semibold tabular-nums">{money(d.total, lang)}</div>
        <DocState d={d} />
      </div>
    </Panel>
  )
}

function Wizard() {
  const t = useT()
  const { lang } = useNav()
  const { docs, issue } = useStore()
  const [step, setStep] = useState(1)
  const [i, setI] = useState(0)
  const run = docs.filter((d) => d.period === '2026-11')
  const d = run[i]
  const steps = [t('Zeitraum', 'Period'), t('Vorprüfung', 'Pre-check'), t('Prüfen & ausstellen', 'Review & issue')]
  return (
    <>
      <ol className="mb-6 flex items-center gap-2 text-sm">
        {steps.map((s, n) => (
          <li key={s} className="flex items-center gap-2">
            <button onClick={() => setStep(n + 1)} className={`flex items-center gap-2 ${step === n + 1 ? 'font-semibold' : 'text-stone-500'}`}>
              <span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${step > n + 1 ? 'bg-emerald-600 text-white' : step === n + 1 ? 'bg-stone-900 text-white' : 'bg-stone-300 text-white'}`}>{step > n + 1 ? <Check size={12} /> : n + 1}</span>
              <span className={step === n + 1 ? '' : 'hidden sm:inline'}>{s}</span>
            </button>
            {n < 2 && <span className="h-px w-4 bg-stone-300 sm:w-8" />}
          </li>
        ))}
      </ol>
      {step === 1 && (
        <>
          <h1 className="text-3xl font-bold tracking-tight">{t('Welchen Zeitraum abrechnen?', 'Which period to bill?')}</h1>
          <div className="mt-5 space-y-2">
            <Panel className="flex items-center gap-3 ring-2 !ring-stone-900">
              <span className="h-4 w-4 rounded-full border-4 border-stone-900" />
              <div className="flex-1">
                <div className="font-semibold">{month('2026-11', lang)}</div>
                <div className="text-sm text-stone-500">{t('Vormonat · 52 Ladevorgänge · 5 Kunden', 'Previous month · 52 Transactions · 5 Customers')}</div>
              </div>
            </Panel>
            <Panel className="flex items-center gap-3 text-stone-500">
              <span className="h-4 w-4 rounded-full border border-stone-400" />
              {t('Anderer Zeitraum oder einzelner Kunde …', 'Another period or a single Customer …')}
            </Panel>
          </div>
          <Btn kind="primary" className="mt-6 w-full rounded-full !h-11" onClick={() => setStep(2)}>{t('Weiter', 'Continue')} <ArrowRight size={16} /></Btn>
        </>
      )}
      {step === 2 && (
        <>
          <h1 className="text-3xl font-bold tracking-tight">{t('Zwei Dinge sind noch offen', 'Two things are unresolved')}</h1>
          <p className="mt-1 text-sm text-stone-500">{t('Diese Ladevorgänge kommen auf kein Dokument, solange sie nicht geklärt sind.', 'These Transactions go on no document until they are resolved.')}</p>
          <div className="mt-5 space-y-2">
            <Panel className="flex items-center gap-3">
              <AlertTriangle className="text-amber-600" size={20} />
              <div className="flex-1"><div className="font-semibold">{t('3 nicht zugeordnete Ladevorgänge', '3 Unassigned Transactions')}</div><div className="text-sm text-stone-500">{auth('a7').token} · {kwh(41.2, lang)}</div></div>
              <Btn className="rounded-full">{t('Zuordnen', 'Assign')}</Btn>
            </Panel>
            <Panel className="flex items-center gap-3">
              <PauseCircle className="text-amber-600" size={20} />
              <div className="flex-1"><div className="font-semibold">{t('1 zurückgehaltener Ladevorgang', '1 Held Transaction')}</div><div className="text-sm text-stone-500">Wendt Werkstatt 2 · {t('Endzählerstand fehlt', 'End meter reading missing')}</div></div>
              <Btn className="rounded-full">{t('Ansehen', 'View')}</Btn>
            </Panel>
            <Panel className="flex items-center gap-3 text-stone-500"><Check className="text-emerald-600" size={20} /> {t('Alle Ladevorgänge haben einen Preis', 'Every Transaction has a price')}</Panel>
          </div>
          <Btn kind="primary" className="mt-6 w-full rounded-full !h-11" onClick={() => setStep(3)}>{t('Trotzdem fortfahren', 'Continue anyway')} <ArrowRight size={16} /></Btn>
        </>
      )}
      {step === 3 && d && (
        <>
          <div className="mb-3 flex items-center gap-3">
            <div className="flex flex-1 gap-1">
              {run.map((x, n) => (
                <button key={x.id} onClick={() => setI(n)} className={`h-1.5 flex-1 rounded-full ${x.state === 'issued' ? 'bg-emerald-500' : x.missing ? 'bg-red-400' : n === i ? 'bg-stone-900' : 'bg-stone-300'} ${n === i ? 'ring-2 ring-stone-900 ring-offset-2 ring-offset-stone-100' : ''}`} />
              ))}
            </div>
            <span className="text-sm tabular-nums text-stone-500">{i + 1} / {run.length}</span>
          </div>
          <div className="mb-3 flex items-end justify-between gap-2">
            <div>
              <h1 className="text-2xl font-bold leading-tight tracking-tight">{customer(d.customerId).name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-stone-500"><DocType d={d} /> {d.tx} {t('Ladevorgänge', 'Transactions')} · {kwh(d.kwh, lang)}</div>
            </div>
            <div className="text-2xl font-bold tabular-nums">{money(d.total, lang)}</div>
          </div>
          {d.missing?.map((m) => (
            <div key={m.de} className="mb-3 flex items-center gap-2 rounded-xl bg-red-100 p-3 text-sm font-medium text-red-800"><AlertTriangle size={16} /> {t(m.de, m.en)} <button className="ml-auto underline">{t('Beheben', 'Fix')}</button></div>
          ))}
          <PdfPreview d={d} />
          <div className="sticky bottom-32 mt-4 flex gap-2 rounded-full bg-white p-2 shadow-lg ring-1 ring-stone-200 md:bottom-16">
            <Btn kind="ghost" className="flex-1 rounded-full" onClick={() => setI((i + 1) % run.length)}>{t('Überspringen', 'Skip')}</Btn>
            {d.state === 'draft' ? (
              <Btn kind="primary" disabled={!!d.missing} className="flex-[2] rounded-full" onClick={() => { issue(d.id); setI(Math.min(i + 1, run.length - 1)) }}>{t('Ausstellen & weiter', 'Issue & next')}</Btn>
            ) : (
              <Btn className="flex-[2] rounded-full"><Mail size={14} /> {d.number} {t('senden', 'send')}</Btn>
            )}
          </div>
        </>
      )}
    </>
  )
}

function Documents() {
  const t = useT()
  const { lang } = useNav()
  const { docs } = useStore()
  const [f, setF] = useState('all')
  const chips = [['all', t('Alle', 'All')], ['open', t('Offen', 'Open')], ['invoice', t('Rechnungen', 'Invoices')], ['receipt', t('Ladebelege', 'Charging Receipts')]]
  const list = docs.filter((d) => d.state !== 'draft').filter((d) => f === 'all' || (f === 'open' ? d.type === 'invoice' && d.state === 'issued' && !d.paid : f === 'invoice' ? d.type !== 'receipt' : d.type === 'receipt'))
  const groups = [...new Set(list.map((d) => d.period))].sort().reverse()
  return (
    <>
      <h1 className="mb-4 text-3xl font-bold tracking-tight">{t('Dokumente', 'Documents')}</h1>
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {chips.map(([k, l]) => (
          <button key={k} onClick={() => setF(k)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${f === k ? 'bg-stone-900 text-white' : 'bg-white ring-1 ring-stone-200'}`}>{l}</button>
        ))}
      </div>
      {groups.map((g) => (
        <div key={g} className="mb-5">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{month(g, lang)}</h2>
          <div className="space-y-2">{list.filter((d) => d.period === g).map((d) => <DocCard key={d.id} d={d} showCustomer />)}</div>
        </div>
      ))}
    </>
  )
}
