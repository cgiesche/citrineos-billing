import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { BookkeepingExport } from '@/components/BookkeepingExport'
import { DocumentList } from '@/components/DocumentList'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { type DocumentFilter, documentFilters } from '../../shared/documents.ts'

/**
 * The issued Invoices, Cancellation Invoices and Charging Receipts as one
 * table, narrowed by the filter the address names: a tile of the Overview
 * leads here with one.
 */
export function Documents() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const filter: DocumentFilter =
    documentFilters.find((each) => each === searchParams.get('filter')) ?? 'all'
  const documents = useQuery(
    api.documents.list.queryOptions({ filter }, { placeholderData: keepPreviousData }),
  )
  return (
    <>
      <PageHeader title={t('nav.documents')} />
      <DocumentList
        title={t('nav.documents')}
        query={documents}
        filters={
          // biome-ignore lint/a11y/useSemanticElements: a group of toggle buttons, not a form fieldset
          <div
            role="group"
            aria-label={t('documents.filterLabel')}
            className="flex flex-wrap gap-2"
          >
            {documentFilters.map((each) => (
              <Button
                key={each}
                type="button"
                size="sm"
                variant={each === filter ? 'default' : 'outline'}
                aria-pressed={each === filter}
                onClick={() => setSearchParams(each === 'all' ? {} : { filter: each })}
              >
                {t(`documents.filters.${each}`)}
              </Button>
            ))}
          </div>
        }
        documents={documents.data ?? []}
        empty={t('documents.empty')}
        narrowed={
          filter !== 'all' && {
            empty: t('documents.emptyFilter'),
            onReset: () => setSearchParams({}),
          }
        }
      />
      <BookkeepingExport />
    </>
  )
}
