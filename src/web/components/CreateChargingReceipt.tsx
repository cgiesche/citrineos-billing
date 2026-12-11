import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Notice } from '@/components/Card'
import { Dialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { usePreviousMonth } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'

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
  const failureText = useFailureText()
  const [period, setPeriod] = useState(usePreviousMonth())
  const create = useMutation(
    api.chargingReceipts.createDrafts.mutationOptions({
      onSuccess: ({ ids }) => {
        if (ids.length === 1) navigate(`/charging-receipts/${ids[0]}`)
      },
    }),
  )

  return (
    <Dialog
      title={t('chargingReceipts.createFor', { label: assignment.authorization.label })}
      onClose={onClose}
    >
      <p className="mb-4 text-sm text-muted-foreground">{t('chargingReceipts.createIntro')}</p>
      {create.data ? (
        <div className="space-y-3">
          <Notice tone="success">
            {t('chargingReceipts.draftsCreated', { count: create.data.ids.length })}
          </Notice>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('common.back')}
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            create.mutate({ assignmentId: assignment.id, period })
          }}
        >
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
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={create.isPending}>
              {t('chargingReceipts.createDraft')}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
          </div>
          {create.isError && (
            <div className="sm:col-span-2">
              <Notice tone="error">{failureText(create.error)}</Notice>
            </div>
          )}
        </form>
      )}
    </Dialog>
  )
}
