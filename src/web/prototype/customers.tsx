// PROTOTYPE: Customer list and the three Customer pages.
import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import {
  type Assignment,
  authorizationOf,
  type Customer,
  change,
  customerOf,
  type Doc,
  db,
  defaultTariff,
  fmt,
  isCurrent,
  isEnded,
  type Mode,
  modeName,
  newAssignment,
  priceName,
  tariffs,
  today,
  useDb,
} from './data.ts'
import { TransactionTable } from './transactions.tsx'
import {
  Badge,
  type Column,
  Facts,
  Filter,
  FormDialog,
  Hint,
  PageHeader,
  RowMenu,
  SearchBox,
  Section,
  Table,
  useListParams,
  useProto,
} from './ui.tsx'

export const kindName = { private: 'Privatperson', business: 'Unternehmen' }
const languageName = { de: 'Deutsch', en: 'Englisch' }
const matches = (c: Customer, search: string) =>
  `${c.name} ${c.id} ${c.city}`.toLowerCase().includes(search.trim().toLowerCase())

export function CustomersPage() {
  const { customers, assignments, documents } = useDb()
  const list = useListParams('k')
  const navigate = useNavigate()
  const search = list.get('search')
  const state = list.get('state', 'active')
  const kind = list.get('kind')
  const rows = customers.filter(
    (c) =>
      matches(c, search) && c.archived === (state === 'archived') && (!kind || c.kind === kind),
  )
  const current = Map.groupBy(assignments.filter(isCurrent), (a) => a.customerId)
  const open = Map.groupBy(
    documents.filter((d) => d.state === 'open'),
    (d) => d.customerId,
  )
  return (
    <>
      <PageHeader title="Kunden">
        <Button onClick={() => navigate('/customers/new')}>
          <Plus /> Neuer Kunde
        </Button>
      </PageHeader>
      <Table
        name="k"
        title={state === 'archived' ? 'Archivierte Kunden' : 'Kunden'}
        rows={rows}
        rowKey={(c) => c.id}
        href={(c) => `/customers/${c.id}`}
        filtered={!!search || !!kind}
        empty="Noch keine Kunden."
        filters={
          <>
            <SearchBox
              value={search}
              onChange={(value) => list.set({ search: value })}
              placeholder="Name, Ort oder Kundennummer"
            />
            <Filter
              label="Art"
              value={kind}
              onChange={(value) => list.set({ kind: value })}
              options={[
                ['', 'Alle'],
                ['private', 'Privatperson'],
                ['business', 'Unternehmen'],
              ]}
            />
            <Filter
              label="Status"
              value={state}
              onChange={(value) => list.set({ state: value })}
              options={[
                ['active', 'Aktiv'],
                ['archived', 'Archiviert'],
              ]}
            />
          </>
        }
        columns={[
          { label: 'Name', cell: (c) => c.name },
          { label: 'Kundennummer', cell: (c) => <span className="tabular-nums">{c.id}</span> },
          { label: 'Art', cell: (c) => kindName[c.kind] },
          { label: 'Ort', cell: (c) => c.city },
          {
            label: 'Aktuelle Zuordnungen',
            right: true,
            cell: (c) => current.get(c.id)?.length ?? 0,
          },
          { label: 'Offene Rechnungen', right: true, cell: (c) => open.get(c.id)?.length ?? 0 },
        ]}
      />
    </>
  )
}

/** The fields of the master data, used by all variants. */
function MasterFields({ customer: c }: { customer?: Customer }) {
  const [kind, setKind] = useState(c?.kind ?? 'private')
  const text = (
    label: string,
    name: keyof Customer,
    hint?: string,
    required?: boolean,
    className?: string,
  ) => (
    <Field label={label} hint={hint} className={className}>
      {(id) => (
        <Input id={id} name={name} required={required} defaultValue={String(c?.[name] ?? '')} />
      )}
    </Field>
  )
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Art">
        {(id) => (
          <Select
            id={id}
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as Customer['kind'])}
          >
            <option value="private">Privatperson</option>
            <option value="business">Unternehmen</option>
          </Select>
        )}
      </Field>
      {text(kind === 'business' ? 'Firmenname' : 'Name', 'name', undefined, true)}
      {kind === 'business' && text('Ansprechperson (optional)', 'contact')}
      {text(
        'Straße und Hausnummer',
        'street',
        undefined,
        false,
        kind === 'business' ? '' : 'sm:col-span-2',
      )}
      {text('Postleitzahl', 'zip')}
      {text('Ort', 'city')}
      {text(
        'E-Mail-Adresse (optional)',
        'email',
        'Mit ihr erklären Sie, dass der Kunde Dokumente per E-Mail annimmt.',
      )}
      <Field label="Dokumentsprache" hint="Wirkt nur auf künftige Dokumente.">
        {(id) => (
          <Select id={id} name="language" defaultValue={c?.language}>
            <option value="de">Deutsch</option>
            <option value="en">Englisch</option>
          </Select>
        )}
      </Field>
      <Field label="Abrechnungsart für neue Zuordnungen">
        {(id) => (
          <Select id={id} name="defaultMode" defaultValue={c?.defaultMode}>
            <option value="invoiced">Rechnung</option>
            <option value="receiptOnly">Nur Ladebeleg</option>
          </Select>
        )}
      </Field>
      {text('Kundenreferenz (optional)', 'reference', 'Steht auf Rechnungen als „Ihr Zeichen“.')}
    </div>
  )
}
function MasterForm({
  customer,
  submit,
  onDone,
}: {
  customer?: Customer
  submit: string
  onDone: (id?: number) => void
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const data = Object.fromEntries(
          new FormData(event.currentTarget),
        ) as unknown as Partial<Customer>
        if (customer) {
          change(`Stammdaten von ${data.name} gespeichert.`, () => Object.assign(customer, data))
          onDone()
        } else {
          const id = Math.max(...db.customers.map((c) => c.id)) + 1
          change(`Kunde ${data.name} mit Nummer ${id} angelegt.`, () =>
            db.customers.push({ contact: '', archived: false, ...data, id } as Customer),
          )
          onDone(id)
        }
      }}
    >
      <MasterFields customer={customer} />
      <div className="mt-6 flex gap-2 border-t pt-4">
        <Button type="submit">{submit}</Button>
        <Button type="button" variant="outline" onClick={() => onDone()}>
          Abbrechen
        </Button>
      </div>
    </form>
  )
}
const masterFacts = (c: Customer): [string, React.ReactNode][] => [
  [
    'Anschrift',
    <>
      {c.street}
      <br />
      {c.zip} {c.city}
    </>,
  ],
  ...(c.kind === 'business' ? [['Ansprechperson', c.contact] as [string, React.ReactNode]] : []),
  ['E-Mail-Adresse', c.email || 'Keine, Dokumente nur zum Herunterladen'],
  ['Dokumentsprache', languageName[c.language]],
  ['Neue Zuordnungen', modeName[c.defaultMode]],
  ['Kundenreferenz', c.reference],
]

export function CustomerNew() {
  const navigate = useNavigate()
  return (
    <>
      <PageHeader back={['/customers', 'Kunden']} title="Neuer Kunde" />
      <Section title="Stammdaten" className="max-w-3xl">
        <MasterForm
          submit="Kunde anlegen"
          onDone={(id) => navigate(id ? `/customers/${id}` : '/customers')}
        />
      </Section>
    </>
  )
}

export function AssignDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState(0)
  const [mode, setMode] = useState<Mode>(customer.defaultMode)
  const navigate = useNavigate()
  const taken = new Set(db.assignments.filter((a) => !isEnded(a)).map((a) => a.authorizationId))
  const free = db.authorizations.filter((a) => !taken.has(a.id))
  const found = free.filter((a) =>
    `${a.label} ${a.token}`.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <FormDialog
      title="Autorisierung zuordnen"
      submit="Zuordnen"
      onClose={onClose}
      onSubmit={(data) => {
        const from = String(data.get('from'))
        let id = 0
        change(`${authorizationOf(chosen).label} ist ${customer.name} zugeordnet.`, () => {
          id = newAssignment({
            customerId: customer.id,
            authorizationId: chosen,
            from,
            to: '',
            mode,
            tariff: String(data.get('tariff') ?? ''),
            methods: mode === 'receiptOnly' ? [{ from, method: 'flat' }] : [],
            prices: [],
            vehicle: String(data.get('vehicle') ?? ''),
            employer: '',
            employerAddress: '',
          })
        })
        // What a receipt-only Assignment still needs is entered on its page.
        if (mode === 'receiptOnly') navigate(`/customers/${customer.id}/assignments/${id}`)
      }}
    >
      <div className="space-y-2">
        <SearchBox
          className="sm:w-full"
          value={search}
          onChange={setSearch}
          placeholder="Bezeichnung oder Kennung suchen"
        />
        <div className="max-h-48 divide-y overflow-y-auto rounded-md border border-input">
          {found.slice(0, 20).map((a) => (
            <label
              key={a.id}
              className={cn(
                'flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-accent',
                chosen === a.id && 'bg-soft',
              )}
            >
              <input
                type="radio"
                name="authorization"
                required
                checked={chosen === a.id}
                onChange={() => setChosen(a.id)}
              />
              <span className="font-medium">{a.label}</span>
              <span className="ml-auto font-mono text-xs text-muted-foreground">{a.token}</span>
            </label>
          ))}
          {found.length === 0 && (
            <p className="px-3 py-4 text-muted-foreground">
              Keine freie Autorisierung passt zur Suche.
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {found.length} freie Autorisierungen{found.length > 20 && ', die ersten 20 sind sichtbar'}
        </p>
      </div>
      <Field label="Gültig ab">
        {(id) => <Input id={id} name="from" type="date" required defaultValue={today} />}
      </Field>
      <Field label="Abrechnungsart" hint="Lässt sich später nicht mehr ändern.">
        {(id) => (
          <Select id={id} value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
            <option value="invoiced">Rechnung</option>
            <option value="receiptOnly">Nur Ladebeleg</option>
          </Select>
        )}
      </Field>
      {mode === 'invoiced' ? (
        <Field label="Tarif">
          {(id) => (
            <Select id={id} name="tariff">
              <option value="">Standardtarif ({defaultTariff})</option>
              {tariffs.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          )}
        </Field>
      ) : (
        <>
          <Hint>
            „Nur Ladebeleg“ ist für das Laden zu Hause gedacht: Der Haushalt bezahlt den Strom
            selbst. Kostenbasis und Arbeitgeber ergänzen Sie danach auf der Seite der Zuordnung.
          </Hint>
          <Field label="Fahrzeug" hint="Zum Beispiel das Kennzeichen.">
            {(id) => <Input id={id} name="vehicle" />}
          </Field>
        </>
      )}
    </FormDialog>
  )
}

function AssignmentsTable({
  customer,
  locked,
  paged = true,
}: {
  customer: Customer
  locked?: boolean
  paged?: boolean
}) {
  const { assignments } = useDb()
  const [adding, setAdding] = useState(false)
  const [ending, setEnding] = useState<Assignment>()
  const list = useListParams('z')
  const navigate = useNavigate()
  const search = list.get('search')
  const state = list.get('state')
  const all = assignments.filter((a) => a.customerId === customer.id)
  const rows = all
    .filter((a) => {
      const { label, token } = authorizationOf(a.authorizationId)
      return (
        `${label} ${token}`.toLowerCase().includes(search.toLowerCase()) &&
        (!state || (state === 'ended') === isEnded(a))
      )
    })
    .sort((a, b) => Number(isEnded(a)) - Number(isEnded(b)) || a.id - b.id)
  const many = all.length > 10
  return (
    <>
      <Table
        name="z"
        title="Zuordnungen"
        size={10}
        paged={paged}
        rows={rows}
        rowKey={(a) => a.id}
        href={(a) => `/customers/${customer.id}/assignments/${a.id}`}
        muted={isEnded}
        filtered={!!search || !!state}
        empty="Diesem Kunden ist noch keine Autorisierung zugeordnet."
        action={
          <Button size="sm" disabled={locked || customer.archived} onClick={() => setAdding(true)}>
            <Plus /> Autorisierung zuordnen
          </Button>
        }
        filters={
          many && (
            <>
              <SearchBox
                value={search}
                onChange={(value) => list.set({ search: value })}
                placeholder="Bezeichnung oder Kennung"
              />
              <Filter
                label="Status"
                value={state}
                onChange={(value) => list.set({ state: value })}
                options={[
                  ['', 'Alle'],
                  ['current', 'Aktuell und künftig'],
                  ['ended', 'Beendet'],
                ]}
              />
            </>
          )
        }
        columns={[
          { label: 'Autorisierung', cell: (a) => authorizationOf(a.authorizationId).label },
          {
            label: 'Kennung',
            cell: (a) => (
              <span className="font-mono text-xs">{authorizationOf(a.authorizationId).token}</span>
            ),
          },
          {
            label: 'Zeitraum',
            cell: (a) => (
              <>
                {fmt.period(a)} {isEnded(a) && <Badge>Beendet</Badge>}
              </>
            ),
          },
          { label: 'Abrechnungsart', cell: (a) => modeName[a.mode] },
          { label: 'Tarif oder Kostenbasis', cell: priceName },
        ]}
        menu={(a) => ({
          label: `Aktionen für ${authorizationOf(a.authorizationId).label}`,
          items: [
            {
              label: 'Öffnen',
              onSelect: () => navigate(`/customers/${customer.id}/assignments/${a.id}`),
            },
            {
              label: 'Zuordnung beenden …',
              onSelect: () => setEnding(a),
              disabled: locked
                ? 'Erst Bearbeitung abschließen'
                : isEnded(a)
                  ? 'Ist bereits beendet'
                  : undefined,
            },
          ],
        })}
      />
      {adding && <AssignDialog customer={customer} onClose={() => setAdding(false)} />}
      {ending && <EndDialog assignment={ending} onClose={() => setEnding(undefined)} />}
    </>
  )
}

export function EndDialog({
  assignment,
  onClose,
}: {
  assignment: Assignment
  onClose: () => void
}) {
  const { label } = authorizationOf(assignment.authorizationId)
  return (
    <FormDialog
      title={`Zuordnung von ${label} beenden`}
      submit="Zuordnung beenden"
      onClose={onClose}
      onSubmit={(data) =>
        change(`Zuordnung von ${label} endet am ${fmt.day(String(data.get('to')))}.`, () => {
          assignment.to = String(data.get('to'))
        })
      }
    >
      <Field
        label="Letzter Tag"
        hint="Frühestens der letzte Tag, der auf einem ausgestellten Dokument steht: 30.11.2026."
      >
        {(id) => (
          <Input
            id={id}
            name="to"
            type="date"
            required
            min={assignment.from > '2026-11-30' ? assignment.from : '2026-11-30'}
            defaultValue={today}
          />
        )}
      </Field>
      <p className="text-muted-foreground">
        Ladevorgänge nach diesem Tag sind nicht mehr zugeordnet. Ausgestellte Dokumente bleiben
        unverändert.
      </p>
    </FormDialog>
  )
}

const states: Record<Doc['state'], [string, 'neutral' | 'info' | 'good' | 'warn']> = {
  draft: ['Entwurf', 'info'],
  open: ['Offen', 'warn'],
  paid: ['Bezahlt', 'good'],
  cancelled: ['Storniert', 'neutral'],
  issued: ['Ausgestellt', 'good'],
}
export function DocumentsTable({
  customer,
  assignment,
  size = 10,
}: {
  customer: Customer
  assignment?: Assignment
  size?: number
}) {
  const { documents } = useDb()
  const list = useListParams('d')
  const kind = list.get('kind')
  const state = list.get('state')
  const rows = documents.filter(
    (d) =>
      (assignment ? d.assignmentId === assignment.id : d.customerId === customer.id) &&
      (!kind || d.kind === kind) &&
      (!state || d.state === state),
  )
  const columns: Column<Doc>[] = [
    { label: 'Nummer', cell: (d) => <span className="font-medium tabular-nums">{d.number}</span> },
    { label: 'Art', cell: (d) => (d.kind === 'invoice' ? 'Rechnung' : 'Ladebeleg') },
    { label: 'Zeitraum', cell: (d) => fmt.month(d.month) },
    { label: 'Ausgestellt am', cell: (d) => fmt.day(d.issuedOn) },
    { label: 'Status', cell: (d) => <Badge tone={states[d.state][1]}>{states[d.state][0]}</Badge> },
    { label: 'Betrag', right: true, cell: (d) => fmt.money(d.amount) },
  ]
  return (
    <Table
      name="d"
      title={assignment ? 'Ladebelege dieser Zuordnung' : 'Dokumente'}
      size={size}
      rows={rows}
      rowKey={(d) => `${d.number}${d.month}`}
      muted={(d) => d.state === 'cancelled'}
      filtered={!!kind || !!state}
      empty="Noch keine Dokumente."
      filters={
        !assignment && (
          <>
            <Filter
              label="Art"
              value={kind}
              onChange={(value) => list.set({ kind: value })}
              options={[
                ['', 'Alle'],
                ['invoice', 'Rechnungen'],
                ['receipt', 'Ladebelege'],
              ]}
            />
            <Filter
              label="Status"
              value={state}
              onChange={(value) => list.set({ state: value })}
              options={[
                ['', 'Alle'],
                ...Object.entries(states).map(([key, [name]]) => [key, name] as [string, string]),
              ]}
            />
          </>
        )
      }
      columns={columns}
    />
  )
}

function CustomerMenu({ customer, locked }: { customer: Customer; locked?: boolean }) {
  const [asking, setAsking] = useState(false)
  const issued = db.documents.some((d) => d.customerId === customer.id && d.state !== 'draft')
  const navigate = useNavigate()
  const verb = issued ? 'archivieren' : 'löschen'
  return (
    <>
      <RowMenu
        bordered
        label="Weitere Aktionen"
        items={[
          {
            label: 'Kundendaten exportieren',
            onSelect: () => change('Hier startet der Download der Kundendaten.', () => {}),
          },
          customer.archived
            ? {
                label: 'Kunde wiederherstellen',
                onSelect: () =>
                  change(`${customer.name} ist wiederhergestellt.`, () => {
                    customer.archived = false
                  }),
              }
            : {
                label: `Kunde ${verb} …`,
                danger: true,
                onSelect: () => setAsking(true),
                disabled: locked ? 'Erst Bearbeitung abschließen' : undefined,
              },
        ]}
      />
      {asking && (
        <FormDialog
          title={`Kunde ${verb}`}
          submit={`Kunde ${verb}`}
          danger
          onClose={() => setAsking(false)}
          onSubmit={() => {
            change(`${customer.name}: Kunde ${issued ? 'archiviert' : 'gelöscht'}.`, () => {
              if (issued) {
                customer.archived = true
                for (const a of db.assignments)
                  if (a.customerId === customer.id && !isEnded(a)) a.to = today
              } else {
                db.customers.splice(db.customers.indexOf(customer), 1)
                db.assignments = db.assignments.filter((a) => a.customerId !== customer.id)
              }
            })
            if (!issued) navigate('/customers')
          }}
        >
          {issued ? (
            <p>
              Soll <b>{customer.name}</b> archiviert werden? Alle Zuordnungen enden heute.
              Ausgestellte Dokumente bleiben erhalten, der Kunde lässt sich wiederherstellen.
            </p>
          ) : (
            <p>
              Soll <b>{customer.name}</b> endgültig gelöscht werden? Mit dem Kunden werden seine
              Zuordnungen gelöscht.
            </p>
          )}
        </FormDialog>
      )}
    </>
  )
}
const Sub = ({ customer: c }: { customer: Customer }) => (
  <>
    <span className="tabular-nums">Kundennummer {c.id}</span> · <span>{kindName[c.kind]}</span>{' '}
    {c.archived && <Badge tone="warn">Archiviert</Badge>}
  </>
)

/** A: everything on one page; master data switch to edit mode in place. */
function CustomerA({ customer }: { customer: Customer }) {
  const [editing, setEditing] = useState(false)
  return (
    <>
      <PageHeader
        back={['/customers', 'Kunden']}
        title={customer.name}
        sub={<Sub customer={customer} />}
      >
        <CustomerMenu customer={customer} locked={editing} />
      </PageHeader>
      <Section
        title="Stammdaten"
        editing={editing}
        action={
          !editing && (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil /> Bearbeiten
            </Button>
          )
        }
      >
        {editing ? (
          <MasterForm
            customer={customer}
            submit="Stammdaten speichern"
            onDone={() => setEditing(false)}
          />
        ) : (
          <Facts columns={3} items={masterFacts(customer)} />
        )}
      </Section>
      <AssignmentsTable customer={customer} locked={editing} />
      <DocumentsTable customer={customer} />
    </>
  )
}

/** B: key figures on top, one topic per tab. */
function CustomerB({ customer }: { customer: Customer }) {
  const { assignments, documents } = useDb()
  const list = useListParams('tab')
  const tab = list.get('name', 'assignments')
  const [editing, setEditing] = useState(false)
  const own = documents.filter((d) => d.customerId === customer.id)
  const open = own.filter((d) => d.state === 'open')
  const current = assignments.filter((a) => a.customerId === customer.id && isCurrent(a)).length
  const tabs = [
    ['assignments', 'Zuordnungen'],
    ['documents', 'Dokumente'],
    ['transactions', 'Ladevorgänge'],
    ['master', 'Stammdaten'],
  ]
  return (
    <>
      <PageHeader
        back={['/customers', 'Kunden']}
        title={customer.name}
        sub={<Sub customer={customer} />}
      >
        <CustomerMenu customer={customer} locked={editing} />
      </PageHeader>
      <dl className="mb-6 grid grid-cols-2 divide-x overflow-hidden rounded-lg border bg-background lg:grid-cols-4">
        {[
          ['Aktuelle Zuordnungen', current],
          ['Offene Rechnungen', open.length],
          ['Offener Betrag', fmt.money(open.reduce((sum, d) => sum + d.amount, 0))],
          ['Letztes Dokument', own[0] ? fmt.month(own[0].month) : '–'],
        ].map(([label, value]) => (
          <div key={label} className="px-5 py-3">
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <nav
        aria-label="Bereiche des Kunden"
        className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-400"
      >
        {tabs.map(([key = '', name]) => (
          <button
            key={key}
            type="button"
            aria-current={tab === key ? 'page' : undefined}
            disabled={editing}
            onClick={() => list.set({ name: key })}
            className={cn(
              '-mb-px whitespace-nowrap border-b-[3px] px-4 py-2 text-sm font-medium',
              tab === key
                ? 'border-primary text-primary'
                : 'border-transparent hover:border-slate-400',
              editing && tab !== key && 'text-muted-foreground',
            )}
          >
            {name}
          </button>
        ))}
      </nav>
      {tab === 'assignments' && <AssignmentsTable customer={customer} />}
      {tab === 'documents' && <DocumentsTable customer={customer} size={25} />}
      {tab === 'transactions' && <TransactionTable customer={customer} />}
      {tab === 'master' && (
        <Section
          title="Stammdaten"
          editing={editing}
          action={
            !editing && (
              <Button size="sm" onClick={() => setEditing(true)}>
                <Pencil /> Bearbeiten
              </Button>
            )
          }
        >
          {editing ? (
            <MasterForm
              customer={customer}
              submit="Stammdaten speichern"
              onDone={() => setEditing(false)}
            />
          ) : (
            <Facts items={masterFacts(customer)} />
          )}
        </Section>
      )}
    </>
  )
}

/** The Customer list that stays beside the Customer in variant C. */
export function Workspace({
  customer,
  children,
}: {
  customer: Customer
  children: React.ReactNode
}) {
  const { customers } = useDb()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(() =>
    Math.floor(customers.filter((c) => !c.archived).indexOf(customer) / 15),
  )
  const rows = customers.filter((c) => !c.archived && matches(c, search))
  const pages = Math.max(1, Math.ceil(rows.length / 15))
  const at = Math.min(Math.max(page, 0), pages - 1)
  return (
    <div className="gap-8 xl:grid xl:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="hidden xl:block" aria-label="Kundenliste">
        <div className="sticky top-8 overflow-hidden rounded-lg border border-slate-400/80 bg-background">
          <div className="border-b p-3">
            <div className="mb-2 flex items-center justify-between text-sm">
              <Link to="/customers" className="font-semibold text-primary hover:underline">
                Alle Kunden
              </Link>
              <span className="tabular-nums text-muted-foreground">{fmt.count(rows.length)}</span>
            </div>
            <SearchBox
              className="sm:w-full"
              value={search}
              onChange={(value) => {
                setSearch(value)
                setPage(0)
              }}
              placeholder="Name oder Nummer"
            />
          </div>
          <ul>
            {rows.slice(at * 15, at * 15 + 15).map((c) => (
              <li key={c.id} className="border-b last:border-b-0">
                <Link
                  to={`/customers/${c.id}`}
                  aria-current={c.id === customer.id ? 'page' : undefined}
                  className={cn(
                    'flex justify-between gap-2 border-l-4 px-3 py-2 text-sm',
                    c.id === customer.id
                      ? 'border-l-primary bg-soft font-semibold text-soft-foreground'
                      : 'border-l-transparent hover:bg-accent',
                  )}
                >
                  <span className="truncate">{c.name}</span>
                  <span className="text-xs tabular-nums leading-5 text-muted-foreground">
                    {c.id}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between border-t bg-muted px-2 py-1.5 text-xs">
            <Button size="sm" variant="ghost" disabled={at === 0} onClick={() => setPage(at - 1)}>
              Zurück
            </Button>
            <span className="tabular-nums">
              {at + 1} / {pages}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={at >= pages - 1}
              onClick={() => setPage(at + 1)}
            >
              Weiter
            </Button>
          </div>
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** C: the list stays beside the Customer; master data in a side column, edited on their own page. */
function CustomerC({ customer }: { customer: Customer }) {
  const navigate = useNavigate()
  return (
    <Workspace customer={customer}>
      <PageHeader title={customer.name} sub={<Sub customer={customer} />}>
        <Button variant="outline" onClick={() => navigate(`/customers/${customer.id}/edit`)}>
          <Pencil /> Stammdaten bearbeiten
        </Button>
        <CustomerMenu customer={customer} />
      </PageHeader>
      <div className="mb-8 rounded-lg border-l-4 border-l-primary bg-background px-5 py-4 shadow-sm">
        <Facts columns={3} items={masterFacts(customer)} />
      </div>
      <AssignmentsTable customer={customer} />
      <DocumentsTable customer={customer} />
    </Workspace>
  )
}

export function useCustomer() {
  useDb()
  return customerOf(Number(useParams().id))
}
export const Missing = () => (
  <PageHeader back={['/customers', 'Kunden']} title="Diesen Kunden gibt es nicht" />
)

export function CustomerPage() {
  const customer = useCustomer()
  const { variant } = useProto()
  if (!customer) return <Missing />
  const Page = { A: CustomerA, B: CustomerB, C: CustomerC, D: CustomerB }[variant]
  return <Page key={customer.id} customer={customer} />
}
export function CustomerEdit() {
  const customer = useCustomer()
  const navigate = useNavigate()
  if (!customer) return <Missing />
  return (
    <>
      <PageHeader
        back={[`/customers/${customer.id}`, customer.name]}
        title="Stammdaten bearbeiten"
        sub={<Sub customer={customer} />}
      />
      <Section className="max-w-3xl">
        <MasterForm
          customer={customer}
          submit="Stammdaten speichern"
          onDone={() => navigate(`/customers/${customer.id}`)}
        />
      </Section>
    </>
  )
}
