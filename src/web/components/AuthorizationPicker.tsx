import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SearchPicker, whilePicking } from '@/components/SearchPicker'
import { api } from '@/lib/api'
import { useDebounced } from '@/lib/debounced'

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
  ofAny = false,
}: {
  /** Offers every one from the start, where it does not matter which are free. */
  ofAny?: boolean
  value: PickedAuthorization | undefined
  onChange: (authorization: PickedAuthorization) => void
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [all, setAll] = useState(ofAny)
  const wanted = useDebounced(search.trim())
  const query = useQuery(
    api.authorizations.list.queryOptions(
      { search: wanted, filter: all ? undefined : 'neither' },
      whilePicking,
    ),
  )
  return (
    <SearchPicker<PickedAuthorization>
      label={t('assignments.authorization')}
      searchLabel={t('authorizations.search')}
      search={search}
      onSearch={setSearch}
      query={query}
      value={value}
      onChange={onChange}
      empty={
        !all
          ? t('assignments.noFreeAuthorization')
          : wanted
            ? t('authorizations.noMatch')
            : t('assignments.noAuthorizations')
      }
      className="sm:col-span-2"
      entry={({ label, tokenValue, current }) => (
        <>
          <span className="font-medium">{label}</span>
          {label !== tokenValue && <span className="text-muted-foreground">{tokenValue}</span>}
          {current && (
            <span className="ml-auto text-xs text-muted-foreground">
              {current.kind === 'exemption'
                ? t('authorizations.exempt')
                : t('authorizations.assignedTo', { customer: current.customerName })}
            </span>
          )}
        </>
      )}
    >
      {!ofAny && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} />
          {t('assignments.alsoTaken')}
        </label>
      )}
    </SearchPicker>
  )
}
