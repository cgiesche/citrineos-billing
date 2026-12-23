import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type ListQuery, NotLoaded } from '@/components/NotLoaded'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

/** As many as are shown at once; the search narrows down to the others. */
const shownAtOnce = 20

export type PickedAuthorization = {
  id: string
  label: string
  tokenValue: string
  firstTransactionDay: string | null
  current: { kind: 'assignment' | 'exemption'; customerName: string | null } | null
}

/**
 * Chooses an Authorization by a search over Label and token value: over those
 * free today, or on request over all, since one that is assigned today may
 * still be free for an earlier period.
 */
export function AuthorizationPicker({
  value,
  onChange,
}: {
  value: PickedAuthorization | undefined
  onChange: (authorization: PickedAuthorization) => void
}) {
  const { t } = useTranslation()
  const searchId = useId()
  const [search, setSearch] = useState('')
  const [all, setAll] = useState(false)
  const query = useQuery(api.authorizations.list.queryOptions())
  const wanted = search.trim().toLowerCase()
  const found = (query.data ?? []).filter(
    (authorization) =>
      (all || !authorization.current) &&
      [authorization.label, authorization.tokenValue].some((text) =>
        text.toLowerCase().includes(wanted),
      ),
  )
  // What is picked stays in view, whatever is searched for next.
  const others = found.filter(({ id }) => id !== value?.id).slice(0, shownAtOnce)
  const shown = value ? [value, ...others] : others
  const hidden = found.filter(({ id }) => !shown.some((each) => each.id === id)).length
  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="mb-1.5 text-sm font-medium">{t('assignments.authorization')}</legend>
      <label htmlFor={searchId} className="sr-only">
        {t('authorizations.search')}
      </label>
      <Input
        id={searchId}
        type="search"
        autoComplete="off"
        placeholder={t('authorizations.search')}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        // Enter searches here, it does not submit the form.
        onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
      />
      <div className="max-h-52 divide-y overflow-y-auto rounded-md border border-input">
        {!query.data ? (
          <NotLoaded query={query as ListQuery} />
        ) : shown.length === 0 ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">
            {query.data.length === 0
              ? t('assignments.noAuthorizations')
              : all
                ? t('authorizations.noMatch')
                : t('assignments.noFreeAuthorization')}
          </p>
        ) : (
          shown.map((authorization) => (
            <label
              key={authorization.id}
              className={cn(
                'flex cursor-pointer flex-wrap items-center gap-x-3 px-3 py-2 text-sm hover:bg-accent',
                value?.id === authorization.id && 'bg-accent',
              )}
            >
              <input
                type="radio"
                name="authorization"
                required
                checked={value?.id === authorization.id}
                onChange={() => onChange(authorization)}
              />
              <span className="font-medium">{authorization.label}</span>
              {authorization.label !== authorization.tokenValue && (
                <span className="text-muted-foreground">{authorization.tokenValue}</span>
              )}
              {authorization.current && (
                <span className="ml-auto text-xs text-muted-foreground">
                  {authorization.current.kind === 'exemption'
                    ? t('authorizations.exempt')
                    : t('authorizations.assignedTo', {
                        customer: authorization.current.customerName,
                      })}
                </span>
              )}
            </label>
          ))
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span role="status">{hidden > 0 && t('authorizations.moreFound', { count: hidden })}</span>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} />
          {t('assignments.alsoTaken')}
        </label>
      </div>
    </fieldset>
  )
}
