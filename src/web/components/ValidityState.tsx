import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/Badge'
import { useToday } from '@/lib/format'

type Dated = { validFrom: string }

/** Says of a dated entry, which holds until the next one starts, whether it holds today. */
export function ValidityState({
  of: { validFrom },
  among,
  ended = false,
}: {
  of: Dated
  among: Dated[]
  /** What the entries belong to has ended, and they with it. */
  ended?: boolean
}) {
  const { t } = useTranslation()
  const today = useToday()
  const replaced = among.some((each) => each.validFrom > validFrom && each.validFrom <= today)
  if (ended || replaced) return t('common.states.past')
  if (validFrom > today) return t('common.states.future')
  return <Badge>{t('common.states.current')}</Badge>
}
