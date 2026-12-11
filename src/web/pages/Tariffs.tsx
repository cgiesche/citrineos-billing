import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { PageTitle } from '@/components/PageTitle'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'
import type { PriceKind } from '../../shared/price-kind.ts'

/** The Tariffs with the prices in force today, and the form that creates one. */
export function Tariffs() {
  const { t } = useTranslation()
  const format = useFormat()
  const navigate = useNavigate()
  const failureText = useFailureText()
  const tariffs = useQuery(api.tariffs.list.queryOptions())
  const [name, setName] = useState('')
  const [priceKind, setPriceKind] = useState<PriceKind>('gross')
  const create = useMutation(
    api.tariffs.create.mutationOptions({
      onSuccess: (tariff) => navigate(`/tariffs/${tariff.id}`),
    }),
  )

  return (
    <>
      <PageTitle>{t('nav.tariffs')}</PageTitle>
      <Card intro={t('tariffs.intro')}>
        <DataTable
          empty={tariffs.isPending ? t('app.loading') : t('tariffs.empty')}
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
              tariff.isDefault
                ? t('tariffs.default')
                : tariff.archived
                  ? t('tariffs.archived')
                  : '',
              tariff.current ? format.price(tariff.current.energyPrice) : t('tariffs.noPrice'),
              tariff.current && tariff.current.flatFeeCents > 0
                ? format.money(tariff.current.flatFeeCents)
                : '–',
            ],
          }))}
        />
      </Card>
      <Card title={t('tariffs.new')}>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            create.mutate({ name, priceKind })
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
          <div className="sm:col-span-2">
            <Button type="submit" disabled={create.isPending}>
              {t('tariffs.create')}
            </Button>
          </div>
          {create.isError && (
            <div className="sm:col-span-2">
              <Notice tone="error">{failureText(create.error)}</Notice>
            </div>
          )}
        </form>
      </Card>
    </>
  )
}
