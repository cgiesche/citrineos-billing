import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'

/** The Customers, with a search by name or Customer Number. */
export function Customers() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const searching = search.trim() !== ''
  const [archived, setArchived] = useState(false)
  const customers = useQuery(
    api.customers.list.queryOptions(searching ? { search, archived } : { archived }, {
      // The table keeps its rows while the next search is under way.
      placeholderData: keepPreviousData,
    }),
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
        filters={
          <>
            <Field label={t('common.search')} className="w-full max-w-sm">
              {(id) => (
                <Input
                  id={id}
                  type="search"
                  placeholder={t('customers.search')}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              )}
            </Field>
            <label className="flex items-center gap-2 py-2 text-sm">
              <input
                type="checkbox"
                checked={archived}
                onChange={(event) => setArchived(event.target.checked)}
              />
              {t('customers.showArchived')}
            </label>
          </>
        }
        narrowed={
          (searching || archived) && {
            empty: searching ? t('customers.noMatch') : t('customers.emptyArchived'),
            onReset: () => {
              setSearch('')
              setArchived(false)
            },
          }
        }
        empty={t('customers.empty')}
        columns={[
          { label: t('customers.customerNumber') },
          { label: t('customers.name') },
          { label: t('customers.kind') },
          { label: t('customers.city') },
        ]}
        rows={(customers.data ?? []).map((customer) => ({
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
