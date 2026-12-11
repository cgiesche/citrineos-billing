import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Notice } from '@/components/Card'
import { PageTitle } from '@/components/PageTitle'
import { UnassignedList } from '@/components/UnassignedList'
import { api } from '@/lib/api'

/**
 * The tile on Transactions of an Archived Customer, shown only when there are
 * any (spec section 14.1): it links to where the Customer is restored or the
 * Transaction dismissed.
 */
function ArchivedCustomerTile() {
  const { t } = useTranslation()
  const transactions = useQuery(
    api.transactions.list.queryOptions({ condition: 'ofArchivedCustomer' }),
  )
  const count = transactions.data?.length ?? 0
  if (count === 0) return null
  return (
    <div className="mb-6">
      <Notice tone="warning">
        <p className="font-medium">{t('removal.tile', { count })}</p>
        <p>
          {t('removal.tileHint')}{' '}
          <Link
            to="/transactions?condition=ofArchivedCustomer"
            className="whitespace-nowrap font-medium underline"
          >
            {t('removal.tileLink')}
          </Link>
        </p>
      </Notice>
    </div>
  )
}

/**
 * The Overview. So far it holds the tile on Transactions of an Archived
 * Customer and the Unassigned list; the other count tiles follow.
 */
export function Overview() {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle>{t('nav.overview')}</PageTitle>
      <ArchivedCustomerTile />
      <UnassignedList />
    </>
  )
}
