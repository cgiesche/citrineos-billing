import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type Address, AddressFields } from '@/components/AddressFields'
import { type BillingMode, BillingModeField } from '@/components/BillingModeField'
import { EditForm } from '@/components/EditForm'
import { Field } from '@/components/Field'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useLanguage } from '@/lib/jurisdiction'
import type { CustomerKind } from '../../shared/customer-kind.ts'
import { type Language, languages } from '../../shared/i18n/index.ts'

export type CustomerData = Address & {
  kind: CustomerKind
  name: string
  contactPerson: string
  email: string | null
  defaultBillingMode: BillingMode
  taxIdentifiers: { scheme: string; value: string }[]
  customerReference: string
  documentLanguage: Language
}

/** A new Customer, but for the country: that is the one of the Jurisdiction. */
const blank: Omit<CustomerData, 'country'> = {
  kind: 'private',
  name: '',
  contactPerson: '',
  street: '',
  postalCode: '',
  city: '',
  email: null,
  defaultBillingMode: 'invoiced',
  taxIdentifiers: [],
  customerReference: '',
  documentLanguage: 'de',
}

/** The master data alone, of a Customer that comes with more. */
const masterDataOf = (customer: CustomerData): CustomerData => ({
  kind: customer.kind,
  name: customer.name,
  contactPerson: customer.contactPerson,
  street: customer.street,
  postalCode: customer.postalCode,
  city: customer.city,
  country: customer.country,
  email: customer.email,
  defaultBillingMode: customer.defaultBillingMode,
  taxIdentifiers: customer.taxIdentifiers,
  customerReference: customer.customerReference,
  documentLanguage: customer.documentLanguage,
})

/** The tax identifiers the Jurisdiction declares for a Customer of the kind, in the language of the User. */
export function useCustomerTaxIdentifiers(kind: CustomerKind) {
  const language = useLanguage()
  // The shell has loaded the session before any page shows.
  const session = useQuery(api.session.me.queryOptions()).data
  return (session?.jurisdiction.customerTaxIdentifiers ?? [])
    .filter(({ customerKinds }) => customerKinds.includes(kind))
    .map(({ scheme, label }) => ({ scheme, label: label[language] }))
}

/**
 * The master data of a Customer: for creating one and for editing. A contact
 * person exists for a business only, and the tax identifiers are those the
 * Jurisdiction declares for a Customer of the kind.
 */
export function CustomerForm({
  initial,
  submitLabel,
  pending,
  done = false,
  error,
  onCancel,
  onSubmit,
}: {
  initial?: CustomerData
  submitLabel: string
  pending: boolean
  /** It is saved, so leaving loses nothing any more. */
  done?: boolean
  error: unknown
  onCancel: () => void
  onSubmit: (data: CustomerData) => void
}) {
  const { t } = useTranslation()
  // The shell has loaded the session before any page shows.
  const session = useQuery(api.session.me.queryOptions())
  const [before] = useState<CustomerData>(
    (initial && masterDataOf(initial)) ?? {
      ...blank,
      country: session.data?.jurisdiction.country ?? '',
    },
  )
  const [data, setData] = useState(before)
  const business = data.kind === 'business'
  const identifiers = useCustomerTaxIdentifiers(data.kind)
  const identifier = (scheme: string) =>
    data.taxIdentifiers.find((each) => each.scheme === scheme)?.value ?? ''
  return (
    <EditForm
      submitLabel={submitLabel}
      changed={!done && JSON.stringify(data) !== JSON.stringify(before)}
      pending={pending}
      error={error}
      onCancel={onCancel}
      onSubmit={() =>
        onSubmit({
          ...data,
          taxIdentifiers: identifiers.flatMap(({ scheme }) =>
            identifier(scheme).trim() ? [{ scheme, value: identifier(scheme) }] : [],
          ),
        })
      }
    >
      <Field label={t('customers.kind')}>
        {(id) => (
          <Select
            id={id}
            value={data.kind}
            onChange={(event) =>
              setData({ ...data, kind: event.target.value as CustomerData['kind'] })
            }
          >
            <option value="private">{t('customers.kinds.private')}</option>
            <option value="business">{t('customers.kinds.business')}</option>
          </Select>
        )}
      </Field>
      <Field label={business ? t('customers.companyName') : t('customers.name')}>
        {(id) => (
          <Input
            id={id}
            required
            value={data.name}
            onChange={(event) => setData({ ...data, name: event.target.value })}
          />
        )}
      </Field>
      {business && (
        <Field label={t('customers.contactPerson')} optional>
          {(id) => (
            <Input
              id={id}
              value={data.contactPerson}
              maxLength={200}
              onChange={(event) => setData({ ...data, contactPerson: event.target.value })}
            />
          )}
        </Field>
      )}
      {identifiers.map(({ scheme, label }) => (
        <Field key={scheme} label={t('customers.taxIdentifier', { label })}>
          {(id) => (
            <Input
              id={id}
              value={identifier(scheme)}
              maxLength={50}
              onChange={(event) =>
                setData({
                  ...data,
                  taxIdentifiers: [
                    ...data.taxIdentifiers.filter((each) => each.scheme !== scheme),
                    { scheme, value: event.target.value },
                  ],
                })
              }
            />
          )}
        </Field>
      ))}
      <AddressFields value={data} onChange={setData} />
      <p className="text-xs text-muted-foreground sm:col-span-2">{t('customers.addressHint')}</p>
      <Field label={t('customers.email')} optional hint={t('customers.emailHint')}>
        {(id) => (
          <Input
            id={id}
            type="email"
            autoComplete="email"
            maxLength={200}
            value={data.email ?? ''}
            onChange={(event) => setData({ ...data, email: event.target.value })}
          />
        )}
      </Field>
      <BillingModeField
        label={t('customers.defaultBillingMode')}
        value={data.defaultBillingMode}
        onChange={(defaultBillingMode) => setData({ ...data, defaultBillingMode })}
      />
      <Field label={t('customers.documentLanguage')} hint={t('customers.documentLanguageHint')}>
        {(id) => (
          <Select
            id={id}
            value={data.documentLanguage}
            onChange={(event) =>
              setData({ ...data, documentLanguage: event.target.value as Language })
            }
          >
            {languages.map((each) => (
              <option key={each} value={each}>
                {t(`language.${each}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('customers.customerReference')} hint={t('customers.customerReferenceHint')}>
        {(id) => (
          <Input
            id={id}
            maxLength={200}
            value={data.customerReference}
            onChange={(event) => setData({ ...data, customerReference: event.target.value })}
          />
        )}
      </Field>
    </EditForm>
  )
}
