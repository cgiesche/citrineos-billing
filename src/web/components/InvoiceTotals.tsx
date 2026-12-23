import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useFormat } from '@/lib/format'
import type { PriceKind as TariffPriceKind } from '../../shared/price-kind.ts'

/** The Price Kind of an Invoice; none under a Tax Regime without VAT. */
export type PriceKind = TariffPriceKind | null

type Totals = {
  grossCents: number
  netCents: number
  vatBreakdown: {
    rateBasisPoints: number
    grossCents: number
    vatCents: number
    netCents: number
  }[]
}

/**
 * The headers of the money columns: under a Tax Regime with VAT they state
 * the Price Kind, as on the Invoice.
 */
export function priceLabels(t: TFunction, priceKind: PriceKind) {
  if (priceKind === null)
    return {
      unitPrice: t('invoices.unitPriceWithoutVat'),
      flatFee: t('invoices.flatFeeWithoutVat'),
      amount: t('invoices.amountWithoutVat'),
    }
  return priceKind === 'net'
    ? {
        unitPrice: t('invoices.unitPriceNet'),
        flatFee: t('invoices.flatFeeNet'),
        amount: t('invoices.amountNet'),
      }
    : {
        unitPrice: t('invoices.unitPrice'),
        flatFee: t('invoices.flatFee'),
        amount: t('invoices.amount'),
      }
}

/**
 * The totals as on the Invoice, in the order of derivation: with gross prices
 * the total, the VAT it includes and the net amount; with net prices the net
 * sum, the VAT added and the total. Without VAT there is one total.
 */
export function InvoiceTotals({ totals, priceKind }: { totals: Totals; priceKind: PriceKind }) {
  const { t } = useTranslation()
  const format = useFormat()
  const blocks = totals.vatBreakdown
  const several = blocks.length > 1
  const total = (
    <>
      <dt className="font-semibold">
        {priceKind === null ? t('invoices.totalWithoutVat') : t('invoices.total')}
      </dt>
      <dd className="text-right font-semibold">{format.money(totals.grossCents)}</dd>
    </>
  )
  return (
    <dl className="ml-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm tabular-nums">
      {priceKind === 'net' ? (
        <>
          <dt>{t('invoices.netSum')}</dt>
          <dd className="text-right">{format.money(totals.netCents)}</dd>
          {blocks.map((block) => {
            const rate = format.rate(block.rateBasisPoints)
            return (
              <div key={block.rateBasisPoints} className="contents">
                {several && (
                  <>
                    <dt>{t('invoices.netSumAtRate', { rate })}</dt>
                    <dd className="text-right">{format.money(block.netCents)}</dd>
                  </>
                )}
                <dt>{t('invoices.addedVat', { rate })}</dt>
                <dd className="text-right">{format.money(block.vatCents)}</dd>
              </div>
            )
          })}
          {total}
        </>
      ) : (
        <>
          {total}
          {priceKind === 'gross' &&
            blocks.map((block) => {
              // As on the Invoice: with two VAT rates each has a block of its own.
              const rate = format.rate(block.rateBasisPoints)
              return (
                <div key={block.rateBasisPoints} className="contents">
                  {several && (
                    <>
                      <dt>{t('invoices.grossAtRate', { rate })}</dt>
                      <dd className="text-right">{format.money(block.grossCents)}</dd>
                    </>
                  )}
                  <dt>{t('invoices.includedVat', { rate })}</dt>
                  <dd className="text-right">{format.money(block.vatCents)}</dd>
                  <dt>{several ? t('invoices.netAtRate', { rate }) : t('invoices.net')}</dt>
                  <dd className="text-right">{format.money(block.netCents)}</dd>
                </div>
              )
            })}
        </>
      )}
    </dl>
  )
}
