// PROTOTYPE - Variant C: the Billing Period is the spine. A month strip is always on top and
// every screen is "that month": a board from unresolved to paid, the run as a matrix with inline
// preview, Customers as a split pane with Assignment timelines, documents as a ledger.
import { Fragment, useState, type ReactNode } from 'react'
import { AlertTriangle, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react'
import { assignments, auth, customer, customers, held, months, unassigned, type Doc } from './data'
import { Badge, Btn, DocState, DocType, LangToggle, PdfPreview, date, go, kwh, money, month, useNav, useStore, useT } from './shared'

export default function VariantC() {
  const { screen, lang } = useNav()
  const t = useT()
  const { docs } = useStore()
  const [m, setM] = useState('2026-11')
  const tabs = [
    ['overview', t('Monat', 'Month')],
    ['run', t('Abrechnung', 'Run')],
    ['documents', t('Journal', 'Ledger')],
    ['customers', t('Kunden', 'Customers')],
  ]
  const dot = (ym: string) => {
    const ds = docs.filter((d) => d.period === ym)
    if (ds.some((d) => d.state === 'draft')) return 'bg-amber-400'
    if (ds.some((d) => d.type === 'invoice' && d.state === 'issued' && !d.paid)) return 'bg-sky-500'
    return ds.length ? 'bg-emerald-500' : 'bg-slate-300'
  }
  return (
    <div className="min-h-screen bg-slate-50 font-[system-ui] text-slate-900">
      <header className="sticky top-0 z-10 bg-slate-900 text-slate-100">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-2">
          <span className="text-sm font-bold tracking-tight">Billing</span>
          <nav className="flex gap-0.5 overflow-x-auto text-sm">
            {tabs.map(([s, l]) => (
              <button key={s} onClick={() => go({ screen: s })} className={`whitespace-nowrap rounded px-2.5 py-1 ${screen === s || (s === 'customers' && screen === 'customer') ? 'bg-slate-100 text-slate-900' : 'text-slate-300 hover:bg-slate-800'}`}>{l}</button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-xs text-slate-400">
            <span className="hidden items-center gap-1 sm:flex"><RefreshCw size={11} /> 09:02</span>
            <LangToggle />
          </div>
        </div>
        {screen !== 'customers' && screen !== 'customer' && (
          <div className="border-t border-slate-700 bg-slate-800">
            <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-1.5">
              {months.map((ym) => (
                <button key={ym} onClick={() => setM(ym)} className={`flex min-w-24 flex-1 items-center justify-center gap-2 rounded px-3 py-1.5 text-sm ${m === ym ? 'bg-white font-semibold text-slate-900' : 'text-slate-300 hover:bg-slate-700'}`}>
                  <span className={`h-2 w-2 rounded-full ${dot(ym)}`} /> {month(ym, lang, 'short')}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>
      <main className="mx-auto max-w-7xl px-4 pb-40 pt-5">
        {screen === 'overview' && <Board m={m} />}
        {screen === 'run' && <RunMatrix m={m} />}
        {screen === 'documents' && <Ledger m={m} />}
        {(screen === 'customers' || screen === 'customer') && <CustomersSplit />}
      </main>
    </div>
  )
}

function Board({ m }: { m: string }) {
  const t = useT()
  const { lang } = useNav()
  const { docs } = useStore()
  const ds = docs.filter((d) => d.period === m)
  const isNov = m === '2026-11'
  const cols: { title: string; tone: string; items: ReactNode[] }[] = [
    {
      title: t('Zu klären', 'To resolve'),
      tone: 'border-t-amber-400',
      items: isNov
        ? [
            ...unassigned.map((u) => <Chip key={u.authId} top={t('Nicht zugeordnet', 'Unassigned')} main={auth(u.authId).token} sub={`${u.tx} × · ${kwh(u.kwh, lang)}`} />),
            ...held.map((h) => <Chip key={h.authId} top={t('Zurückgehalten', 'Held')} main={auth(h.authId).label!} sub={t(h.reason.de, h.reason.en)} />),
          ]
        : [],
    },
    { title: t('Entwürfe', 'Drafts'), tone: 'border-t-slate-400', items: ds.filter((d) => d.state === 'draft').map((d) => <DocChip key={d.id} d={d} />) },
    { title: t('Ausgestellt', 'Issued'), tone: 'border-t-sky-500', items: ds.filter((d) => d.state === 'issued' && !(d.paid || (d.type !== 'invoice' && d.sent))).map((d) => <DocChip key={d.id} d={d} />) },
    { title: t('Erledigt', 'Done'), tone: 'border-t-emerald-500', items: ds.filter((d) => d.state === 'cancelled' || d.paid || (d.type !== 'invoice' && d.sent && d.state === 'issued')).map((d) => <DocChip key={d.id} d={d} />) },
  ]
  const sum = ds.filter((d) => d.state !== 'cancelled' && d.type !== 'receipt').reduce((s, d) => s + (d.total ?? 0), 0)
  return (
    <>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h1 className="text-xl font-semibold">{month(m, lang)}</h1>
        <span className="text-sm text-slate-500">{ds.reduce((s, d) => s + (d.state === 'cancelled' || d.type === 'cancellation' ? 0 : d.tx), 0)} {t('Ladevorgänge', 'Transactions')} · {money(sum, lang)} {t('Rechnungssumme', 'invoiced')}</span>
        {isNov && <Btn kind="primary" className="ml-auto" onClick={() => go({ screen: 'run' })}>{t('Zur Abrechnung', 'Go to run')}</Btn>}
      </div>
      <div className="flex snap-x gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-4 lg:overflow-visible">
        {cols.map((c) => (
          <section key={c.title} className={`w-[78vw] shrink-0 snap-start rounded-md border border-t-4 border-slate-200 bg-slate-100/70 p-2 sm:w-72 lg:w-auto ${c.tone}`}>
            <h2 className="mb-2 flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-slate-600">{c.title} <span className="tabular-nums text-slate-400">{c.items.length}</span></h2>
            <div className="space-y-2">{c.items.length ? c.items : <div className="rounded border border-dashed border-slate-300 p-4 text-center text-xs text-slate-400">–</div>}</div>
          </section>
        ))}
      </div>
    </>
  )
}
const Chip = ({ top, main, sub }: { top: string; main: string; sub: string }) => (
  <div className="rounded border border-amber-200 bg-amber-50 p-2.5 text-sm">
    <div className="text-[11px] font-medium uppercase text-amber-700">{top}</div>
    <div className="font-medium">{main}</div>
    <div className="text-xs text-slate-500">{sub}</div>
  </div>
)
function DocChip({ d }: { d: Doc }) {
  const { lang } = useNav()
  return (
    <div className={`rounded border border-slate-200 bg-white p-2.5 text-sm shadow-sm ${d.state === 'cancelled' ? 'opacity-50' : ''}`}>
      <div className="flex justify-between gap-2">
        <span className="truncate font-medium">{customer(d.customerId).name}</span>
        <span className="tabular-nums">{money(d.total, lang)}</span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] text-slate-500">{d.number ?? '—'}</span>
        <span className="flex gap-1"><DocType d={d} /><DocState d={d} /></span>
      </div>
    </div>
  )
}

function RunMatrix({ m }: { m: string }) {
  const t = useT()
  const { lang } = useNav()
  const { docs, issue, issueAll } = useStore()
  const ds = docs.filter((d) => d.period === m && d.type !== 'cancellation')
  const [open, setOpen] = useState<string>()
  const ready = ds.filter((d) => d.state === 'draft' && !d.missing).length
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t('Abrechnung', 'Run')} {month(m, lang)}</h1>
        {m === '2026-11' && <span className="flex items-center gap-1.5 rounded bg-amber-100 px-2 py-1 text-xs text-amber-900"><AlertTriangle size={13} /> {t('3 nicht zugeordnet · 1 zurückgehalten', '3 unassigned · 1 held')} <button className="font-semibold underline">{t('klären', 'resolve')}</button></span>}
        <Btn kind="primary" className="ml-auto" disabled={!ready} onClick={issueAll}>{t('Alle ausstellen', 'Issue all')} ({ready})</Btn>
      </div>
      <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-8" />
              <th className="py-2 font-medium">{t('Kunde', 'Customer')}</th>
              <th className="hidden font-medium md:table-cell">{t('Dokument', 'Document')}</th>
              <th className="hidden text-right font-medium sm:table-cell">{t('Vorg.', 'Tx')}</th>
              <th className="hidden text-right font-medium sm:table-cell">kWh</th>
              <th className="text-right font-medium">{t('Betrag', 'Amount')}</th>
              <th className="px-3 text-right font-medium">{t('Status', 'Status')}</th>
            </tr>
          </thead>
          <tbody>
            {ds.map((d) => (
              <Fragment key={d.id}>
                <tr onClick={() => setOpen(open === d.id ? undefined : d.id)} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50">
                  <td className="pl-2 text-slate-400">{open === d.id ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                  <td className="py-2.5">
                    <div className="font-medium">{customer(d.customerId).name}</div>
                    <div className="font-mono text-[11px] text-slate-400">{d.number ?? customer(d.customerId).number}</div>
                  </td>
                  <td className="hidden md:table-cell"><DocType d={d} /></td>
                  <td className="hidden text-right tabular-nums sm:table-cell">{d.tx}</td>
                  <td className="hidden text-right tabular-nums sm:table-cell">{kwh(d.kwh, lang).replace(' kWh', '')}</td>
                  <td className="text-right font-medium tabular-nums">{money(d.total, lang)}</td>
                  <td className="px-3 text-right"><DocState d={d} /></td>
                </tr>
                {open === d.id && (
                  <tr className="border-t border-slate-100 bg-slate-50">
                    <td colSpan={7} className="p-4">
                      <div className="grid gap-4 md:grid-cols-[1fr_20rem]">
                        <PdfPreview d={d} />
                        <div className="space-y-2 text-sm">
                          {d.missing?.map((x) => <div key={x.de} className="flex gap-2 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800"><AlertTriangle size={14} /> {t(x.de, x.en)}</div>)}
                          {d.state === 'draft' ? (
                            <>
                              <Btn kind="primary" className="w-full" disabled={!!d.missing} onClick={() => issue(d.id)}>{t('Ausstellen', 'Issue')}</Btn>
                              <Btn className="w-full">{t('Aktualisieren', 'Refresh')}</Btn>
                              <Btn kind="ghost" className="w-full">{t('Entwurf löschen', 'Delete Draft')}</Btn>
                            </>
                          ) : (
                            <>
                              <Btn kind="primary" className="w-full">{t('Per E-Mail senden', 'Send by email')}</Btn>
                              <Btn className="w-full">{t('PDF herunterladen', 'Download PDF')}</Btn>
                              {d.type === 'invoice' && <Btn kind="ghost" className="w-full">{d.paid ? t('Bezahlt am', 'Paid on') + ' ' + date(d.paid, lang) : t('Als bezahlt markieren', 'Mark as paid')}</Btn>}
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!ds.length && <tr><td colSpan={7} className="p-8 text-center text-slate-400">{t('Noch nichts in diesem Monat', 'Nothing in this month yet')}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}

function Ledger({ m }: { m: string }) {
  const t = useT()
  const { lang } = useNav()
  const { docs } = useStore()
  const issued = docs.filter((d) => d.state !== 'draft')
  const groups = [...new Set(issued.map((d) => d.period))].sort().reverse()
  return (
    <>
      <h1 className="mb-3 text-xl font-semibold">{t('Journal', 'Ledger')}</h1>
      <div className="overflow-x-auto rounded-md border border-slate-200 bg-white font-mono text-xs">
        {groups.map((g) => {
          const ds = issued.filter((d) => d.period === g).sort((a, b) => (a.number! < b.number! ? -1 : 1))
          const sum = ds.filter((d) => d.type !== 'receipt').reduce((s, d) => s + (d.state === 'cancelled' ? 0 : 0) + (d.total ?? 0), 0)
          return (
            <div key={g} className={g === m ? 'bg-sky-50/60' : ''}>
              <div className="flex justify-between border-b border-slate-200 bg-slate-100 px-3 py-1.5 font-sans text-xs font-semibold uppercase tracking-wide text-slate-600">
                <span>{month(g, lang)}</span>
                <span className="tabular-nums">{money(sum, lang)}</span>
              </div>
              {ds.map((d) => (
                <div key={d.id} className={`grid min-w-[36rem] grid-cols-[7.5rem_6rem_1fr_6rem_7rem] items-center gap-2 border-b border-slate-100 px-3 py-1.5 ${d.state === 'cancelled' ? 'text-slate-400 line-through' : ''}`}>
                  <span>{d.number}</span>
                  <span>{date(d.date, lang)}</span>
                  <span className="truncate font-sans text-sm">{customer(d.customerId).name}{d.ref && <span className="text-slate-400"> ↩ {d.ref}</span>}{d.type === 'receipt' && <span className="text-violet-600"> · {t('Ladebeleg', 'Receipt')}</span>}</span>
                  <span className="text-right tabular-nums">{money(d.total, lang)}</span>
                  <span className="text-right font-sans no-underline"><DocState d={d} /></span>
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </>
  )
}

function CustomersSplit() {
  const t = useT()
  const { id, lang, screen } = useNav()
  const { docs } = useStore()
  const c = id ? customer(id) : undefined
  const showDetail = screen === 'customer' && c
  const span = months.length
  const pos = (iso?: string) => {
    if (!iso) return span
    const [y, mo, d] = iso.split('-').map(Number)
    const x = (y - 2026) * 12 + mo - 8 + (d - 1) / 30
    return Math.max(0, Math.min(span, x))
  }
  return (
    <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
      <div className={`overflow-hidden rounded-md border border-slate-200 bg-white ${showDetail ? 'hidden md:block' : ''}`}>
        {customers.map((x) => (
          <button key={x.id} onClick={() => go({ screen: 'customer', id: x.id })} className={`flex w-full items-center justify-between border-b border-slate-100 px-3 py-2.5 text-left text-sm ${c?.id === x.id ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'}`}>
            <span>
              <span className="block font-medium">{x.name}</span>
              <span className="font-mono text-[11px] opacity-60">{x.number}</span>
            </span>
            {!x.street && <AlertTriangle size={14} className="text-red-500" />}
          </button>
        ))}
        <button className="w-full px-3 py-2.5 text-left text-sm text-slate-500 hover:bg-slate-50">+ {t('Kunde anlegen', 'New Customer')}</button>
      </div>
      {showDetail ? (
        <div className="space-y-4">
          <button onClick={() => go({ screen: 'customers' })} className="text-xs text-slate-500 md:hidden">← {t('Kunden', 'Customers')}</button>
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h1 className="text-xl font-semibold">{c.name}</h1>
                <div className="text-sm text-slate-500">{c.street ? `${c.street}, ${c.city}` : <span className="text-red-600">{t('Anschrift fehlt', 'Address missing')}</span>} · {c.email}</div>
              </div>
              <div className="flex gap-1"><Badge>{c.kind === 'business' ? t('Unternehmen', 'Business') : t('Privat', 'Private')}</Badge><Badge>{c.lang.toUpperCase()}</Badge></div>
            </div>
          </div>
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t('Zuordnungen', 'Assignments')}</h2>
              <Btn>+ {t('Zuordnung', 'Assignment')}</Btn>
            </div>
            <div className="ml-36 grid text-[11px] text-slate-400 sm:ml-44" style={{ gridTemplateColumns: `repeat(${span}, 1fr)` }}>
              {months.map((ym) => <span key={ym} className="border-l border-slate-200 pl-1">{month(ym, lang, 'short')}</span>)}
            </div>
            {assignments.filter((a) => a.customerId === c.id).map((a) => (
              <div key={a.id} className="flex items-center border-t border-slate-100 py-2">
                <div className="w-36 shrink-0 pr-2 sm:w-44">
                  <div className="truncate text-sm font-medium">{auth(a.authId).label}</div>
                  <div className="font-mono text-[10px] text-slate-400">{auth(a.authId).token}</div>
                </div>
                <div className="relative h-7 flex-1 rounded bg-slate-100">
                  <div
                    title={`${date(a.from, lang)} – ${a.to ? date(a.to, lang) : '…'}`}
                    className={`absolute inset-y-0 flex items-center overflow-hidden whitespace-nowrap px-2 text-[11px] font-medium text-white ${a.mode === 'receipt' ? 'bg-violet-500' : 'bg-sky-600'} ${a.to ? 'rounded' : 'rounded-l'}`}
                    style={{ left: `${(pos(a.from) / span) * 100}%`, right: `${100 - (pos(a.to) / span) * 100}%` }}
                  >
                    {a.mode === 'receipt' ? t('Ladebeleg', 'Receipt-only') : t('Rechnung', 'Invoiced')} · {a.mode === 'receipt' ? a.vehicle : a.tariff ?? t('Standardtarif', 'Default Tariff')}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-md border border-slate-200 bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold">{t('Dokumente', 'Documents')}</h2>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{docs.filter((d) => d.customerId === c.id).map((d) => <DocChip key={d.id} d={d} />)}</div>
          </div>
        </div>
      ) : (
        <div className="hidden place-items-center rounded-md border border-dashed border-slate-300 p-16 text-sm text-slate-400 md:grid">{t('Kunde auswählen', 'Select a Customer')}</div>
      )}
    </div>
  )
}
