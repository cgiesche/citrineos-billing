import { useTranslation } from 'react-i18next'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { LogoutButton } from '@/components/LogoutButton'
import { Button } from '@/components/ui/button'

/** A page outside the application shell: it needs no session and calls no API. */
function Standalone({
  title,
  body,
  children,
}: {
  title: string
  body: string
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-muted/40 p-6">
      <main className="w-full max-w-md rounded-lg border bg-background p-8">
        <div className="mb-6 text-sm font-bold tracking-tight">{t('app.name')}</div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mb-6 mt-2 text-sm text-muted-foreground">{body}</p>
        {children}
      </main>
      <LanguageSwitch />
    </div>
  )
}

/** Shown to an account whose ID token lacks the access claim. */
export function NoAccess() {
  const { t } = useTranslation()
  return (
    <Standalone title={t('noAccess.title')} body={t('noAccess.body')}>
      <LogoutButton label={t('noAccess.action')} />
    </Standalone>
  )
}

export function LoginFailed() {
  const { t } = useTranslation()
  return (
    <Standalone title={t('loginFailed.title')} body={t('loginFailed.body')}>
      <Button asChild>
        <a href="/auth/login">{t('loginFailed.action')}</a>
      </Button>
    </Standalone>
  )
}
