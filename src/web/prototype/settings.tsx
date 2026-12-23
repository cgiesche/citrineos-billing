// PROTOTYPE: Settings, split into six sub-pages, reached in three ways.
import { ChevronRight, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, useParams } from 'react-router'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { change, db, fmt, today, useDb } from './data.ts'
import { Badge, Facts, FormDialog, Hint, PageHeader, Section, Table, useProto } from './ui.tsx'

const numberOf = (r: (typeof db.ranges)[number]) =>
  `${r.prefix}-2026-${String(r.next).padStart(r.digits, '0')}`
const editButton = (onClick: () => void, text = 'Bearbeiten') => (
  <Button size="sm" variant="outline" onClick={onClick}>
    <Pencil /> {text}
  </Button>
)

type Item = [key: string, label: string, hint?: string, long?: boolean]
/** A section that is read first and switches as a whole to one form. */
function EditableSection({
  title,
  intro,
  submit,
  data,
  groups,
}: {
  title: string
  intro?: string
  submit: string
  data: Record<string, string>
  groups: [string, Item[]][]
}) {
  const [editing, setEditing] = useState(false)
  const body = groups.map(([name, items], index) => (
    <div key={name} className={cn(index > 0 && 'mt-6 border-t pt-5')}>
      {name && <h3 className="mb-3 text-sm font-semibold">{name}</h3>}
      {editing ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map(([key, label, hint, long]) => (
            <Field key={key} label={label} hint={hint}>
              {(id) =>
                long ? (
                  <Textarea id={id} name={key} defaultValue={data[key]} />
                ) : (
                  <Input id={id} name={key} defaultValue={data[key]} />
                )
              }
            </Field>
          ))}
        </div>
      ) : (
        <Facts
          items={items.map(([key, label]) => [
            label.replace(' (optional)', ''),
            <span key={key} className="whitespace-pre-line">
              {data[key] || '–'}
            </span>,
          ])}
        />
      )}
    </div>
  ))
  return (
    <Section
      title={title}
      intro={intro}
      editing={editing}
      action={!editing && editButton(() => setEditing(true))}
    >
      {editing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const values = Object.fromEntries(new FormData(event.currentTarget))
            change(`${title} gespeichert.`, () => Object.assign(data, values))
            setEditing(false)
          }}
        >
          {body}
          <div className="mt-6 flex gap-2 border-t pt-4">
            <Button type="submit">{submit}</Button>
            <Button type="button" variant="outline" onClick={() => setEditing(false)}>
              Abbrechen
            </Button>
          </div>
        </form>
      ) : (
        body
      )}
    </Section>
  )
}

function Company() {
  const { company, logo } = useDb()
  const [removing, setRemoving] = useState(false)
  return (
    <>
      <EditableSection
        title="Firmendaten"
        intro="Diese Angaben stehen auf jedem Dokument. Änderungen wirken nur auf künftige Dokumente."
        submit="Firmendaten speichern"
        data={company}
        groups={[
          [
            'Name und Anschrift',
            [
              ['name', 'Firmenname'],
              ['line2', 'Zweite Namenszeile (optional)'],
              ['street', 'Straße und Hausnummer'],
              ['zip', 'Postleitzahl'],
              ['city', 'Ort'],
            ],
          ],
          [
            'Steuer und Kontakt',
            [
              ['vatId', 'Umsatzsteuer-Identifikationsnummer'],
              ['taxNumber', 'Steuernummer'],
              ['email', 'E-Mail (optional)'],
              ['phone', 'Telefon (optional)'],
              ['website', 'Website (optional)'],
            ],
          ],
          [
            'Bank und Zahlung',
            [
              ['holder', 'Kontoinhaber', 'Leer lassen, wenn der Firmenname der Kontoinhaber ist.'],
              ['iban', 'IBAN'],
              ['bic', 'BIC (optional)'],
              ['bank', 'Name der Bank (optional)'],
              ['termDays', 'Zahlungsziel in Tagen', '0 bedeutet: sofort fällig.'],
            ],
          ],
          [
            'Fußtext der Dokumente',
            [
              ['footerDe', 'Deutsche Dokumente', undefined, true],
              ['footerEn', 'Englische Dokumente', undefined, true],
            ],
          ],
        ]}
      />
      <Section
        title="Logo"
        action={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                change('Hier öffnet sich die Dateiauswahl.', () => {
                  db.logo = true
                })
              }
            >
              {logo ? 'Ersetzen' : 'Hochladen'}
            </Button>
            {logo && (
              <Button
                size="sm"
                variant="outline"
                className="text-destructive"
                onClick={() => setRemoving(true)}
              >
                Entfernen
              </Button>
            )}
          </div>
        }
      >
        {logo ? (
          <div className="inline-block rounded border bg-white px-6 py-4 text-lg font-bold">
            Muster Ladestrom
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Es ist kein Logo hinterlegt.</p>
        )}
      </Section>
      {removing && (
        <FormDialog
          title="Logo entfernen"
          submit="Logo entfernen"
          danger
          onClose={() => setRemoving(false)}
          onSubmit={() =>
            change('Logo entfernt.', () => {
              db.logo = false
            })
          }
        >
          <p>Künftige Dokumente erscheinen dann ohne Logo.</p>
        </FormDialog>
      )}
    </>
  )
}

const shipped: [string, string, string, string][] = [
  ['Umsatzsteuersatz', '19 %', '2021-01-01', '§ 12 Abs. 1 UStG'],
  ['Strompreispauschale 2026', '0,34 € je kWh', '2026-01-01', 'BMF-Schreiben vom 11.11.2025'],
  ['Aufbewahrungsfrist Rechnungen', '8 Jahre', '2025-01-01', '–'],
  ['Aufbewahrungsfrist Ladebelege', '6 Jahre', '2025-01-01', '–'],
]
function Tax() {
  const { regimes, overrides } = useDb()
  const [open, setOpen] = useState<'regime' | 'override' | { value: string; from: string }>()
  const current = regimes.findLast((r) => r.from <= today)
  const rows = [
    ...shipped.map(([value, amount, from, source]) => ({
      value,
      amount,
      from,
      source,
      own: false,
    })),
    ...overrides.map((o) => ({ ...o, source: o.reason, own: true })),
  ].sort((a, b) => a.value.localeCompare(b.value) || a.from.localeCompare(b.from))
  return (
    <>
      <Table
        name="r"
        title="Besteuerungsart"
        paged={false}
        rows={regimes}
        rowKey={(r) => r.from}
        empty=""
        action={editButton(() => setOpen('regime'), 'Besteuerungsart wechseln')}
        columns={[
          { label: 'Gilt ab', cell: (r) => (r.from ? fmt.day(r.from) : 'von Anfang an') },
          { label: 'Besteuerungsart', cell: (r) => r.name },
          {
            label: 'Status',
            cell: (r) =>
              r === current ? (
                <Badge tone="good">Gilt heute</Badge>
              ) : r.from > today ? (
                <Badge>Künftig</Badge>
              ) : (
                <Badge>Abgelaufen</Badge>
              ),
          },
        ]}
      />
      <Table
        name="v"
        title="Referenzwerte und Überschreibungen"
        paged={false}
        rows={rows}
        rowKey={(r) => r.value + r.from + r.own}
        empty=""
        action={
          <Button size="sm" variant="outline" onClick={() => setOpen('override')}>
            <Plus /> Überschreibung anlegen
          </Button>
        }
        columns={[
          { label: 'Wert', cell: (r) => <span className="font-medium">{r.value}</span> },
          { label: 'Gilt ab', cell: (r) => fmt.day(r.from) },
          {
            label: 'Herkunft',
            cell: (r) =>
              r.own ? <Badge tone="warn">Überschreibung</Badge> : <Badge>Ausgeliefert</Badge>,
          },
          { label: 'Quelle oder Grund', cell: (r) => r.source },
          { label: 'Betrag', right: true, cell: (r) => r.amount },
        ]}
        menu={(r) => ({
          label: `Aktionen für ${r.value}`,
          items: [
            {
              label: 'Überschreibung entfernen …',
              danger: true,
              disabled: r.own ? undefined : 'Ausgelieferte Werte bleiben immer erhalten',
              onSelect: () => setOpen({ value: r.value, from: r.from }),
            },
          ],
        })}
      />
      {open === 'regime' && (
        <FormDialog
          title="Besteuerungsart wechseln"
          submit="Besteuerungsart festlegen"
          onClose={() => setOpen(undefined)}
          onSubmit={(d) =>
            change('Besteuerungsart festgelegt.', () => {
              const from = String(d.get('from'))
              db.regimes = [
                ...db.regimes.filter((r) => r.from !== from),
                { from, name: String(d.get('name')), user: '' },
              ].sort((a, b) => a.from.localeCompare(b.from))
            })
          }
        >
          <Field label="Besteuerungsart">
            {(id) => (
              <Select id={id} name="name">
                <option>Kleinunternehmer (§ 19 UStG)</option>
                <option>Regelbesteuerung</option>
              </Select>
            )}
          </Field>
          <Field label="Gilt ab">
            {(id) => <Input id={id} name="from" type="date" required defaultValue="2027-01-01" />}
          </Field>
          <Hint>
            Eingegebene Preise bleiben unverändert. Soll sich ein Preis ändern, legen Sie im Tarif
            einen neuen Preis ab diesem Tag an.
          </Hint>
        </FormDialog>
      )}
      {open === 'override' && (
        <FormDialog
          title="Überschreibung anlegen"
          submit="Überschreibung anlegen"
          onClose={() => setOpen(undefined)}
          onSubmit={(d) =>
            change('Überschreibung angelegt.', () =>
              db.overrides.push(Object.fromEntries(d) as never),
            )
          }
        >
          <Field label="Referenzwert">
            {(id) => (
              <Select id={id} name="value">
                {shipped.map(([name]) => (
                  <option key={name}>{name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Gilt ab">
            {(id) => <Input id={id} name="from" type="date" required defaultValue="2027-01-01" />}
          </Field>
          <Field label="Neuer Wert">{(id) => <Input id={id} name="amount" required />}</Field>
          <Field label="Grund">{(id) => <Input id={id} name="reason" required />}</Field>
        </FormDialog>
      )}
      {typeof open === 'object' && (
        <FormDialog
          title="Überschreibung entfernen"
          submit="Überschreibung entfernen"
          danger
          onClose={() => setOpen(undefined)}
          onSubmit={() =>
            change('Überschreibung entfernt.', () => {
              db.overrides = db.overrides.filter(
                (o) => o.value !== open.value || o.from !== open.from,
              )
            })
          }
        >
          <p>
            Danach gilt für <b>{open.value}</b> wieder der ausgelieferte Wert. Entwürfe werden neu
            berechnet.
          </p>
        </FormDialog>
      )}
    </>
  )
}

function Numbering() {
  const { ranges } = useDb()
  const [open, setOpen] = useState<(typeof ranges)[number]>()
  return (
    <>
      <Table
        name="n"
        title="Nummernkreise"
        paged={false}
        rows={ranges}
        rowKey={(r) => r.id}
        empty=""
        columns={[
          { label: 'Dokumente', cell: (r) => <span className="font-medium">{r.name}</span> },
          { label: 'Präfix', cell: (r) => r.prefix },
          { label: 'Stellen', right: true, cell: (r) => r.digits },
          {
            label: 'Nächste Nummer',
            cell: (r) => <span className="font-semibold tabular-nums">{numberOf(r)}</span>,
          },
          {
            label: 'Bearbeiten',
            cell: (r) => (
              <Button size="sm" variant="outline" onClick={() => setOpen(r)}>
                Ändern
              </Button>
            ),
          },
        ]}
      />
      {open && (
        <FormDialog
          title={`Nummernkreis: ${open.name}`}
          submit="Nummernkreis speichern"
          onClose={() => setOpen(undefined)}
          onSubmit={(d) =>
            change('Nummernkreis gespeichert.', () =>
              Object.assign(open, {
                prefix: String(d.get('prefix')),
                digits: Number(d.get('digits')),
              }),
            )
          }
        >
          <Field label="Präfix">
            {(id) => <Input id={id} name="prefix" required defaultValue={open.prefix} />}
          </Field>
          <Field label="Stellen des Zählers">
            {(id) => (
              <Input
                id={id}
                name="digits"
                type="number"
                min={1}
                max={8}
                required
                defaultValue={open.digits}
              />
            )}
          </Field>
          <p className="text-muted-foreground">Gilt nur für künftige Nummern.</p>
        </FormDialog>
      )}
    </>
  )
}

const Email = () => (
  <>
    <EditableSection
      title="E-Mail-Versand"
      submit="E-Mail-Einstellungen speichern"
      data={useDb().mail}
      groups={[
        [
          '',
          [
            [
              'replyTo',
              'Antwortadresse (optional)',
              'Leer: Antworten gehen an die Absenderadresse.',
            ],
            ['bcc', 'BCC-Adresse (optional)', 'Erhält eine Blindkopie jeder ausgehenden E-Mail.'],
            ['signatureDe', 'Signatur für deutsche E-Mails', undefined, true],
            ['signatureEn', 'Signatur für englische E-Mails', undefined, true],
          ],
        ],
      ]}
    />
    <Section
      title="Versand prüfen"
      action={
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            change('Hier ginge eine Test-E-Mail an Sie. Der Prototyp versendet nichts.', () => {})
          }
        >
          Test-E-Mail senden
        </Button>
      }
    >
      <p className="text-sm">
        Sendet eine E-Mail an Ihre eigene Adresse und zeigt die Antwort des Mailservers.
      </p>
    </Section>
  </>
)

function Retention() {
  const { horizon, purge } = useDb()
  const [open, setOpen] = useState<'horizon' | 'purge'>()
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set())
  const toggle = (id: number) =>
    setSelected((old) => {
      const next = new Set(old)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <>
      <Section
        title="Aufbewahrungshorizont"
        action={editButton(() => setOpen('horizon'), 'Ändern')}
      >
        <Facts items={[['Ladevorgänge ohne Dokument', `${horizon} Jahre nach Jahresende`]]} />
      </Section>
      <Table
        name="l"
        title="Löschliste"
        rows={purge}
        rowKey={(p) => p.id}
        empty="Nichts hat seine Aufbewahrungsfrist überschritten."
        action={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setSelected(
                  selected.size === purge.length ? new Set() : new Set(purge.map((p) => p.id)),
                )
              }
            >
              {selected.size === purge.length && purge.length
                ? 'Keine auswählen'
                : `Alle ${purge.length} auswählen`}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!selected.size}
              onClick={() => setOpen('purge')}
            >
              Auswahl löschen ({selected.size})
            </Button>
          </div>
        }
        columns={[
          {
            label: 'Auswahl',
            cell: (p) => (
              <input
                type="checkbox"
                className="size-4 accent-primary"
                aria-label={`Ladevorgang vom ${fmt.day(p.start)} auswählen`}
                checked={selected.has(p.id)}
                onChange={() => toggle(p.id)}
              />
            ),
          },
          { label: 'Beginn', cell: (p) => fmt.day(p.start) },
          { label: 'Ladestation', cell: (p) => p.station },
          { label: 'Zustand', cell: (p) => p.reason },
        ]}
      />
      {open === 'horizon' && (
        <FormDialog
          title="Aufbewahrungshorizont ändern"
          submit="Horizont speichern"
          onClose={() => setOpen(undefined)}
          onSubmit={(d) =>
            change('Aufbewahrungshorizont gespeichert.', () => {
              db.horizon = String(d.get('years'))
            })
          }
        >
          <Field
            label="Jahre nach Jahresende"
            hint="Höchstens 6 Jahre, die kürzeste Aufbewahrungsfrist."
          >
            {(id) => (
              <Input
                id={id}
                name="years"
                type="number"
                min={0}
                max={6}
                required
                defaultValue={horizon}
              />
            )}
          </Field>
        </FormDialog>
      )}
      {open === 'purge' && (
        <FormDialog
          title="Endgültig löschen"
          submit={`${selected.size} Ladevorgänge löschen`}
          danger
          onClose={() => setOpen(undefined)}
          onSubmit={() => {
            change(`${selected.size} Ladevorgänge gelöscht.`, () => {
              db.purge = db.purge.filter((p) => !selected.has(p.id))
            })
            setSelected(new Set())
          }}
        >
          <p>Sie löschen {selected.size} Ladevorgänge. Das kann nicht rückgängig gemacht werden.</p>
          <Field label="Zur Bestätigung „löschen“ eingeben">
            {(id) => <Input id={id} required pattern="löschen" autoComplete="off" />}
          </Field>
        </FormDialog>
      )}
    </>
  )
}
const UsersPage = () => (
  <Table
    name="u"
    title="Benutzer"
    paged={false}
    rows={useDb().users}
    rowKey={(u) => u.email}
    empty=""
    columns={[
      { label: 'Name', cell: (u) => <span className="font-medium">{u.name}</span> },
      { label: 'E-Mail', cell: (u) => u.email },
      { label: 'Erste Anmeldung', cell: (u) => fmt.day(u.first) },
      { label: 'Letzte Anmeldung', cell: (u) => fmt.day(u.last) },
    ]}
  />
)

type Page = { path: string; name: string; summary: () => string; Content: () => React.ReactNode }
const first: Page = {
  path: 'company',
  name: 'Firma',
  summary: () => `${db.company.name}, Zahlungsziel ${db.company.termDays} Tage`,
  Content: Company,
}
const pages: Page[] = [
  first,
  {
    path: 'tax',
    name: 'Steuern und Werte',
    summary: () =>
      `${db.regimes.findLast((r) => r.from <= today)?.name}, ${db.overrides.length || 'keine'} Überschreibungen`,
    Content: Tax,
  },
  {
    path: 'numbering',
    name: 'Nummernkreise',
    summary: () => `Nächste Nummern: ${db.ranges.map(numberOf).join(', ')}`,
    Content: Numbering,
  },
  {
    path: 'email',
    name: 'E-Mail',
    summary: () => `Antworten an ${db.mail.replyTo || 'die Absenderadresse'}`,
    Content: Email,
  },
  {
    path: 'retention',
    name: 'Aufbewahrung',
    summary: () => `${db.horizon} Jahre, ${db.purge.length} Einträge auf der Löschliste`,
    Content: Retention,
  },
  {
    path: 'users',
    name: 'Benutzer',
    summary: () => `${db.users.length} Benutzer`,
    Content: UsersPage,
  },
]

export function SettingsPage() {
  useDb()
  const { variant } = useProto()
  const { page } = useParams()
  const chosen = pages.find((each) => each.path === page)
  const shown = chosen ?? first

  // C: an overview that shows the current values; each topic is a page of its own.
  if (variant === 'C') {
    if (chosen)
      return (
        <div className="mx-auto max-w-5xl">
          <PageHeader back={['/settings', 'Einstellungen']} title={chosen.name} />
          <chosen.Content key={chosen.path} />
        </div>
      )
    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader title="Einstellungen" />
        <ul className="divide-y overflow-hidden rounded-lg border border-slate-400/80 bg-background shadow-sm">
          {pages.map((each) => (
            <li key={each.path}>
              <Link
                to={`/settings/${each.path}`}
                className="flex items-center gap-4 px-5 py-4 hover:bg-soft/60"
              >
                <span className="min-w-0 flex-1 gap-4 sm:flex">
                  <span className="block w-48 shrink-0 font-semibold text-primary">
                    {each.name}
                  </span>
                  <span className="block text-sm">{each.summary()}</span>
                </span>
                <ChevronRight size={18} className="text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    )
  }
  const links = (className: (active: boolean) => string) =>
    pages.map((each) => (
      <NavLink key={each.path} to={`/settings/${each.path}`} className={className(each === shown)}>
        {each.name}
      </NavLink>
    ))
  return (
    <>
      <PageHeader title="Einstellungen" />
      {variant === 'A' || variant === 'D' ? (
        <div className="gap-8 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)]">
          <nav
            aria-label="Bereiche der Einstellungen"
            className="mb-6 flex flex-wrap gap-1 self-start lg:sticky lg:top-8 lg:flex-col"
          >
            {links((active) =>
              cn(
                'rounded-md border-l-4 px-3 py-2 text-sm font-medium',
                active
                  ? 'border-l-primary bg-background text-primary shadow-sm'
                  : 'border-l-transparent hover:bg-background',
              ),
            )}
          </nav>
          <div className="min-w-0">
            <shown.Content key={shown.path} />
          </div>
        </div>
      ) : (
        <>
          <nav
            aria-label="Bereiche der Einstellungen"
            className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-400"
          >
            {links((active) =>
              cn(
                '-mb-px whitespace-nowrap border-b-[3px] px-4 py-2 text-sm font-medium',
                active
                  ? 'border-primary text-primary'
                  : 'border-transparent hover:border-slate-400',
              ),
            )}
          </nav>
          <shown.Content key={shown.path} />
        </>
      )}
    </>
  )
}
