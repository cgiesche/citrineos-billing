import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { PageTitle } from '@/components/PageTitle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'

/** The default Tariff and its Price Versions. */
export function Tariffs() {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const tariff = useQuery(api.tariffs.default.queryOptions())
  const [validFrom, setValidFrom] = useState('')
  const [energyPrice, setEnergyPrice] = useState('')
  const create = useMutation(
    api.priceVersions.create.mutationOptions({
      onSuccess() {
        setValidFrom('')
        setEnergyPrice('')
      },
    }),
  )
  const remove = useMutation(api.priceVersions.delete.mutationOptions())

  return (
    <>
      <PageTitle>{t('nav.tariffs')}</PageTitle>
      <Card title={t('tariffs.defaultTariff')} intro={t('tariffs.intro')}>
        <DataTable
          empty={tariff.isPending ? t('app.loading') : t('tariffs.empty')}
          columns={[
            { label: t('tariffs.validFrom') },
            { label: t('tariffs.energyPrice'), align: 'right' },
            { label: '' },
          ]}
          rows={(tariff.data?.priceVersions ?? []).map((version) => ({
            key: version.id,
            cells: [
              format.day(version.validFrom),
              format.price(version.energyPrice),
              <Button
                key="delete"
                variant="outline"
                size="sm"
                disabled={remove.isPending}
                onClick={() => remove.mutate({ id: version.id })}
              >
                {t('common.delete')}
              </Button>,
            ],
          }))}
        />
        {remove.isError && (
          <div className="mt-3">
            <Notice tone="error">{failureText(remove.error)}</Notice>
          </div>
        )}
        <p className="mt-4 text-xs text-muted-foreground">{t('tariffs.priceHint')}</p>

        <h3 className="mb-3 mt-6 text-sm font-semibold">{t('tariffs.add')}</h3>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            // A German decimal comma is as welcome as a decimal point.
            create.mutate({ validFrom, energyPrice: energyPrice.trim().replace(',', '.') })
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
          <Field label={t('tariffs.energyPrice')} hint={t('tariffs.energyPriceHint')}>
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
          <div className="sm:col-span-2">
            <Button type="submit" disabled={create.isPending}>
              {t('tariffs.add')}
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
