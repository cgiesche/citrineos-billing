// PROTOTYPE - fictional sample data, in memory only. "Today" is 2026-12-10.
export type Lang = 'de' | 'en'
export type Mode = 'invoiced' | 'receipt'

export type Customer = {
  id: string
  number: string
  kind: 'private' | 'business'
  name: string
  contact?: string
  street?: string
  city?: string
  email: string
  lang: Lang
  vatId?: string
}

export type Auth = { id: string; token: string; label?: string }

export type Assignment = {
  id: string
  authId: string
  customerId: string
  from: string
  to?: string
  mode: Mode
  tariff?: string
  costBasis?: 'flat' | 'household' | 'quantity'
  vehicle?: string
  employer?: string
}

export type Doc = {
  id: string
  type: 'invoice' | 'receipt' | 'cancellation'
  state: 'draft' | 'issued' | 'cancelled' | 'withdrawn'
  number?: string
  customerId: string
  period: string // yyyy-mm
  date?: string
  total: number | null // cents, gross
  kwh: number
  tx: number
  sent?: string
  paid?: string
  overdue?: boolean
  missing?: { de: string; en: string }[]
  ref?: string
}

export const customers: Customer[] = [
  { id: 'c1', number: 'K-0001', kind: 'private', name: 'Jonas Brandt', street: 'Ulmenweg 4', city: '24837 Schleswig', email: 'jonas.brandt@example.org', lang: 'de' },
  { id: 'c2', number: 'K-0002', kind: 'business', name: 'Hofladen Lindenau GbR', contact: 'Petra Lindenau', street: 'Dorfstraße 21', city: '24860 Böklund', email: 'buero@hofladen-lindenau.example', lang: 'de', vatId: 'DE123456789' },
  { id: 'c3', number: 'K-0003', kind: 'private', name: 'Mara Okafor', street: 'Am Hang 9', city: '24837 Schleswig', email: 'mara.okafor@example.org', lang: 'en' },
  { id: 'c4', number: 'K-0004', kind: 'business', name: 'Tischlerei Wendt GmbH', contact: 'Ole Wendt', street: 'Gewerbering 3', city: '24850 Schuby', email: 'rechnung@tischlerei-wendt.example', lang: 'de', vatId: 'DE987654321' },
  { id: 'c5', number: 'K-0005', kind: 'private', name: 'Elif Demir', email: 'elif.demir@example.org', lang: 'de' },
]

export const auths: Auth[] = [
  { id: 'a1', token: '04A1B2C3D4', label: 'Karte Brandt' },
  { id: 'a0', token: '04770F21AA', label: 'Karte Brandt (alt)' },
  { id: 'a2', token: '04B7C8D9E0', label: 'Hofladen Transporter' },
  { id: 'a3', token: '04C3D4E5F6', label: 'Dienstwagen Okafor' },
  { id: 'a4', token: '04D9E8F7A6', label: 'Wendt Werkstatt 1' },
  { id: 'a5', token: '04E5F6A7B8', label: 'Wendt Werkstatt 2' },
  { id: 'a6', token: '04F1A2B3C4', label: 'Karte Demir' },
  { id: 'a7', token: '04FF91D2B0' },
  { id: 'a8', token: '0412345678', label: 'Eigene Karte' },
]

export const assignments: Assignment[] = [
  { id: 's0', authId: 'a0', customerId: 'c1', from: '2026-03-01', to: '2026-08-14', mode: 'invoiced' },
  { id: 's1', authId: 'a1', customerId: 'c1', from: '2026-08-15', mode: 'invoiced' },
  { id: 's2', authId: 'a2', customerId: 'c2', from: '2026-05-01', mode: 'invoiced', tariff: 'Gewerbe' },
  { id: 's3', authId: 'a3', customerId: 'c3', from: '2026-06-01', mode: 'receipt', costBasis: 'flat', vehicle: 'SL-MO 412E', employer: 'Nordlicht Software AG, Kiel' },
  { id: 's4', authId: 'a4', customerId: 'c4', from: '2026-04-01', mode: 'invoiced', tariff: 'Gewerbe' },
  { id: 's5', authId: 'a5', customerId: 'c4', from: '2026-09-01', mode: 'invoiced', tariff: 'Gewerbe' },
  { id: 's6', authId: 'a6', customerId: 'c5', from: '2026-11-03', mode: 'invoiced' },
]

export const unassigned = [{ authId: 'a7', tx: 3, kwh: 41.218, first: '2026-11-19', last: '2026-11-28' }]
export const held = [{ authId: 'a5', customerId: 'c4', date: '2026-11-22', reason: { de: 'Endzählerstand fehlt', en: 'End meter reading missing' } }]
export const lastSync = '2026-12-10T09:02:00'

export const initialDocs: Doc[] = [
  { id: 'd1', type: 'invoice', state: 'draft', customerId: 'c1', period: '2026-11', total: 5127, kwh: 116.52, tx: 7 },
  { id: 'd2', type: 'invoice', state: 'draft', customerId: 'c2', period: '2026-11', total: 13884, kwh: 347.1, tx: 12 },
  { id: 'd3', type: 'receipt', state: 'draft', customerId: 'c3', period: '2026-11', total: 6349, kwh: 186.74, tx: 9 },
  { id: 'd4', type: 'invoice', state: 'draft', customerId: 'c4', period: '2026-11', total: 22416, kwh: 560.4, tx: 21 },
  { id: 'd5', type: 'invoice', state: 'draft', customerId: 'c5', period: '2026-11', total: 2059, kwh: 46.8, tx: 3, missing: [{ de: 'Anschrift des Kunden fehlt', en: 'Customer address is missing' }] },
  { id: 'o1', type: 'invoice', state: 'issued', number: 'RE-2026-0008', customerId: 'c1', period: '2026-10', date: '2026-11-03', total: 4488, kwh: 102.0, tx: 6, sent: '2026-11-03', paid: '2026-11-10' },
  { id: 'o2', type: 'invoice', state: 'issued', number: 'RE-2026-0009', customerId: 'c2', period: '2026-10', date: '2026-11-03', total: 12160, kwh: 304.0, tx: 11, sent: '2026-11-03' },
  { id: 'o3', type: 'invoice', state: 'issued', number: 'RE-2026-0010', customerId: 'c4', period: '2026-10', date: '2026-11-03', total: 19872, kwh: 496.8, tx: 18, sent: '2026-11-04', overdue: true },
  { id: 'o4', type: 'receipt', state: 'issued', number: 'LB-2026-0004', customerId: 'c3', period: '2026-10', date: '2026-11-03', total: 5712, kwh: 168.0, tx: 8, sent: '2026-11-03' },
  { id: 'p1', type: 'invoice', state: 'issued', number: 'RE-2026-0004', customerId: 'c1', period: '2026-09', date: '2026-10-02', total: 3960, kwh: 90.0, tx: 5, sent: '2026-10-02', paid: '2026-10-09' },
  { id: 'p2', type: 'invoice', state: 'cancelled', number: 'RE-2026-0005', customerId: 'c4', period: '2026-09', date: '2026-10-02', total: 17280, kwh: 432.0, tx: 16, sent: '2026-10-02' },
  { id: 'p3', type: 'cancellation', state: 'issued', number: 'RE-2026-0006', customerId: 'c4', period: '2026-09', date: '2026-10-14', total: -17280, kwh: 432.0, tx: 16, sent: '2026-10-14', ref: 'RE-2026-0005' },
  { id: 'p4', type: 'invoice', state: 'issued', number: 'RE-2026-0007', customerId: 'c4', period: '2026-09', date: '2026-10-14', total: 18144, kwh: 453.6, tx: 17, sent: '2026-10-14', paid: '2026-10-30' },
  { id: 'p5', type: 'receipt', state: 'issued', number: 'LB-2026-0003', customerId: 'c3', period: '2026-09', date: '2026-10-02', total: 4937, kwh: 145.2, tx: 7, sent: '2026-10-02' },
]

export const months = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
export const customer = (id: string) => customers.find((c) => c.id === id)!
export const auth = (id: string) => auths.find((a) => a.id === id)!
