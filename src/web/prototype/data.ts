// PROTOTYPE: invented sample data, in memory only. Nobody here is real.
import { useSyncExternalStore } from 'react'

export const today = '2026-12-23'

export type Mode = 'invoiced' | 'receiptOnly'
export type Customer = {
  id: number
  kind: 'private' | 'business'
  name: string
  contact: string
  street: string
  zip: string
  city: string
  email: string
  language: 'de' | 'en'
  defaultMode: Mode
  reference: string
  archived: boolean
}
export type Authorization = { id: number; label: string; token: string }
export type Method = 'flat' | 'household' | 'quantity'
export type Assignment = {
  id: number
  customerId: number
  authorizationId: number
  from: string
  to: string
  mode: Mode
  tariff: string // '' = default Tariff
  methods: { from: string; method: Method }[]
  prices: { from: string; price: number }[]
  vehicle: string
  employer: string
  employerAddress: string
}
export type Doc = {
  number: string
  customerId: number
  assignmentId: number | null
  kind: 'invoice' | 'receipt'
  month: string
  issuedOn: string
  amount: number
  state: 'draft' | 'open' | 'paid' | 'cancelled' | 'issued'
}
export type Transaction = {
  id: number
  start: string
  minutes: number
  station: string
  authorizationId: number
  customerId: number | null
  kwh: number
  condition: 'issued' | 'onDraft' | 'uninvoiced' | 'unassigned' | 'held' | 'dismissed'
}

let seed = 42
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}
const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)] as T

const first = [
  'Anna',
  'Jonas',
  'Mira',
  'Tobias',
  'Leyla',
  'Stefan',
  'Ines',
  'Paul',
  'Svenja',
  'Emre',
  'Klara',
  'Henrik',
  'Nadine',
  'Oskar',
  'Yusuf',
  'Greta',
]
const last = [
  'Albrecht',
  'Brandt',
  'Demir',
  'Engel',
  'Fischer',
  'Graf',
  'Hoffmann',
  'Jansen',
  'Keller',
  'Lorenz',
  'Möller',
  'Neumann',
  'Özdemir',
  'Petersen',
  'Richter',
  'Schäfer',
  'Thiele',
  'Vogt',
  'Winkler',
  'Ziegler',
]
const trade = [
  'Elektro',
  'Logistik',
  'Pflegedienst',
  'Bäckerei',
  'Architekten',
  'Haustechnik',
  'Gartenbau',
  'Kurierdienst',
]
const cities = [
  ['20095', 'Hamburg'],
  ['28195', 'Bremen'],
  ['30159', 'Hannover'],
  ['50667', 'Köln'],
  ['70173', 'Stuttgart'],
  ['04109', 'Leipzig'],
  ['90402', 'Nürnberg'],
] as const
const streets = [
  'Lindenweg',
  'Hauptstraße',
  'Am Markt',
  'Gartenstraße',
  'Schulweg',
  'Mühlenstraße',
  'Birkenallee',
]
export const stations = [
  'Parkplatz Nord 1',
  'Parkplatz Nord 2',
  'Tiefgarage A',
  'Tiefgarage B',
  'Hof Süd',
  'Gästeparkplatz',
]
export const tariffs = ['Standard 2026', 'Mitarbeiter', 'Gewerbe netto']
export const defaultTariff = 'Standard 2026'

const customers: Customer[] = []
const authorizations: Authorization[] = []
const assignments: Assignment[] = []
const documents: Doc[] = []
const transactions: Transaction[] = []

const token = () =>
  Array.from({ length: 7 }, () =>
    Math.floor(random() * 256)
      .toString(16)
      .padStart(2, '0'),
  )
    .join('')
    .toUpperCase()
const blank = {
  to: '',
  tariff: '',
  methods: [],
  prices: [],
  vehicle: '',
  employer: '',
  employerAddress: '',
}

for (let i = 0; i < 640; i++) {
  authorizations.push({
    id: i + 1,
    label: i % 5 === 0 ? `Firmenwagen ${i + 1}` : `Ladekarte ${i + 1}`,
    token: token(),
  })
}
for (let i = 0; i < 412; i++) {
  const business = i !== 0 && random() < 0.35
  const [zip, city] = pick(cities)
  const surname = pick(last)
  const name =
    i === 0
      ? 'Erika Muster'
      : business
        ? `${surname} ${pick(trade)} GmbH`
        : `${pick(first)} ${surname}`
  customers.push({
    id: 10001 + i,
    kind: business ? 'business' : 'private',
    name,
    contact: business ? `${pick(first)} ${pick(last)}` : '',
    street: `${pick(streets)} ${1 + Math.floor(random() * 90)}`,
    zip,
    city,
    email: random() < 0.9 ? `kunde${10001 + i}@example.org` : '',
    language: random() < 0.93 ? 'de' : 'en',
    defaultMode: 'invoiced',
    reference: business ? `KST ${100 + Math.floor(random() * 800)}` : '',
    archived: i > 0 && random() < 0.06,
  })
}
let assignmentId = 0
const assign = (a: Omit<Assignment, 'id'>) => assignments.push({ ...a, id: ++assignmentId })
Object.assign(authorizations[0] as Authorization, { label: 'Karte blau' })
Object.assign(authorizations[1] as Authorization, { label: 'Firmenwagen Erika' })
Object.assign(authorizations[2] as Authorization, { label: 'Zweitwagen' })
Object.assign(authorizations[3] as Authorization, { label: 'Alte Karte' })
assign({ ...blank, customerId: 10001, authorizationId: 1, from: '2025-07-01', mode: 'invoiced' })
assign({
  ...blank,
  customerId: 10001,
  authorizationId: 2,
  from: '2025-03-01',
  mode: 'receiptOnly',
  methods: [
    { from: '2025-03-01', method: 'household' },
    { from: '2026-01-01', method: 'flat' },
  ],
  prices: [
    { from: '2025-03-01', price: 0.3412 },
    { from: '2025-10-01', price: 0.3289 },
  ],
  vehicle: 'HH-EM 2026 E',
  employer: 'Beispiel Consulting GmbH',
  employerAddress: 'Hafenkai 12, 20457 Hamburg',
})
assign({
  ...blank,
  customerId: 10001,
  authorizationId: 3,
  from: '2026-04-01',
  mode: 'invoiced',
  tariff: 'Mitarbeiter',
})
assign({
  ...blank,
  customerId: 10001,
  authorizationId: 4,
  from: '2025-01-01',
  to: '2025-06-30',
  mode: 'invoiced',
})
let nextAuthorization = 5
for (const customer of customers.slice(1)) {
  // One large Customer shows what happens with a fleet.
  const count = customer.id === 10002 ? 64 : 1 + Math.floor(random() * 1.8)
  for (let n = 0; n < count && nextAuthorization < 610; n++) {
    const receiptOnly = customer.kind === 'private' && random() < 0.2
    const from = `202${random() < 0.5 ? 5 : 6}-0${1 + Math.floor(random() * 9)}-01`
    assign({
      ...blank,
      customerId: customer.id,
      authorizationId: nextAuthorization++,
      from,
      to: customer.archived ? '2026-10-31' : '',
      mode: receiptOnly ? 'receiptOnly' : 'invoiced',
      tariff: customer.kind === 'business' ? 'Gewerbe netto' : '',
      methods: receiptOnly ? [{ from, method: 'flat' }] : [],
      vehicle: receiptOnly ? `HB-LA ${100 + nextAuthorization} E` : '',
    })
  }
}
Object.assign(customers[1] as Customer, {
  name: 'Nordlicht Kurierdienst GmbH',
  kind: 'business',
  contact: 'Mira Jansen',
  archived: false,
})

const months = Array.from(
  { length: 24 },
  (_, i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`,
)
const counters: Record<string, number> = {}
const numberOf = (prefix: string, year: string) => {
  const key = `${prefix}-${year}`
  counters[key] = (counters[key] ?? 0) + 1
  return `${key}-${String(counters[key]).padStart(4, '0')}`
}
const covers = (a: Assignment, day: string) => a.from <= day && (!a.to || a.to >= day)
const byCustomer = Map.groupBy(assignments, (a) => a.customerId)
for (const month of months) {
  const next = months[months.indexOf(month) + 1]
  if (!next) continue
  for (const customer of customers) {
    const own = (byCustomer.get(customer.id) ?? []).filter((a) => covers(a, `${month}-01`))
    const invoiced = own.filter((a) => a.mode === 'invoiced')
    const draft = month === '2026-11' && customer.id % 9 === 2
    if (invoiced.length) {
      const old = month < '2026-10'
      documents.push({
        number: draft ? 'Entwurf' : numberOf('RE', next.slice(0, 4)),
        customerId: customer.id,
        assignmentId: null,
        kind: 'invoice',
        month,
        issuedOn: draft ? '' : `${next}-03`,
        amount: Math.round(invoiced.length * (1500 + random() * 6000)) / 100,
        state: draft
          ? 'draft'
          : random() < 0.015
            ? 'cancelled'
            : old || random() < 0.5
              ? 'paid'
              : 'open',
      })
    }
    for (const a of own.filter((each) => each.mode === 'receiptOnly')) {
      documents.push({
        number: numberOf('LB', next.slice(0, 4)),
        customerId: customer.id,
        assignmentId: a.id,
        kind: 'receipt',
        month,
        issuedOn: `${next}-03`,
        amount: Math.round(2000 + random() * 6000) / 100,
        state: 'issued',
      })
    }
  }
}
documents.reverse()

const dayMs = 86_400_000
const begin = Date.parse('2025-01-01')
for (let i = 0; i < 18_640; i++) {
  const start = new Date(begin + ((i + random()) / 18_640) * 721 * dayMs).toISOString().slice(0, 16)
  const day = start.slice(0, 10)
  const free = random() < 0.006
  const assignment = free
    ? undefined
    : assignments[Math.floor(random() * random() * assignments.length)]
  const hit = assignment && covers(assignment, day) ? assignment : undefined
  if (!hit && !free) continue
  const condition = !hit
    ? 'unassigned'
    : random() < 0.003
      ? 'held'
      : random() < 0.002
        ? 'dismissed'
        : day >= '2026-12-01'
          ? 'uninvoiced'
          : 'issued'
  transactions.push({
    id: i + 1,
    start,
    minutes: 35 + Math.floor(random() * 400),
    station: pick(stations),
    authorizationId: hit?.authorizationId ?? 611 + Math.floor(random() * 30),
    customerId: hit?.customerId ?? null,
    kwh: Math.round(400 + random() * 5200) / 100,
    condition,
  })
}
transactions.reverse()

export const db = {
  customers,
  authorizations,
  assignments,
  documents,
  transactions,
  company: {
    name: 'Muster Ladestrom GmbH',
    line2: '',
    street: 'Beispielallee 7',
    zip: '20095',
    city: 'Hamburg',
    vatId: 'DE000000000',
    taxNumber: '00/000/00000',
    email: 'info@example.org',
    phone: '040 0000000',
    website: 'example.org',
    holder: '',
    iban: 'DE00 0000 0000 0000 0000 00',
    bic: '',
    bank: 'Beispielbank',
    termDays: '14',
    footerDe: 'Sitz: Hamburg · Amtsgericht Hamburg, HRB 00000 · Geschäftsführung: Max Beispiel',
    footerEn:
      'Registered office: Hamburg · Local court Hamburg, HRB 00000 · Managing director: Max Beispiel',
  },
  logo: true,
  regimes: [{ from: '', name: 'Regelbesteuerung', user: '' }],
  overrides: [] as { value: string; from: string; amount: string; reason: string }[],
  ranges: [
    {
      id: 'invoice',
      name: 'Rechnungen (einschließlich Stornorechnung)',
      prefix: 'RE',
      digits: 4,
      next: (counters['RE-2026'] ?? 0) + 1,
    },
    {
      id: 'receipt',
      name: 'Ladebelege',
      prefix: 'LB',
      digits: 4,
      next: (counters['LB-2026'] ?? 0) + 1,
    },
  ],
  mail: {
    replyTo: 'rechnung@example.org',
    bcc: '',
    signatureDe: 'Mit freundlichen Grüßen\nMuster Ladestrom GmbH',
    signatureEn: 'Kind regards\nMuster Ladestrom GmbH',
  },
  horizon: '3',
  purge: Array.from({ length: 87 }, (_, i) => ({
    id: i,
    start: `2022-${String((i % 12) + 1).padStart(2, '0')}-14`,
    station: stations[i % 6] as string,
    reason: i % 4 ? 'Nicht zugeordnet' : 'Verworfen',
  })),
  users: [
    { name: 'Max Beispiel', email: 'max@example.org', first: '2025-01-04', last: '2026-12-23' },
    { name: 'Sina Muster', email: 'sina@example.org', first: '2025-06-11', last: '2026-12-19' },
  ],
}

let version = 0
let message = ''
const listeners = new Set<() => void>()
/** Changes the in-memory data and says what happened. */
export const change = (text: string, act: () => void) => {
  act()
  message = text
  version++
  for (const listener of listeners) listener()
}
export const lastMessage = () => message
export const useDb = () => {
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => version,
  )
  return db
}
export const useVersion = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => version,
  )

export const authorizationOf = (id: number) => db.authorizations[id - 1] as Authorization
export const customerOf = (id: number | null) => db.customers.find((each) => each.id === id)
export const newAssignment = (a: Omit<Assignment, 'id'>) => {
  assign(a)
  return assignmentId
}
export const isEnded = (a: Assignment) => a.to !== '' && a.to < today
export const isCurrent = (a: Assignment) => a.from <= today && !isEnded(a)

const dayFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'UTC' })
const timeFormat = new Intl.DateTimeFormat('de-DE', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'UTC',
})
const monthFormat = new Intl.DateTimeFormat('de-DE', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
export const fmt = {
  day: (day: string) => (day ? dayFormat.format(new Date(day)) : '–'),
  time: (time: string) => timeFormat.format(new Date(`${time}Z`)),
  month: (month: string) => monthFormat.format(new Date(`${month}-01`)),
  money: (value: number) => value.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }),
  price: (value: number) => `${value.toLocaleString('de-DE', { minimumFractionDigits: 4 })} €`,
  kwh: (value: number) => value.toLocaleString('de-DE', { minimumFractionDigits: 2 }),
  count: (value: number) => value.toLocaleString('de-DE'),
  period: (a: { from: string; to: string }) =>
    `${fmt.day(a.from)} – ${a.to ? fmt.day(a.to) : 'offen'}`,
}
export const modeName: Record<Mode, string> = { invoiced: 'Rechnung', receiptOnly: 'Nur Ladebeleg' }
export const methodName: Record<Method, string> = {
  flat: 'Strompreispauschale',
  household: 'Strompreis des Haushalts',
  quantity: 'Nur Mengen, ohne Preis',
}
export const priceName = (a: Assignment) =>
  a.mode === 'invoiced'
    ? a.tariff || `Standardtarif (${defaultTariff})`
    : methodName[
        a.methods.findLast((m) => m.from <= today)?.method ?? a.methods[0]?.method ?? 'quantity'
      ]
