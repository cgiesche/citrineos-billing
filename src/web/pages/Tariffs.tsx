import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import type { PriceKind } from '../../shared/price-kind.ts'

/** The Tariffs with the prices in force today. */
export function Tariffs() {
  const { t } = useTranslation()
  const format = useFormat()
  const tariffs = useQuery(api.tariffs.list.queryOptions())
  const [adding, setAdding] = useState(false)

  return (
    <>
      <PageHeader title={t('nav.tariffs')}>
        <Button onClick={() => setAdding(true)}>
          <Plus /> {t('tariffs.new')}
        </Button>
      </PageHeader>
      <DataTable
        title={t('nav.tariffs')}
        intro={t('tariffs.intro')}
        query={tariffs}
        empty={t('tariffs.empty')}
        columns={[
          { label: t('tariffs.name') },
          { label: t('tariffs.priceKind') },
          { label: t('tariffs.status') },
          { label: t('tariffs.currentPrice'), align: 'right' },
          { label: t('tariffs.currentFlatFee'), align: 'right' },
        ]}
        rows={(tariffs.data ?? []).map((tariff) => ({
          key: tariff.id,
          muted: tariff.archived,
          cells: [
            <Link key="name" to={`/tariffs/${tariff.id}`} className="font-medium underline">
              {tariff.name}
            </Link>,
            t(`tariffs.priceKinds.${tariff.priceKind}`),
            tariff.isDefault ? t('tariffs.default') : tariff.archived ? t('tariffs.archived') : '',
            tariff.current ? format.price(tariff.current.energyPrice) : t('tariffs.noPrice'),
            tariff.current && tariff.current.flatFeeCents > 0
              ? format.money(tariff.current.flatFeeCents)
              : '–',
          ],
        }))}
      />
      {adding && <NewTariffDialog onClose={() => setAdding(false)} />}
    </>
  )
}

/** Creates a Tariff and leads to it, where its first price is entered. */
function NewTariffDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [priceKind, setPriceKind] = useState<PriceKind>('gross')
  const create = useMutation(
    api.tariffs.create.mutationOptions({
      onSuccess: (tariff) => navigate(`/tariffs/${tariff.id}`),
    }),
  )
  return (
    <FormDialog
      title={t('tariffs.new')}
      submitLabel={t('tariffs.create')}
      pending={create.isPending}
      error={create.error}
      onClose={onClose}
      onSubmit={() => create.mutate({ name, priceKind })}
    >
      <TariffNameField value={name} onChange={setName} />
      <Field label={t('tariffs.priceKind')} hint={t('tariffs.priceKindHint')}>
        {(id) => (
          <Select
            id={id}
            value={priceKind}
            onChange={(event) => setPriceKind(event.target.value === 'net' ? 'net' : 'gross')}
          >
            <option value="gross">{t('tariffs.priceKinds.gross')}</option>
            <option value="net">{t('tariffs.priceKinds.net')}</option>
          </Select>
        )}
      </Field>
    </FormDialog>
  )
}

/** The name of a Tariff, which is printed nowhere. */
export function TariffNameField({
  value,
  onChange,
}: {
  value: string
  onChange: (name: string) => void
}) {
  const { t } = useTranslation()
  return (
    <Field label={t('tariffs.name')} hint={t('tariffs.nameHint')}>
      {(id) => (
        <Input
          id={id}
          required
          maxLength={200}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  )
}
