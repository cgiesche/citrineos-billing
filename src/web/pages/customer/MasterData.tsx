import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  type CustomerData,
  CustomerForm,
  useCustomerTaxIdentifiers,
} from '@/components/CustomerForm'
import { EditableCard } from '@/components/EditForm'
import { Facts } from '@/components/Facts'
import { api } from '@/lib/api'

/** The master data of a Customer as values, edited on request; the Customer Number never. */
export function MasterData({
  customer,
  editing,
  onEditing,
}: {
  customer: CustomerData & { id: string; customerNumber: number }
  editing: boolean
  onEditing: (editing: boolean) => void
}) {
  const { t } = useTranslation()
  const identifiers = useCustomerTaxIdentifiers(customer.kind)
  const update = useMutation(
    api.customers.update.mutationOptions({ onSuccess: () => onEditing(false) }),
  )
  const fact = (label: string, value: string) => ({ label, value: value || '–' })
  return (
    <EditableCard
      title={t('customers.masterData')}
      editing={editing}
      onEditing={(next) => {
        update.reset()
        onEditing(next)
      }}
      form={(close) => (
        <CustomerForm
          initial={customer}
          submitLabel={t('customers.save')}
          pending={update.isPending}
          error={update.error}
          onCancel={close}
          onSubmit={(data) => update.mutate({ ...data, id: customer.id })}
        />
      )}
    >
      <Facts
        facts={[
          fact(t('customers.customerNumber'), String(customer.customerNumber)),
          fact(t('customers.kind'), t(`customers.kinds.${customer.kind}`)),
          fact(
            customer.kind === 'business' ? t('customers.companyName') : t('customers.name'),
            customer.name,
          ),
          customer.kind === 'business' &&
            fact(t('customers.contactPerson'), customer.contactPerson),
          ...identifiers.map(({ scheme, label }) =>
            fact(
              label,
              customer.taxIdentifiers.find((each) => each.scheme === scheme)?.value ?? '',
            ),
          ),
          fact(t('address.street'), customer.street),
          fact(t('address.postalCode'), customer.postalCode),
          fact(t('address.city'), customer.city),
          fact(t('address.country'), customer.country),
          {
            label: t('customers.email'),
            value: customer.email ?? t('customers.noEmail'),
          },
          fact(
            t('customers.defaultBillingMode'),
            t(`assignments.billingModes.${customer.defaultBillingMode}`),
          ),
          fact(t('customers.documentLanguage'), t(`language.${customer.documentLanguage}`)),
          fact(t('customers.customerReference'), customer.customerReference),
        ]}
      />
    </EditableCard>
  )
}
