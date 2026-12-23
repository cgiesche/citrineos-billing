import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { FilterButtons } from '@/components/FilterButtons'
import { PageHeader } from '@/components/PageHeader'
import { SearchField } from '@/components/SearchField'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useListAddress } from '@/lib/list-address'

/** The Customers, with a search by name or Customer Number. */
export function Customers() {
  const { t } = useTranslation()
  const list = useListAddress()
  const search = list.get('search')
  const archived = list.get('filter') === 'archived'
  const customers = useQuery(
    api.customers.list.queryOptions(
      { page: list.page, size: list.size, search, archived },
      // The table keeps its rows while the next page or search is under way.
      { placeholderData: keepPreviousData },
    ),
  )

  return (
    <>
      <PageHeader title={t('nav.customers')}>
        <Button asChild>
          <Link to="/customers/new">
            <Plus /> {t('customers.new')}
          </Link>
        </Button>
      </PageHeader>
      <DataTable
        title={t('nav.customers')}
        query={customers}
        pages={list.pagesOf(customers)}
        filters={
          <>
            <FilterButtons
              label={t('customers.filterLabel')}
              options={[
                { value: 'active', label: t('customers.filters.active') },
                { value: 'archived', label: t('customers.filters.archived') },
              ]}
              value={archived ? 'archived' : 'active'}
              onChange={(next) => list.set({ filter: next === 'active' ? '' : next })}
            />
            <SearchField
              placeholder={t('customers.search')}
              value={search}
              onChange={(next) => list.set({ search: next }, { replace: true })}
            />
          </>
        }
        narrowed={
          (search !== '' || archived) && {
            empty: search ? t('customers.noMatch') : t('customers.emptyArchived'),
            onReset: list.reset,
          }
        }
        empty={t('customers.empty')}
        columns={[
          { label: t('customers.customerNumber') },
          { label: t('customers.name') },
          { label: t('customers.kind') },
          { label: t('customers.city') },
        ]}
        rows={(customers.data?.rows ?? []).map((customer) => ({
          key: customer.id,
          cells: [
            customer.customerNumber,
            <Link key="name" to={`/customers/${customer.id}`} className="font-medium underline">
              {customer.name}
            </Link>,
            t(`customers.kinds.${customer.kind}`),
            customer.city || '–',
          ],
        }))}
      />
    </>
  )
}
