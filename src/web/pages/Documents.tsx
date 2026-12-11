import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { BookkeepingExport } from '@/components/BookkeepingExport'
import { Card } from '@/components/Card'
import { DocumentList } from '@/components/DocumentList'
import { PageTitle } from '@/components/PageTitle'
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
      <PageTitle>{t('nav.documents')}</PageTitle>
      <Card>
        {/* biome-ignore lint/a11y/useSemanticElements: a group of toggle buttons, not a form fieldset */}
        <div
          role="group"
          aria-label={t('documents.filterLabel')}
          className="mb-4 flex flex-wrap gap-2"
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
        <DocumentList
          documents={documents.data ?? []}
          empty={
            documents.isPending
              ? t('app.loading')
              : filter === 'all'
                ? t('documents.empty')
                : t('documents.emptyFilter')
          }
        />
      </Card>
      <BookkeepingExport />
    </>
  )
}
