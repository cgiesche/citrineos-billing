import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { FormDialog } from '@/components/Dialog'
import { EditButton } from '@/components/EditForm'
import { Facts } from '@/components/Facts'
import { Field } from '@/components/Field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'

/** What a Charging Receipt names of a receipt-only Assignment; each may be empty. */
export type VehicleAndEmployerData = {
  vehicleReference: string
  employerName: string
  employerAddress: string
}

/** The fields of the vehicle and the employer, for a form grid of two columns. */
export function VehicleAndEmployerFields({
  value,
  onChange,
}: {
  value: VehicleAndEmployerData
  onChange: (next: VehicleAndEmployerData) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <Field label={t('costBasis.vehicleReference')} hint={t('costBasis.vehicleReferenceHint')}>
        {(id) => (
          <Input
            id={id}
            maxLength={200}
            value={value.vehicleReference}
            onChange={(event) => onChange({ ...value, vehicleReference: event.target.value })}
          />
        )}
      </Field>
      <Field label={t('costBasis.employerName')} hint={t('costBasis.employerNameHint')}>
        {(id) => (
          <Input
            id={id}
            maxLength={200}
            required={value.employerAddress.trim() !== ''}
            value={value.employerName}
            onChange={(event) => onChange({ ...value, employerName: event.target.value })}
          />
        )}
      </Field>
      <Field label={t('costBasis.employerAddress')} className="sm:col-span-2">
        {(id) => (
          <Textarea
            id={id}
            rows={3}
            maxLength={500}
            value={value.employerAddress}
            onChange={(event) => onChange({ ...value, employerAddress: event.target.value })}
          />
        )}
      </Field>
    </>
  )
}

/** The vehicle and the employer of a receipt-only Assignment, edited in a dialog. */
export function VehicleAndEmployer({
  assignment,
  locked,
}: {
  assignment: VehicleAndEmployerData & { id: string }
  locked: boolean
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  return (
    <Card
      title={t('costBasis.detailsTitle')}
      action={!locked && <EditButton onClick={() => setEditing(true)} />}
    >
      <Facts
        facts={[
          { label: t('costBasis.vehicleReference'), value: assignment.vehicleReference || '–' },
          { label: t('costBasis.employer'), value: assignment.employerName || '–' },
          {
            label: t('costBasis.employerAddressOf'),
            value: <span className="whitespace-pre-line">{assignment.employerAddress || '–'}</span>,
          },
        ]}
      />
      {!assignment.vehicleReference && (
        <div className="mt-4">
          <Notice tone="warning">{t('costBasis.vehicleReferenceMissing')}</Notice>
        </div>
      )}
      {editing && (
        <VehicleAndEmployerDialog assignment={assignment} onClose={() => setEditing(false)} />
      )}
    </Card>
  )
}

function VehicleAndEmployerDialog({
  assignment,
  onClose,
}: {
  assignment: VehicleAndEmployerData & { id: string }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [details, setDetails] = useState({
    vehicleReference: assignment.vehicleReference,
    employerName: assignment.employerName,
    employerAddress: assignment.employerAddress,
  })
  const save = useMutation(
    api.assignments.setReceiptDetails.mutationOptions({ onSuccess: onClose }),
  )
  return (
    <FormDialog
      title={t('costBasis.detailsTitle')}
      submitLabel={t('costBasis.saveDetails')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => save.mutate({ id: assignment.id, ...details })}
    >
      <VehicleAndEmployerFields value={details} onChange={setDetails} />
    </FormDialog>
  )
}
