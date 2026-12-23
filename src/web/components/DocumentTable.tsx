import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { DocumentList } from '@/components/DocumentList'
import { FilterButtons } from '@/components/FilterButtons'
import { DayFilter, SearchField } from '@/components/SearchField'
import { api } from '@/lib/api'
import { useListAddress } from '@/lib/list-address'
import { documentFilters } from '../../shared/documents.ts'

/**
 * The documents page by page, narrowed by what the address names: all that are
 * issued, or those of one Customer with its Drafts.
 */
export function DocumentTable({
  title,
  empty,
  customerId,
}: {
  title: string
  empty: string
  customerId?: string
}) {
  const { t } = useTranslation()
  const list = useListAddress()
  const filter = documentFilters.find((each) => each === list.get('filter')) ?? 'all'
  const search = list.get('search')
  const [from, to] = [list.get('from'), list.get('to')]
  const documents = useQuery(
    api.documents.list.queryOptions(
      {
        page: list.page,
        size: list.size,
        filter,
        search,
        issuedFrom: from || undefined,
        issuedTo: to || undefined,
        customerId,
        drafts: customerId !== undefined,
      },
      { placeholderData: keepPreviousData },
    ),
  )
  return (
    <DocumentList
      title={title}
      query={documents}
      pages={list.pagesOf(documents)}
      ofCustomer={customerId !== undefined}
      filters={
        <>
          <FilterButtons
            label={t('documents.filterLabel')}
            options={documentFilters.map((each) => ({
              value: each,
              label: t(`documents.filters.${each}`),
            }))}
            value={filter}
            onChange={(next) => list.set({ filter: next === 'all' ? '' : next })}
          />
          <SearchField
            placeholder={customerId ? t('documents.searchNumber') : t('documents.search')}
            value={search}
            onChange={(next) => list.set({ search: next }, { replace: true })}
          />
          <DayFilter
            label={t('documents.issuedFrom')}
            value={from}
            max={to}
            onChange={(day) => list.set({ from: day }, { replace: true })}
          />
          <DayFilter
            label={t('documents.issuedTo')}
            value={to}
            min={from}
            onChange={(day) => list.set({ to: day }, { replace: true })}
          />
        </>
      }
      documents={documents.data?.rows ?? []}
      empty={empty}
      narrowed={
        (filter !== 'all' || search !== '' || from !== '' || to !== '') && {
          empty: t('documents.emptyFilter'),
          onReset: list.reset,
        }
      }
    />
  )
}
