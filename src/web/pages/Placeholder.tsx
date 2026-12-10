import { useTranslation } from 'react-i18next'
import { PageTitle } from '@/components/PageTitle'
import type { NavEntry } from '@/layout/navigation'

/** The page behind a navigation entry until its issue builds the real one. */
export function Placeholder({ entry }: { entry: NavEntry }) {
  const { t } = useTranslation()
  return (
    <>
      <PageTitle>{t(`nav.${entry.label}`)}</PageTitle>
      <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-background px-6 py-16 text-center text-sm text-muted-foreground">
        <entry.icon size={28} aria-hidden />
        {t('placeholder.body')}
      </div>
    </>
  )
}
