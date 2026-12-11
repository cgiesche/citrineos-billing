import { useTranslation } from 'react-i18next'
import { PageTitle } from '@/components/PageTitle'
import { UnassignedList } from '@/components/UnassignedList'

/** The Overview. So far it holds the Unassigned list; the count tiles follow. */
export function Overview() {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle>{t('nav.overview')}</PageTitle>
      <UnassignedList />
    </>
  )
}
