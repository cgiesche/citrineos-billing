import { useTranslation } from 'react-i18next'
import type { Assignment } from '@/components/AssignmentActs'
import { Notice } from '@/components/Card'

/** Says what the Price Kinds of the current Assignments of a Customer mean for its Invoices. */
export function PriceKindNotices({
  bothPriceKinds,
  assignments,
}: {
  bothPriceKinds: boolean
  assignments: Assignment[]
}) {
  const { t } = useTranslation()
  /** The Assignments in force or to come that a net Tariff prices for a private Customer. */
  const netForPrivate = assignments
    .filter((assignment) => assignment.netTariffForPrivateCustomer && !assignment.ended)
    .map((assignment) => assignment.authorization.label)
  return (
    <>
      {netForPrivate.length > 0 && (
        <Notice tone="warning">
          {t('assignments.netTariffForPrivateCustomer', { labels: netForPrivate.join(', ') })}
        </Notice>
      )}
      {bothPriceKinds && <Notice tone="warning">{t('assignments.bothPriceKinds')}</Notice>}
    </>
  )
}
