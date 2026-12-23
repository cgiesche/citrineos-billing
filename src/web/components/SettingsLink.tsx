import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

/** Leads from what blocks an Issue to the page of the settings where the Operator fills it in. */
export function SettingsLink({ blocker }: { blocker: string }) {
  const { t } = useTranslation()
  return (
    <Link
      to={blocker === 'referenceValueMissing' ? '/settings/tax' : '/settings/company'}
      className="underline"
    >
      {t('nav.settings')}
    </Link>
  )
}
