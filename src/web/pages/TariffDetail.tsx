import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { ConfirmDialog, DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu } from '@/components/RowMenu'
import { TariffNameField } from '@/components/TariffNameField'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { ValidityState } from '@/components/ValidityState'
import { api } from '@/lib/api'
import { centsAsInput, parseCents, useFormat } from '@/lib/format'
import { useCurrency } from '@/lib/jurisdiction'
import type { PriceKind } from '../../shared/price-kind.ts'
import { isGone, PageNotLoaded } from './PageNotLoaded.tsx'

type PriceVersion = {
  id: string
  validFrom: string
  energyPrice: string
  flatFeeCents: number
  locked: boolean
}

/** A Tariff: its Price Versions, and in the menu the acts on the Tariff as a whole. */
export function TariffDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const tariff = useQuery(api.tariffs.get.queryOptions({ id }, { retry: false }))
  const [open, setOpen] = useState<'rename' | 'makeDefault' | 'archive' | 'restore'>()
  const close = () => setOpen(undefined)
  const setDefault = useMutation(api.tariffs.setDefault.mutationOptions({ onSuccess: close }))
  const setArchived = useMutation(api.tariffs.setArchived.mutationOptions({ onSuccess: close }))
  const remove = useMutation(
    api.tariffs.delete.mutationOptions({ onSuccess: () => navigate('/tariffs') }),
  )
  const deletion = useDeletion()

  // Once deleted, the Tariff is gone before the browser has left this page.
  if (remove.isSuccess) return null
  if (!tariff.data || isGone(tariff)) return <PageNotLoaded query={tariff} />
  const { data } = tariff
  const archiving = data.archived ? 'restore' : 'archive'
  const twoInvoices = setDefault.data?.customersWithBothPriceKinds ?? []

  return (
    <>
      <PageHeader
        title={data.name}
        back={{ to: '/tariffs', label: t('nav.tariffs') }}
        details={
          <>
            {t('tariffs.priceKind')}: {t(`tariffs.priceKinds.${data.priceKind}`)}
            {(data.isDefault || data.archived) &&
              ` · ${data.isDefault ? t('tariffs.default') : t('tariffs.archived')}`}
          </>
        }
      >
        <RowMenu
          inHeader
          of={data.name}
          items={[
            { label: t('tariffs.rename'), onSelect: () => setOpen('rename') },
            {
              label: t('tariffs.makeDefault'),
              refused: data.isDefault
                ? t('tariffs.isDefault')
                : data.archived && t('refusals.tariffArchived'),
              onSelect: () => {
                setDefault.reset()
                setOpen('makeDefault')
              },
            },
            {
              label: t(`tariffs.${archiving}`),
              refused: data.isDefault && t('refusals.tariffIsDefault'),
              onSelect: () => {
                setArchived.reset()
                setOpen(archiving)
              },
            },
            {
              label: t('tariffs.delete'),
              destructive: true,
              refused: data.isDefault
                ? t('refusals.tariffIsDefault')
                : data.onIssuedInvoice && t('refusals.tariffOnIssuedInvoice'),
              onSelect: () =>
                deletion.ask({
                  label: t('tariffs.delete'),
                  text: t('tariffs.deleteConfirm', { name: data.name }),
                  act: () => remove.mutateAsync({ id }),
                }),
            },
          ]}
        />
      </PageHeader>
      {twoInvoices.length > 0 && (
        <div className="mb-6">
          <Notice tone="warning">
            {t('tariffs.defaultMakesBothPriceKinds', {
              customers: twoInvoices
                .map((customer) => `${customer.name} (${customer.customerNumber})`)
                .join(', '),
            })}
          </Notice>
        </div>
      )}

      <PriceVersions tariffId={id} priceKind={data.priceKind} versions={data.priceVersions} />

      {open === 'rename' && <RenameDialog tariff={data} onClose={close} />}
      {open === 'makeDefault' && (
        <ConfirmDialog
          title={t('tariffs.makeDefault')}
          submitLabel={t('tariffs.makeDefault')}
          pending={setDefault.isPending}
          error={setDefault.error}
          onClose={close}
          onConfirm={() => setDefault.mutate({ id })}
        >
          <DialogText>{t('tariffs.makeDefaultConfirm', { name: data.name })}</DialogText>
          <DialogText>{t('tariffs.makeDefaultHint')}</DialogText>
        </ConfirmDialog>
      )}
      {/* It keeps to what it was opened for while the act changes the Tariff. */}
      {(open === 'archive' || open === 'restore') && (
        <ConfirmDialog
          title={t(`tariffs.${open}`)}
          submitLabel={t(`tariffs.${open}`)}
          pending={setArchived.isPending}
          error={setArchived.error}
          onClose={close}
          onConfirm={() => setArchived.mutate({ id, archived: open === 'archive' })}
        >
          <DialogText>{t(`tariffs.${open}Hint`)}</DialogText>
        </ConfirmDialog>
      )}
      {deletion.dialog}
    </>
  )
}

function RenameDialog({
  tariff,
  onClose,
}: {
  tariff: { id: string; name: string }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(tariff.name)
  const rename = useMutation(api.tariffs.rename.mutationOptions({ onSuccess: onClose }))
  return (
    <FormDialog
      title={t('tariffs.rename')}
      submitLabel={t('tariffs.saveName')}
      pending={rename.isPending}
      error={rename.error}
      onClose={onClose}
      onSubmit={() => rename.mutate({ id: tariff.id, name })}
    >
      <TariffNameField value={name} onChange={setName} />
    </FormDialog>
  )
}

/** The Price Versions of a Tariff; one that priced a line of an issued Invoice is locked. */
function PriceVersions({
  tariffId,
  priceKind,
  versions,
}: {
  tariffId: string
  priceKind: PriceKind
  versions: PriceVersion[]
}) {
  const { t } = useTranslation()
  /** The labels of the prices state the Price Kind of the Tariff. */
  const kind = t(`tariffs.priceKindWords.${priceKind}`)
  const currency = useCurrency()
  const format = useFormat()
  const [adding, setAdding] = useState(false)
  const [changing, setChanging] = useState<PriceVersion>()
  const remove = useMutation(api.priceVersions.delete.mutationOptions())
  const deletion = useDeletion()

  return (
    <>
      <DataTable
        title={t('tariffs.priceVersions')}
        intro={t('tariffs.priceHint')}
        empty={t('tariffs.noPriceVersions')}
        action={
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus /> {t('tariffs.add')}
          </Button>
        }
        columns={[
          { label: t('tariffs.validFrom') },
          { label: t('tariffs.energyPrice', { kind, currency }), align: 'right' },
          { label: t('tariffs.flatFee', { kind, currency }), align: 'right' },
          { label: t('tariffs.status') },
        ]}
        rows={versions.map((version) => ({
          key: version.id,
          cells: [
            format.day(version.validFrom),
            format.price(version.energyPrice),
            version.flatFeeCents > 0 ? format.money(version.flatFeeCents) : t('tariffs.noFlatFee'),
            <span key="status">
              <ValidityState of={version} among={versions} />
              {version.locked && ` · ${t('tariffs.locked')}`}
            </span>,
          ],
          menu: version.locked
            ? undefined
            : {
                of: format.day(version.validFrom),
                items: [
                  { label: t('common.edit'), onSelect: () => setChanging(version) },
                  {
                    label: t('common.delete'),
                    destructive: true,
                    onSelect: () =>
                      deletion.ask({
                        label: t('tariffs.deletePriceVersion'),
                        text: t('tariffs.deletePriceVersionConfirm', {
                          price: format.price(version.energyPrice),
                          day: format.day(version.validFrom),
                        }),
                        act: () => remove.mutateAsync({ id: version.id }),
                      }),
                  },
                ],
              },
        }))}
        footer={
          versions.some((version) => version.locked) && (
            <p className="text-xs text-muted-foreground">{t('tariffs.lockedHint')}</p>
          )
        }
      />
      {(adding || changing) && (
        <PriceVersionDialog
          tariffId={tariffId}
          kind={kind}
          version={changing}
          onClose={() => {
            setAdding(false)
            setChanging(undefined)
          }}
        />
      )}
      {deletion.dialog}
    </>
  )
}

/** Adds a Price Version, or changes one that is not locked. */
function PriceVersionDialog({
  tariffId,
  kind,
  version,
  onClose,
}: {
  tariffId: string
  /** The Price Kind of the Tariff, as the labels state it. */
  kind: string
  version?: PriceVersion
  onClose: () => void
}) {
  const { t } = useTranslation()
  const currency = useCurrency()
  const [validFrom, setValidFrom] = useState(version?.validFrom ?? '')
  const [energyPrice, setEnergyPrice] = useState(version ? String(Number(version.energyPrice)) : '')
  const [flatFee, setFlatFee] = useState(version ? centsAsInput(version.flatFeeCents) : '')
  const create = useMutation(api.priceVersions.create.mutationOptions({ onSuccess: onClose }))
  const update = useMutation(api.priceVersions.update.mutationOptions({ onSuccess: onClose }))
  const save = version ? update : create
  return (
    <FormDialog
      title={version ? t('tariffs.editPriceVersion') : t('tariffs.add')}
      submitLabel={t('tariffs.savePriceVersion')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => {
        const prices = {
          validFrom,
          // A German decimal comma is as welcome as a decimal point.
          energyPrice: energyPrice.trim().replace(',', '.'),
          // The pattern of the field has already refused anything else.
          flatFeeCents: parseCents(flatFee) ?? 0,
        }
        if (version) update.mutate({ id: version.id, ...prices })
        else create.mutate({ tariffId, ...prices })
      }}
    >
      <Field label={t('tariffs.validFrom')} className="sm:col-span-2">
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            value={validFrom}
            onChange={(event) => setValidFrom(event.target.value)}
          />
        )}
      </Field>
      <Field
        label={t('tariffs.energyPrice', { kind, currency })}
        hint={t('tariffs.energyPriceHint')}
      >
        {(id) => (
          <Input
            id={id}
            required
            inputMode="decimal"
            pattern="\d{1,6}([.,]\d{1,4})?"
            value={energyPrice}
            onChange={(event) => setEnergyPrice(event.target.value)}
          />
        )}
      </Field>
      <Field label={t('tariffs.flatFee', { kind, currency })} hint={t('tariffs.flatFeeHint')}>
        {(id) => (
          <Input
            id={id}
            inputMode="decimal"
            pattern="\d{1,6}([.,]\d{1,2})?"
            value={flatFee}
            onChange={(event) => setFlatFee(event.target.value)}
          />
        )}
      </Field>
    </FormDialog>
  )
}
