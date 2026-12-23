import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Notice } from '@/components/Card'
import { Dialog, DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { usePreviousMonth } from '@/lib/format'

/**
 * Creates the Charging Receipt Draft of one receipt-only Assignment for a
 * free Receipt Period, by default the previous calendar month. A span across
 * the boundary of the Jurisdiction gives two Drafts; one Draft opens at once.
 */
export function CreateChargingReceipt({
  assignment,
  onClose,
}: {
  assignment: { id: string; authorization: { label: string } }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [period, setPeriod] = useState(usePreviousMonth())
  const create = useMutation(
    api.chargingReceipts.createDrafts.mutationOptions({
      onSuccess: ({ ids }) => {
        if (ids.length === 1) navigate(`/charging-receipts/${ids[0]}`)
      },
    }),
  )

  const title = t('chargingReceipts.createFor', { label: assignment.authorization.label })
  if (create.data) {
    return (
      <Dialog title={title} onClose={onClose}>
        <div className="space-y-3">
          <Notice tone="success">
            {t('chargingReceipts.draftsCreated', { count: create.data.ids.length })}
          </Notice>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('common.back')}
          </Button>
        </div>
      </Dialog>
    )
  }
  return (
    <FormDialog
      title={title}
      submitLabel={t('chargingReceipts.createDraft')}
      pending={create.isPending}
      error={create.error}
      onClose={onClose}
      onSubmit={() => create.mutate({ assignmentId: assignment.id, period })}
    >
      <DialogText>{t('chargingReceipts.createIntro')}</DialogText>
      <Field label={t('common.periodFrom')}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            value={period.from}
            max={period.to}
            onChange={(event) => setPeriod({ ...period, from: event.target.value })}
          />
        )}
      </Field>
      <Field label={t('common.periodTo')}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            value={period.to}
            min={period.from}
            onChange={(event) => setPeriod({ ...period, to: event.target.value })}
          />
        )}
      </Field>
    </FormDialog>
  )
}
