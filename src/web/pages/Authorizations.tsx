import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { api } from '@/lib/api'

/** Every synced Authorization with its Label and what holds for it today. */
export function Authorizations() {
  const { t } = useTranslation()
  const authorizations = useQuery(api.authorizations.list.queryOptions())

  return (
    <>
      <PageHeader title={t('nav.authorizations')} />
      <DataTable
        title={t('nav.authorizations')}
        intro={t('authorizations.intro')}
        query={authorizations}
        empty={t('authorizations.empty')}
        columns={[
          { label: t('authorizations.label') },
          { label: t('authorizations.token') },
          { label: t('authorizations.status') },
          { label: t('authorizations.current') },
        ]}
        rows={(authorizations.data ?? []).map((authorization) => ({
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
