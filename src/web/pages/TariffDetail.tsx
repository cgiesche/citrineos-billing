import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { centsAsInput, parseCents, useFormat } from '@/lib/format'
import { useCurrency } from '@/lib/jurisdiction'
import { useFailureText } from '@/lib/refusal'
import type { PriceKind } from '../../shared/price-kind.ts'
import { NotFound } from './NotFound.tsx'

type PriceVersion = {
  id: string
  validFrom: string
  energyPrice: string
  flatFeeCents: number
  locked: boolean
}

/** A Tariff: its name, its Price Versions, the default marker, archive and delete. */
export function TariffDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const failureText = useFailureText()
  const tariff = useQuery(api.tariffs.get.queryOptions({ id }, { retry: false }))
  const rename = useMutation(api.tariffs.rename.mutationOptions())
  const setDefault = useMutation(api.tariffs.setDefault.mutationOptions())
  const setArchived = useMutation(api.tariffs.setArchived.mutationOptions())
  const remove = useMutation(
    api.tariffs.delete.mutationOptions({ onSuccess: () => navigate('/tariffs') }),
  )

  const deletion = useDeletion()

  // Once deleted, the Tariff is gone before the browser has left this page.
  if (remove.isSuccess) return null
  if (tariff.isError) return <NotFound />
  if (!tariff.data) return <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
  const { data } = tariff
  const failure = setDefault.error ?? setArchived.error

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
      />

      <Card title={t('tariffs.rename')}>
        <NameForm
          key={data.name}
          initial={data.name}
          pending={rename.isPending}
          saved={rename.isSuccess}
          error={rename.error}
          onSubmit={(name) => rename.mutate({ id, name })}
        />
      </Card>

      <PriceVersions tariffId={id} priceKind={data.priceKind} versions={data.priceVersions} />

      <Card title={t('tariffs.manage')}>
        <div className="space-y-3 text-sm text-muted-foreground">
          {data.isDefault ? (
            <p>{t('tariffs.isDefaultHint')}</p>
          ) : (
            <>
              <p>{t('tariffs.makeDefaultHint')}</p>
              <p>{t('tariffs.archiveHint')}</p>
              <p>{data.onIssuedInvoice ? t('tariffs.usedHint') : t('tariffs.deleteHint')}</p>
            </>
          )}
        </div>
        {!data.isDefault && (
          <div className="mt-4 flex flex-wrap gap-3">
            {!data.archived && (
              <Button disabled={setDefault.isPending} onClick={() => setDefault.mutate({ id })}>
                {t('tariffs.makeDefault')}
              </Button>
            )}
            <Button
              variant="outline"
              disabled={setArchived.isPending}
              onClick={() => setArchived.mutate({ id, archived: !data.archived })}
            >
              {data.archived ? t('tariffs.restore') : t('tariffs.archive')}
            </Button>
            {!data.onIssuedInvoice && (
              <Button
                variant="outline"
                onClick={() =>
                  deletion.ask({
                    label: t('tariffs.delete'),
                    text: t('tariffs.deleteConfirm', { name: data.name }),
                    act: () => remove.mutateAsync({ id }),
                  })
                }
              >
                {t('tariffs.delete')}
              </Button>
            )}
          </div>
        )}
        {failure && (
          <div className="mt-3">
            <Notice tone="error">{failureText(failure)}</Notice>
          </div>
        )}
        {setDefault.data && setDefault.data.customersWithBothPriceKinds.length > 0 && (
          <div className="mt-3">
            <Notice tone="warning">
              {t('tariffs.defaultMakesBothPriceKinds', {
                customers: setDefault.data.customersWithBothPriceKinds
                  .map((customer) => `${customer.name} (${customer.customerNumber})`)
                  .join(', '),
              })}
            </Notice>
          </div>
        )}
      </Card>
      {deletion.dialog}
    </>
  )
}

function NameForm({
  initial,
  pending,
  saved,
  error,
  onSubmit,
}: {
  initial: string
  pending: boolean
  saved: boolean
  error: unknown
  onSubmit: (name: string) => void
}) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const [name, setName] = useState(initial)
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(name)
      }}
    >
      <Field label={t('tariffs.name')} hint={t('tariffs.nameHint')}>
        {(id) => (
          <Input
            id={id}
            required
            maxLength={200}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {t('common.save')}
        </Button>
        {saved && <span className="text-sm text-muted-foreground">{t('common.saved')}</span>}
      </div>
      {error ? (
        <div className="sm:col-span-2">
          <Notice tone="error">{failureText(error)}</Notice>
        </div>
      ) : null}
    </form>
  )
}

/** The Price Versions of a Tariff, and the form that adds one or changes an unlocked one. */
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
  const failureText = useFailureText()
  /** The Price Version being changed; none while the form adds one. */
  const [editing, setEditing] = useState<string>()
  const [validFrom, setValidFrom] = useState('')
  const [energyPrice, setEnergyPrice] = useState('')
  const [flatFee, setFlatFee] = useState('')
  const reset = () => {
    setEditing(undefined)
    setValidFrom('')
    setEnergyPrice('')
    setFlatFee('')
  }
  const create = useMutation(api.priceVersions.create.mutationOptions({ onSuccess: reset }))
  const update = useMutation(api.priceVersions.update.mutationOptions({ onSuccess: reset }))
  const remove = useMutation(api.priceVersions.delete.mutationOptions())
  const deletion = useDeletion()
  const failure = create.error ?? update.error

  const edit = (version: PriceVersion) => {
    setEditing(version.id)
    setValidFrom(version.validFrom)
    setEnergyPrice(String(Number(version.energyPrice)))
    setFlatFee(centsAsInput(version.flatFeeCents))
  }

  return (
    <>
      <DataTable
        title={t('tariffs.priceVersions')}
        intro={t('tariffs.priceHint')}
        empty={t('tariffs.noPriceVersions')}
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
            version.locked ? t('tariffs.locked') : '–',
          ],
          menu: version.locked
            ? undefined
            : {
                of: format.day(version.validFrom),
                items: [
                  { label: t('common.edit'), onSelect: () => edit(version) },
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
                        act: async () => {
                          await remove.mutateAsync({ id: version.id })
                          if (editing === version.id) reset()
                        },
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
      {deletion.dialog}

      <Card title={editing ? t('tariffs.editPriceVersion') : t('tariffs.add')}>
        <form
          className="grid gap-4 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault()
            const prices = {
              validFrom,
              // A German decimal comma is as welcome as a decimal point.
              energyPrice: energyPrice.trim().replace(',', '.'),
              // The pattern of the field has already refused anything else.
              flatFeeCents: parseCents(flatFee) ?? 0,
            }
            if (editing) update.mutate({ id: editing, ...prices })
            else create.mutate({ tariffId, ...prices })
          }}
        >
          <Field label={t('tariffs.validFrom')}>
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
          <div className="flex flex-wrap gap-3 sm:col-span-3">
            <Button type="submit" disabled={create.isPending || update.isPending}>
              {editing ? t('common.save') : t('tariffs.add')}
            </Button>
            {editing && (
              <Button type="button" variant="outline" onClick={reset}>
                {t('common.cancel')}
              </Button>
            )}
          </div>
          {failure && (
            <div className="sm:col-span-3">
              <Notice tone="error">{failureText(failure)}</Notice>
            </div>
          )}
        </form>
      </Card>
    </>
  )
}
