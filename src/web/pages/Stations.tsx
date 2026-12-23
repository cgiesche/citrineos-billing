import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/Badge'
import { Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'
import { type MeteringStatement, meteringStatements } from '../../shared/metering-statement.ts'

/**
 * The Stations CitrineOS knows, read-only but for the Metering Statement,
 * which is the Operator's own declaration. A Station still "not stated" is
 * marked.
 */
export function Stations() {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const stations = useQuery(api.stations.list.queryOptions())
  const setMeteringStatement = useMutation(api.stations.setMeteringStatement.mutationOptions())

  return (
    <>
      <PageHeader title={t('nav.stations')} />
      <DataTable
        title={t('nav.stations')}
        intro={t('stations.intro')}
        query={stations}
        empty={t('stations.empty')}
        columns={[
          { label: t('stations.name') },
          { label: t('stations.protocol') },
          { label: t('stations.meteringStatement') },
        ]}
        rows={(stations.data ?? []).map((station) => ({
          key: station.id,
          cells: [
            <span key="name" className="font-medium">
              {station.name}
            </span>,
            station.protocol ?? '–',
            <div key="statement" className="flex flex-col items-end gap-1 md:items-start">
              <div className="flex flex-wrap items-center justify-end gap-2 md:justify-start">
                <Select
                  aria-label={t('stations.meteringStatementOf', { station: station.name })}
                  className="w-auto"
                  value={station.meteringStatement}
                  disabled={setMeteringStatement.isPending}
                  onChange={(event) =>
                    setMeteringStatement.mutate({
                      id: station.id,
                      meteringStatement: event.target.value as MeteringStatement,
                    })
                  }
                >
                  {meteringStatements.map((statement) => (
                    <option key={statement} value={statement}>
                      {t(`stations.statements.${statement}`)}
                    </option>
                  ))}
                </Select>
                {station.meteringStatement === 'notStated' && (
                  <Badge tone="warning">{t('stations.notStatedMark')}</Badge>
                )}
              </div>
              {station.meteringStatementChangedAt && (
                <span className="text-xs text-muted-foreground">
                  {t('stations.changed', {
                    user: station.meteringStatementChangedBy ?? '',
                    time: format.time(station.meteringStatementChangedAt),
                  })}
                </span>
              )}
            </div>,
          ],
        }))}
      >
        {setMeteringStatement.isError && (
          <Notice tone="error">{failureText(setMeteringStatement.error)}</Notice>
        )}
      </DataTable>
    </>
  )
}
