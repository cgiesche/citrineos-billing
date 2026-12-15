import { useTranslation } from 'react-i18next'

/**
 * Where a Transaction took place, as the documents print it: the Station and
 * below it the public EVSE ID, or else the number of the EVSE where the
 * Station has several.
 */
export function StationOfLine({
  line,
}: {
  line: { stationName: string | null; evseId: string | null; evseNumber: number | null }
}) {
  const { t } = useTranslation()
  const evse =
    line.evseId ??
    (line.evseNumber === null ? null : t('transactions.evse', { number: line.evseNumber }))
  return (
    <>
      {line.stationName ?? '–'}
      {evse && <span className="block text-xs text-muted-foreground">{evse}</span>}
    </>
  )
}
