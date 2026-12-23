import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SearchPicker, whilePicking } from '@/components/SearchPicker'
import { api } from '@/lib/api'
import { useDebounced } from '@/lib/debounced'
import type { BillingMode } from '../../shared/billing-mode.ts'

export type PickedCustomer = {
  id: string
  name: string
  customerNumber: number
  defaultBillingMode: BillingMode
}

/** Chooses a Customer by a search over name and Customer Number; an Archived Customer is not offered. */
export function CustomerPicker({
  value,
  onChange,
  className,
}: {
  value: PickedCustomer | undefined
  onChange: (customer: PickedCustomer) => void
  className?: string
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const wanted = useDebounced(search.trim())
  const query = useQuery(api.customers.list.queryOptions({ search: wanted }, whilePicking))
  return (
    <SearchPicker<PickedCustomer>
      label={t('assignments.customer')}
      searchLabel={t('customers.search')}
      search={search}
      onSearch={setSearch}
      query={query}
      value={value}
      onChange={onChange}
      empty={wanted ? t('customers.noMatch') : t('unassigned.noCustomers')}
      className={className}
      entry={({ name, customerNumber }) => (
        <>
          <span className="font-medium">{name}</span>
          <span className="text-muted-foreground">{customerNumber}</span>
        </>
      )}
    />
  )
}
