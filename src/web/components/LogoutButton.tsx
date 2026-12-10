import { LogOut } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

/** Logout is a form post: the server ends the session and redirects on. */
export function LogoutButton({ label }: { label?: string }) {
  const { t } = useTranslation()
  return (
    <form method="post" action="/auth/logout">
      {label ? (
        <Button type="submit">{label}</Button>
      ) : (
        <Button type="submit" variant="ghost" size="icon" title={t('session.logout')}>
          <LogOut />
          <span className="sr-only">{t('session.logout')}</span>
        </Button>
      )}
    </form>
  )
}
