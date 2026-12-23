import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { FilterButtons } from '@/components/FilterButtons'
import { PageHeader } from '@/components/PageHeader'
import { SearchField } from '@/components/SearchField'
import { api } from '@/lib/api'
import { useListAddress } from '@/lib/list-address'
import { authorizationFilters } from '../../shared/authorizations.ts'

/** The synced Authorizations, each with its Label and what holds for it today. */
export function Authorizations() {
  const { t } = useTranslation()
  const list = useListAddress()
  const search = list.get('search')
  const filter = authorizationFilters.find((each) => each === list.get('filter'))
  const authorizations = useQuery(
    api.authorizations.list.queryOptions(
      { page: list.page, size: list.size, search, filter },
      { placeholderData: keepPreviousData },
    ),
  )

  return (
    <>
      <PageHeader title={t('nav.authorizations')} />
      <DataTable
        title={t('nav.authorizations')}
        intro={t('authorizations.intro')}
        query={authorizations}
        pages={list.pagesOf(authorizations)}
        filters={
          <>
            <FilterButtons
              label={t('authorizations.filterLabel')}
              options={(['all', ...authorizationFilters] as const).map((each) => ({
                value: each,
                label: t(`authorizations.filters.${each}`),
              }))}
              value={filter ?? 'all'}
              onChange={(next) => list.set({ filter: next === 'all' ? '' : next })}
            />
            <SearchField
              placeholder={t('authorizations.search')}
              value={search}
              onChange={(next) => list.set({ search: next }, { replace: true })}
            />
          </>
        }
        narrowed={
          (search !== '' || filter !== undefined) && {
            empty: t('authorizations.noMatch'),
            onReset: list.reset,
          }
        }
        empty={t('authorizations.empty')}
        columns={[
          { label: t('authorizations.label') },
          { label: t('authorizations.token') },
          { label: t('authorizations.status') },
          { label: t('authorizations.current') },
        ]}
        rows={(authorizations.data?.rows ?? []).map((authorization) => ({
          key: authorization.id,
          cells: [
            <Link
              key="label"
              to={`/authorizations/${authorization.id}`}
              className="font-medium underline"
            >
              {authorization.label}
            </Link>,
            authorization.tokenValue,
            authorization.status ?? '–',
            <CurrentEntry key="current" entry={authorization.current} />,
          ],
        }))}
      />
    </>
  )
}

/** The Assignment or Exemption that covers today. */
function CurrentEntry({
  entry,
}: {
  entry: {
    kind: 'assignment' | 'exemption'
    customerId: string | null
    customerName: string | null
  } | null
}) {
  const { t } = useTranslation()
  if (!entry) return <span className="text-muted-foreground">{t('authorizations.neither')}</span>
  if (entry.kind === 'exemption') return t('authorizations.exempt')
  return (
    <Link to={`/customers/${entry.customerId}`} className="underline">
      {t('authorizations.assignedTo', { customer: entry.customerName ?? '' })}
    </Link>
  )
}
