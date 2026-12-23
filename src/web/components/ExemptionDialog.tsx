import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DialogText, FormDialog } from '@/components/Dialog'
import { PeriodFields } from '@/components/PeriodFields'
import { api } from '@/lib/api'

type Exemption = { id: string; validFrom: string; validTo: string | null }

/**
 * Exempts an Authorization, by default from the day of its first Transaction
 * and open-ended, or gives an Exemption it has another period.
 */
export function ExemptionDialog({
  authorization,
  exemption,
  onClose,
}: {
  authorization: { id: string; label: string; firstTransactionDay: string | null }
  /** The one to change; without it a new one is added. */
  exemption?: Exemption
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [{ from, to }, setPeriod] = useState({
    from: exemption?.validFrom ?? authorization.firstTransactionDay ?? '',
    to: exemption?.validTo ?? '',
  })
  const create = useMutation(api.exemptions.create.mutationOptions({ onSuccess: onClose }))
  const update = useMutation(api.exemptions.update.mutationOptions({ onSuccess: onClose }))
  const save = exemption ? update : create
  return (
    <FormDialog
      title={
        exemption ? t('exemptions.edit') : t('exemptions.title', { label: authorization.label })
      }
      submitLabel={exemption ? t('exemptions.save') : t('exemptions.exempt')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => {
        const period = { validFrom: from, validTo: to || null }
        if (exemption) update.mutate({ id: exemption.id, ...period })
        else create.mutate({ authorizationId: authorization.id, ...period })
      }}
    >
      <DialogText>{t('exemptions.intro')}</DialogText>
      <PeriodFields
        fromLabel={t('exemptions.validFrom')}
        toLabel={t('exemptions.validTo')}
        from={from}
        to={to}
        openEnded
        onChange={setPeriod}
      />
    </FormDialog>
  )
}
