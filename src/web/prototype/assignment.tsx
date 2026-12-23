// PROTOTYPE: the Assignment page that replaces the Cost Basis dialog.
import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { DocumentsTable, EndDialog, Missing, useCustomer, Workspace } from './customers.tsx'
import {
  type Assignment,
  authorizationOf,
  change,
  db,
  defaultTariff,
  fmt,
  isEnded,
  type Method,
  methodName,
  modeName,
  priceName,
  tariffs,
  today,
} from './data.ts'
import {
  Badge,
  Facts,
  FormDialog,
  Hint,
  PageHeader,
  RowMenu,
  Section,
  Table,
  useProto,
} from './ui.tsx'

type Open =
  | { kind: 'period' | 'tariff' | 'details' | 'method' | 'price' | 'end' | 'delete' }
  | { kind: 'remove'; what: string; act: () => void }

function Dialogs({
  a,
  open,
  close,
  onDeleted,
}: {
  a: Assignment
  open: Open
  close: () => void
  onDeleted: () => void
}) {
  const { label } = authorizationOf(a.authorizationId)
  const onlyFuture = (
    <p className="text-muted-foreground">
      Wirkt nur auf Ladevorgänge, die auf keinem ausgestellten Dokument stehen. Entwürfe werden neu
      berechnet.
    </p>
  )
  switch (open.kind) {
    case 'end':
      return <EndDialog assignment={a} onClose={close} />
    case 'period':
      return (
        <FormDialog
          title="Zeitraum ändern"
          submit="Zeitraum speichern"
          onClose={close}
          onSubmit={(d) =>
            change('Zeitraum gespeichert.', () => {
              a.from = String(d.get('from'))
              a.to = String(d.get('to'))
            })
          }
        >
          <Field label="Gültig ab">
            {(id) => <Input id={id} name="from" type="date" required defaultValue={a.from} />}
          </Field>
          <Field label="Gültig bis (optional)" hint="Leer bedeutet: läuft weiter.">
            {(id) => <Input id={id} name="to" type="date" defaultValue={a.to} />}
          </Field>
          {onlyFuture}
        </FormDialog>
      )
    case 'tariff':
      return (
        <FormDialog
          title="Tarif ändern"
          submit="Tarif speichern"
          onClose={close}
          onSubmit={(d) =>
            change(`Tarif von ${label} geändert.`, () => {
              a.tariff = String(d.get('tariff'))
            })
          }
        >
          <Field label="Tarif">
            {(id) => (
              <Select id={id} name="tariff" defaultValue={a.tariff}>
                <option value="">Standardtarif ({defaultTariff})</option>
                {tariffs.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            )}
          </Field>
          {onlyFuture}
        </FormDialog>
      )
    case 'details':
      return (
        <FormDialog
          title="Fahrzeug und Arbeitgeber"
          submit="Angaben speichern"
          onClose={close}
          onSubmit={(d) =>
            change('Fahrzeug und Arbeitgeber gespeichert.', () =>
              Object.assign(a, Object.fromEntries(d)),
            )
          }
        >
          <Field
            label="Fahrzeug"
            hint="Zum Beispiel das Kennzeichen. Ohne diese Angabe lässt sich kein Ladebeleg ausstellen."
          >
            {(id) => <Input id={id} name="vehicle" defaultValue={a.vehicle} />}
          </Field>
          <Field
            label="Arbeitgeber (optional)"
            hint="Mit Arbeitgeber geht der Ladebeleg vom Kunden an den Arbeitgeber."
          >
            {(id) => <Input id={id} name="employer" defaultValue={a.employer} />}
          </Field>
          <Field label="Anschrift des Arbeitgebers (optional)">
            {(id) => <Input id={id} name="employerAddress" defaultValue={a.employerAddress} />}
          </Field>
        </FormDialog>
      )
    case 'method':
      return (
        <FormDialog
          title="Kostenbasis ab einem Tag festlegen"
          submit="Kostenbasis speichern"
          onClose={close}
          onSubmit={(d) =>
            change('Kostenbasis gespeichert.', () => {
              const from = String(d.get('from'))
              a.methods = [
                ...a.methods.filter((m) => m.from !== from),
                { from, method: d.get('method') as Method },
              ].sort((x, y) => x.from.localeCompare(y.from))
            })
          }
        >
          <Field label="Gültig ab">
            {(id) => (
              <Input
                id={id}
                name="from"
                type="date"
                required
                min={a.from}
                defaultValue="2027-01-01"
              />
            )}
          </Field>
          <Field label="Kostenbasis">
            {(id) => (
              <Select id={id} name="method">
                {Object.entries(methodName).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Hint>
            Bei einem Wechsel innerhalb eines Jahres werden die Ladevorgänge ab diesem Tag anders
            bewertet als bisher.
          </Hint>
        </FormDialog>
      )
    case 'price':
      return (
        <FormDialog
          title="Strompreis des Haushalts hinzufügen"
          submit="Preis speichern"
          onClose={close}
          onSubmit={(d) =>
            change('Strompreis gespeichert.', () => {
              const from = String(d.get('from'))
              a.prices = [
                ...a.prices.filter((p) => p.from !== from),
                { from, price: Number(String(d.get('price')).replace(',', '.')) },
              ].sort((x, y) => x.from.localeCompare(y.from))
            })
          }
        >
          <Field label="Gültig ab">
            {(id) => (
              <Input id={id} name="from" type="date" required min={a.from} defaultValue={today} />
            )}
          </Field>
          <Field
            label="Preis je kWh in Euro"
            hint="Bis zu 4 Nachkommastellen, zum Beispiel 0,3289."
          >
            {(id) => (
              <Input
                id={id}
                name="price"
                required
                inputMode="decimal"
                pattern="\d+([.,]\d{1,4})?"
              />
            )}
          </Field>
        </FormDialog>
      )
    case 'delete':
      return (
        <FormDialog
          title="Zuordnung löschen"
          submit="Zuordnung löschen"
          danger
          onClose={close}
          onSubmit={() => {
            onDeleted()
            change(`Zuordnung von ${label} gelöscht.`, () => {
              db.assignments = db.assignments.filter((each) => each !== a)
            })
          }}
        >
          <p>
            Soll die Zuordnung von <b>{label}</b> gelöscht werden? Ihre Ladevorgänge sind danach
            nicht mehr zugeordnet.
          </p>
        </FormDialog>
      )
    case 'remove':
      return (
        <FormDialog
          title={`${open.what} entfernen`}
          submit="Entfernen"
          danger
          onClose={close}
          onSubmit={() => change(`${open.what} entfernt.`, open.act)}
        >
          <p>{open.what} wirklich entfernen? Entwürfe werden neu berechnet.</p>
        </FormDialog>
      )
  }
}

export function AssignmentPage() {
  const customer = useCustomer()
  const id = Number(useParams().assignmentId)
  const { variant } = useProto()
  const navigate = useNavigate()
  const [open, setOpen] = useState<Open>()
  const a = db.assignments.find((each) => each.id === id && each.customerId === customer?.id)
  if (!customer || !a) return <Missing />
  const { label, token } = authorizationOf(a.authorizationId)
  const receipt = a.mode === 'receiptOnly'
  const issued = db.documents.some(
    (d) =>
      d.customerId === customer.id &&
      d.issuedOn &&
      d.month >= a.from.slice(0, 7) &&
      (!a.to || d.month <= a.to.slice(0, 7)),
  )
  const edit = (kind: 'period' | 'tariff' | 'details') => (
    <Button variant="outline" size="sm" onClick={() => setOpen({ kind })}>
      <Pencil /> Ändern
    </Button>
  )
  const validity = (list: { from: string }[], from: string) => {
    const next = list.find((each) => each.from > from)
    return from > today ? (
      <Badge>Künftig</Badge>
    ) : next && next.from <= today ? (
      <Badge>Abgelaufen</Badge>
    ) : (
      <Badge tone="good">Gilt heute</Badge>
    )
  }

  const header = (
    <PageHeader
      back={[`/customers/${customer.id}`, customer.name]}
      title={label}
      sub={
        <>
          <span>
            Zuordnung · Kennung <span className="font-mono text-xs">{token}</span>
          </span>
          {isEnded(a) ? (
            <Badge>Beendet</Badge>
          ) : a.from > today ? (
            <Badge>Künftig</Badge>
          ) : (
            <Badge tone="good">Aktuell</Badge>
          )}
        </>
      }
    >
      <RowMenu
        bordered
        label="Weitere Aktionen"
        items={[
          {
            label: 'Zuordnung beenden …',
            onSelect: () => setOpen({ kind: 'end' }),
            disabled: isEnded(a) ? 'Ist bereits beendet' : undefined,
          },
          {
            label: 'Zuordnung löschen …',
            danger: true,
            onSelect: () => setOpen({ kind: 'delete' }),
            disabled: issued ? 'Steht auf ausgestellten Dokumenten' : undefined,
          },
        ]}
      />
    </PageHeader>
  )
  const period = (
    <Section title="Zeitraum und Abrechnung" action={edit('period')}>
      <Facts
        items={[
          ['Gültig ab', fmt.day(a.from)],
          ['Gültig bis', a.to ? fmt.day(a.to) : 'offen'],
          ['Abrechnungsart (unveränderlich)', modeName[a.mode]],
          ['Kunde', customer.name],
        ]}
      />
    </Section>
  )
  const price = !receipt && (
    <Section title="Tarif" action={edit('tariff')}>
      <Facts items={[['Gilt für diese Zuordnung', priceName(a)]]} />
    </Section>
  )
  const details = receipt && (
    <Section title="Fahrzeug und Arbeitgeber" action={edit('details')}>
      <Facts
        items={[
          ['Fahrzeug', a.vehicle],
          ['Arbeitgeber', a.employer],
          ['Anschrift des Arbeitgebers', a.employerAddress],
          [
            'Ladebeleg geht',
            a.employer ? 'vom Kunden an den Arbeitgeber' : 'vom Betreiber an den Kunden',
          ],
        ]}
      />
    </Section>
  )
  const needsPrice = a.methods.some((m) => m.method === 'household') && a.prices.length === 0
  const costs = receipt && (
    <>
      {needsPrice && (
        <Hint>
          Noch kein Strompreis des Haushalts. Ladevorgänge mit dieser Kostenbasis sind bis dahin
          nicht bepreisbar.
        </Hint>
      )}
      <Table
        name="m"
        title="Kostenbasis"
        paged={false}
        rows={a.methods}
        rowKey={(m) => m.from}
        empty="Noch keine Kostenbasis."
        action={
          <Button size="sm" variant="outline" onClick={() => setOpen({ kind: 'method' })}>
            <Plus /> Kostenbasis festlegen
          </Button>
        }
        columns={[
          { label: 'Gültig ab', cell: (m) => fmt.day(m.from) },
          { label: 'Kostenbasis', cell: (m) => methodName[m.method] },
          { label: 'Status', cell: (m) => validity(a.methods, m.from) },
        ]}
        menu={(m) => ({
          label: `Aktionen für ${fmt.day(m.from)}`,
          items: [
            {
              label: 'Entfernen …',
              danger: true,
              disabled: m === a.methods[0] ? 'Beginn der Zuordnung' : undefined,
              onSelect: () =>
                setOpen({
                  kind: 'remove',
                  what: `Kostenbasis ab ${fmt.day(m.from)}`,
                  act: () => {
                    a.methods = a.methods.filter((each) => each !== m)
                  },
                }),
            },
          ],
        })}
      />
      <Table
        name="p"
        title="Strompreise des Haushalts"
        paged={false}
        rows={a.prices}
        rowKey={(p) => p.from}
        empty="Noch kein Preis hinterlegt."
        action={
          <Button size="sm" variant="outline" onClick={() => setOpen({ kind: 'price' })}>
            <Plus /> Preis hinzufügen
          </Button>
        }
        columns={[
          { label: 'Gültig ab', cell: (p) => fmt.day(p.from) },
          { label: 'Status', cell: (p) => validity(a.prices, p.from) },
          { label: 'Preis je kWh', right: true, cell: (p) => fmt.price(p.price) },
        ]}
        menu={(p) => ({
          label: `Aktionen für ${fmt.day(p.from)}`,
          items: [
            {
              label: 'Entfernen …',
              danger: true,
              onSelect: () =>
                setOpen({
                  kind: 'remove',
                  what: `Preis ab ${fmt.day(p.from)}`,
                  act: () => {
                    a.prices = a.prices.filter((each) => each !== p)
                  },
                }),
            },
          ],
        })}
      />
    </>
  )
  const documents = receipt && <DocumentsTable customer={customer} assignment={a} />

  const body =
    variant === 'B' || variant === 'D' ? (
      // B: tables on the left, the settings of the Assignment in a column beside them.
      <div className="gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          {costs}
          {documents}
          {price}
        </div>
        <div>
          {period}
          {details}
        </div>
      </div>
    ) : (
      <>
        {period}
        {price}
        {details}
        {costs}
        {documents}
      </>
    )
  return (
    <>
      {variant === 'C' ? (
        <Workspace customer={customer}>
          {header}
          {body}
        </Workspace>
      ) : (
        <>
          {header}
          {body}
        </>
      )}
      {open && (
        <Dialogs
          a={a}
          open={open}
          close={() => setOpen(undefined)}
          onDeleted={() => navigate(`/customers/${customer.id}`)}
        />
      )}
    </>
  )
}
