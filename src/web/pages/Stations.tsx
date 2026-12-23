import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { Badge } from '@/components/Badge'
import { DataTable } from '@/components/DataTable'
import { DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { FilterButtons } from '@/components/FilterButtons'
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
  const [searchParams, setSearchParams] = useSearchParams()
  const filter = searchParams.get('filter') === 'notStated' ? 'notStated' : 'all'
  const shown = (stations.data ?? []).filter(
    ({ meteringStatement }) => filter === 'all' || meteringStatement === filter,
  )

  return (
    <>
      <PageHeader title={t('nav.stations')} />
      <DataTable
        title={t('nav.stations')}
        intro={t('stations.intro')}
        query={stations}
        filters={
          <FilterButtons
            label={t('stations.filterLabel')}
            options={[
              { value: 'all', label: t('stations.filters.all') },
              { value: 'notStated', label: t('stations.filters.notStated') },
            ]}
            value={filter}
            onChange={(next) => setSearchParams(next === 'all' ? {} : { filter: next })}
          />
        }
        empty={t('stations.empty')}
        narrowed={
          filter !== 'all' &&
          stations.data?.length !== 0 && {
            empty: t('stations.emptyFilter'),
            onReset: () => setSearchParams({}),
          }
        }
        columns={[
          { label: t('stations.name') },
          { label: t('stations.protocol') },
          { label: t('stations.meteringStatement') },
          { label: t('stations.changedBy') },
          { label: t('stations.changedAt') },
        ]}
        rows={shown.map((station) => ({
          key: station.id,
          cells: [
            <span key="name" className="font-medium">
              {station.name}
            </span>,
            station.protocol ?? '–',
            station.meteringStatement === 'notStated' ? (
              <Badge key="statement" tone="warning">
                {t('stations.notStatedMark')}
              </Badge>
            ) : (
              t(`stations.statements.${station.meteringStatement}`)
            ),
            station.meteringStatementChangedBy ?? '–',
            station.meteringStatementChangedAt
              ? format.time(station.meteringStatementChangedAt)
              : '–',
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
