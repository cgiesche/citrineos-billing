import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/Badge'
import { DataTable } from '@/components/DataTable'
import { DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { type MeteringStatement, meteringStatements } from '../../shared/metering-statement.ts'

/**
 * The Stations CitrineOS knows, read-only but for the Metering Statement,
 * which is the Operator's own declaration. A Station still "not stated" is
 * marked.
 */
export function Stations() {
  const { t } = useTranslation()
  const format = useFormat()
  const stations = useQuery(api.stations.list.queryOptions())
  const [changing, setChanging] = useState<Station>()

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
                {station.meteringStatement === 'notStated' ? (
                  <Badge tone="warning">{t('stations.notStatedMark')}</Badge>
                ) : (
                  t(`stations.statements.${station.meteringStatement}`)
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
          menu: {
            of: station.name,
            items: [{ label: t('stations.change'), onSelect: () => setChanging(station) }],
          },
        }))}
      />
      {changing && (
        <MeteringStatementDialog station={changing} onClose={() => setChanging(undefined)} />
      )}
    </>
  )
}

type Station = { id: string; name: string; meteringStatement: MeteringStatement }

/** The Operator declares how a Station measures; choosing alone declares nothing. */
function MeteringStatementDialog({ station, onClose }: { station: Station; onClose: () => void }) {
  const { t } = useTranslation()
  const [meteringStatement, setMeteringStatement] = useState(station.meteringStatement)
  const save = useMutation(
    api.stations.setMeteringStatement.mutationOptions({ onSuccess: onClose }),
  )
  return (
    <FormDialog
      title={t('stations.meteringStatementOf', { station: station.name })}
      submitLabel={t('stations.save')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => save.mutate({ id: station.id, meteringStatement })}
    >
      <DialogText>{t('stations.changeHint')}</DialogText>
      <Field label={t('stations.meteringStatement')} className="sm:col-span-2">
        {(id) => (
          <Select
            id={id}
            value={meteringStatement}
            onChange={(event) => setMeteringStatement(event.target.value as MeteringStatement)}
          >
            {meteringStatements.map((statement) => (
              <option key={statement} value={statement}>
                {t(`stations.statements.${statement}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </FormDialog>
  )
}
