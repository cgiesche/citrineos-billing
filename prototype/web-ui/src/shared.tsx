// PROTOTYPE - shared bits: URL state, language, in-memory store, small primitives, fake PDF preview.
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { customer, initialDocs, type Doc, type Lang } from './data'

// ---------- URL state ----------
export type Nav = { variant: string; screen: string; id?: string; lang: Lang }
const listeners = new Set<() => void>()
const parse = (search: string): Nav => {
  const p = new URLSearchParams(search)
  return {
    variant: p.get('variant') ?? 'A',
    screen: p.get('screen') ?? 'overview',
    id: p.get('id') ?? undefined,
    lang: (p.get('lang') as Lang) ?? (navigator.language.startsWith('de') ? 'de' : 'en'),
  }
}
export function go(patch: Partial<Nav>) {
  const n = { ...parse(location.search), ...patch }
  if ('screen' in patch && !('id' in patch)) n.id = undefined
  const p = new URLSearchParams({ variant: n.variant, screen: n.screen, lang: n.lang })
  if (n.id) p.set('id', n.id)
  history.pushState(null, '', '?' + p)
  listeners.forEach((l) => l())
  if ('screen' in patch) window.scrollTo(0, 0)
}
export function useNav(): Nav {
  const s = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      window.addEventListener('popstate', l)
      return () => {
        listeners.delete(l)
        window.removeEventListener('popstate', l)
      }
    },
    () => location.search,
  )
  return useMemo(() => parse(s), [s])
}
/** t('Deutsch', 'English') - a real build uses one i18next catalogue. */
export function useT() {
  const { lang } = useNav()
  return (de: string, en: string) => (lang === 'de' ? de : en)
}

// ---------- store ----------
type Store = { docs: Doc[]; issue: (id: string) => void; issueAll: () => void; remove: (id: string) => void }
const Ctx = createContext<Store>(null!)
export const useStore = () => useContext(Ctx)
export function StoreProvider({ children }: { children: ReactNode }) {
  const [docs, setDocs] = useState(initialDocs)
  const issueOne = (ds: Doc[], id: string): Doc[] => {
    const d = ds.find((x) => x.id === id)!
    if (d.state !== 'draft' || d.missing) return ds
    const prefix = d.type === 'receipt' ? 'LB' : 'RE'
    const max = Math.max(0, ...ds.filter((x) => x.number?.startsWith(prefix)).map((x) => Number(x.number!.slice(-4))))
    const number = `${prefix}-2026-${String(max + 1).padStart(4, '0')}`
    return ds.map((x) => (x.id === id ? { ...x, state: 'issued', number, date: '2026-12-10' } : x))
  }
  const store: Store = {
    docs,
    issue: (id) => setDocs((ds) => issueOne(ds, id)),
    issueAll: () => setDocs((ds) => ds.reduce((acc, d) => issueOne(acc, d.id), ds)),
    remove: (id) => setDocs((ds) => ds.filter((d) => d.id !== id)),
  }
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

// ---------- formatting ----------
const loc = (l: Lang) => (l === 'de' ? 'de-DE' : 'en-GB')
export const money = (cents: number | null, l: Lang) =>
  cents === null ? '-' : new Intl.NumberFormat(loc(l), { style: 'currency', currency: 'EUR' }).format(cents / 100)
export const kwh = (n: number, l: Lang) => new Intl.NumberFormat(loc(l), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n) + ' kWh'
export const date = (iso: string | undefined, l: Lang) => (iso ? new Intl.DateTimeFormat(loc(l), { dateStyle: 'medium' }).format(new Date(iso)) : '-')
export const month = (ym: string, l: Lang, style: 'long' | 'short' = 'long') =>
  new Intl.DateTimeFormat(loc(l), { month: style, year: style === 'long' ? 'numeric' : undefined }).format(new Date(ym + '-01'))

// ---------- primitives (shadcn/ui look, hand-rolled for the prototype) ----------
const tones = {
  neutral: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  red: 'bg-red-50 text-red-800 border-red-200',
  blue: 'bg-sky-50 text-sky-800 border-sky-200',
  violet: 'bg-violet-50 text-violet-800 border-violet-200',
}
export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>
}
export function Btn({
  kind = 'outline',
  className = '',
  ...p
}: { kind?: 'primary' | 'outline' | 'ghost' } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const k = {
    primary: 'bg-zinc-900 text-white hover:bg-zinc-700 border-zinc-900',
    outline: 'bg-white hover:bg-zinc-50 border-zinc-300 text-zinc-900',
    ghost: 'border-transparent hover:bg-zinc-100 text-zinc-700',
  }[kind]
  return (
    <button
      {...p}
      className={`inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${k} ${className}`}
    />
  )
}
export function DocType({ d }: { d: Doc }) {
  const t = useT()
  if (d.type === 'receipt') return <Badge tone="violet">{t('Ladebeleg', 'Charging Receipt')}</Badge>
  if (d.type === 'cancellation') return <Badge tone="red">{t('Stornorechnung', 'Cancellation Invoice')}</Badge>
  return <Badge tone="blue">{t('Rechnung', 'Invoice')}</Badge>
}
export function DocState({ d }: { d: Doc }) {
  const t = useT()
  if (d.state === 'draft') return d.missing ? <Badge tone="red">{t('Angaben fehlen', 'Data missing')}</Badge> : <Badge tone="amber">{t('Entwurf', 'Draft')}</Badge>
  if (d.state === 'cancelled') return <Badge>{t('Storniert', 'Cancelled')}</Badge>
  if (d.state === 'withdrawn') return <Badge>{t('Zurückgezogen', 'Withdrawn')}</Badge>
  if (d.type !== 'invoice') return d.sent ? <Badge tone="green">{t('Versendet', 'Sent')}</Badge> : <Badge tone="amber">{t('Nicht versendet', 'Not sent')}</Badge>
  if (d.paid) return <Badge tone="green">{t('Bezahlt', 'Paid')}</Badge>
  if (d.overdue) return <Badge tone="red">{t('Überfällig', 'Overdue')}</Badge>
  if (!d.sent) return <Badge tone="amber">{t('Nicht versendet', 'Not sent')}</Badge>
  return <Badge tone="amber">{t('Offen', 'Open')}</Badge>
}
export function LangToggle() {
  const { lang } = useNav()
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-zinc-300 text-xs font-medium">
      {(['de', 'en'] as const).map((l) => (
        <button key={l} onClick={() => go({ lang: l })} className={`px-2 py-1 ${lang === l ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-600'}`}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

// ---------- fake PDF preview (stands in for the rendered pdfmake PDF; language follows the Customer) ----------
export function PdfPreview({ d }: { d: Doc }) {
  const c = customer(d.customerId)
  const l = c.lang
  const x = (de: string, en: string) => (l === 'de' ? de : en)
  const title = d.type === 'receipt' ? x('Ladebeleg', 'Charging Receipt') : d.type === 'cancellation' ? x('Stornorechnung', 'Cancellation Invoice') : x('Rechnung', 'Invoice')
  const n = Math.min(d.tx, 8)
  const per = d.kwh / d.tx
  const gross = d.total ?? 0
  const net = Math.round(gross / 1.19)
  return (
    <div className="relative mx-auto aspect-[210/297] w-full max-w-md overflow-hidden rounded-sm border border-zinc-300 bg-white p-[6%] text-[9px] leading-snug text-zinc-800 shadow-md">
      {d.state === 'draft' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-45 text-6xl font-black tracking-widest text-red-500/15">{x('ENTWURF', 'DRAFT')}</span>
        </div>
      )}
      <div className="flex justify-between">
        <div className="text-[8px] text-zinc-500">Musterstrom Ladepark · Hafenstraße 1 · 24837 Schleswig</div>
        <div className="h-5 w-14 rounded bg-zinc-200" />
      </div>
      <div className="mt-6">
        <div className="font-semibold">{c.name}</div>
        {c.contact && <div>{c.contact}</div>}
        <div>{c.street ?? <span className="text-red-600">???</span>}</div>
        <div>{c.city}</div>
      </div>
      <div className="mt-6 flex items-end justify-between">
        <div className="text-base font-bold">{title}</div>
        <div className="text-right">
          <div>
            {x('Nr.', 'No.')} {d.number ?? '-'}
          </div>
          <div>
            {x('Datum', 'Date')}: {date(d.date, l)}
          </div>
          <div>
            {x('Zeitraum', 'Period')}: {month(d.period, l)}
          </div>
        </div>
      </div>
      {d.type === 'receipt' && <div className="mt-2 text-[8px] italic text-zinc-500">{x('Dieses Dokument ist keine Rechnung im Sinne des § 14 UStG.', 'This document is not an invoice within the meaning of § 14 UStG.')}</div>}
      <table className="mt-3 w-full">
        <thead>
          <tr className="border-b border-zinc-400 text-left text-[8px] text-zinc-500">
            <th className="py-0.5 font-medium">{x('Ladevorgang', 'Transaction')}</th>
            <th className="font-medium">{x('Zählerstand', 'Meter')}</th>
            <th className="text-right font-medium">kWh</th>
            <th className="text-right font-medium">{x('Betrag', 'Amount')}</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: n }, (_, i) => (
            <tr key={i} className="border-b border-zinc-100">
              <td className="py-0.5">{date(`${d.period}-${String(2 + i * 3).padStart(2, '0')}`, l)}</td>
              <td className="text-zinc-500">
                {(41200 + i * 117).toLocaleString(loc(l))} → {(41200 + i * 117 + Math.round(per)).toLocaleString(loc(l))}
              </td>
              <td className="text-right">{per.toLocaleString(loc(l), { minimumFractionDigits: 3, maximumFractionDigits: 3 })}</td>
              <td className="text-right">{money(Math.round(gross / d.tx), l)}</td>
            </tr>
          ))}
          {d.tx > n && (
            <tr>
              <td colSpan={4} className="py-0.5 text-zinc-400">
                … {d.tx - n} {x('weitere', 'more')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="mt-3 ml-auto w-1/2 space-y-0.5">
        {d.type !== 'receipt' && (
          <>
            <div className="flex justify-between">
              <span>{x('Netto', 'Net')}</span>
              <span>{money(net, l)}</span>
            </div>
            <div className="flex justify-between">
              <span>{x('USt. 19 %', 'VAT 19 %')}</span>
              <span>{money(gross - net, l)}</span>
            </div>
          </>
        )}
        <div className="flex justify-between border-t border-zinc-400 pt-0.5 font-bold">
          <span>{x('Gesamt', 'Total')}</span>
          <span>{money(gross, l)}</span>
        </div>
      </div>
    </div>
  )
}

// ---------- floating variant switcher (not part of any design) ----------
export function Switcher({ variants }: { variants: { key: string; name: string }[] }) {
  const { variant } = useNav()
  const i = Math.max(0, variants.findIndex((v) => v.key === variant))
  const step = (d: number) => go({ variant: variants[(i + d + variants.length) % variants.length].key })
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (e.key === 'ArrowLeft') step(-1)
      if (e.key === 'ArrowRight') step(1)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })
  if (!import.meta.env.DEV) return null
  return (
    <div className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-600 px-1.5 py-1 text-xs font-semibold text-white shadow-xl ring-2 ring-white md:bottom-4">
      <button onClick={() => step(-1)} className="rounded-full p-1 hover:bg-fuchsia-500" aria-label="previous variant">
        <ChevronLeft size={16} />
      </button>
      <span className="whitespace-nowrap px-1">
        {variants[i].key} · {variants[i].name}
      </span>
      <button onClick={() => step(1)} className="rounded-full p-1 hover:bg-fuchsia-500" aria-label="next variant">
        <ChevronRight size={16} />
      </button>
    </div>
  )
}
