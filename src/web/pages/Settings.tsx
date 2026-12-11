import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AddressFields } from '@/components/AddressFields'
import { Card, Notice } from '@/components/Card'
import { Field } from '@/components/Field'
import { PageTitle } from '@/components/PageTitle'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFailureText } from '@/lib/refusal'

type OperatorData = {
  companyName: string
  street: string
  postalCode: string
  city: string
  country: string
  taxIdentifier: { scheme: string; value: string }
}

const schemes = ['steuernummer', 'ustIdNr'] as const
type Scheme = (typeof schemes)[number]

/** The minimal settings form: what an Invoice needs of the Operator. */
export function Settings() {
  const { t } = useTranslation()
  const operator = useQuery(api.operator.get.queryOptions())
  return (
    <>
      <PageTitle>{t('nav.settings')}</PageTitle>
      <Card title={t('settings.operator')} intro={t('settings.intro')}>
        {operator.data ? (
          <OperatorForm initial={operator.data} />
        ) : (
          <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
        )}
      </Card>
    </>
  )
}

function OperatorForm({ initial }: { initial: OperatorData }) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const [data, setData] = useState(initial)
  const save = useMutation(api.operator.save.mutationOptions())
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate({
          ...data,
          taxIdentifier: { ...data.taxIdentifier, scheme: data.taxIdentifier.scheme as Scheme },
        })
      }}
    >
      <Field label={t('settings.companyName')} className="sm:col-span-2">
        {(id) => (
          <Input
            id={id}
            autoComplete="organization"
            value={data.companyName}
            onChange={(event) => setData({ ...data, companyName: event.target.value })}
          />
        )}
      </Field>
      <AddressFields value={data} onChange={setData} />
      <div className="hidden sm:block" />
      <Field label={t('settings.taxIdentifierScheme')}>
        {(id) => (
          <Select
            id={id}
            value={data.taxIdentifier.scheme}
            onChange={(event) =>
              setData({
                ...data,
                taxIdentifier: { ...data.taxIdentifier, scheme: event.target.value },
              })
            }
          >
            {schemes.map((scheme) => (
              <option key={scheme} value={scheme}>
                {t(`settings.schemes.${scheme}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('settings.taxIdentifier')}>
        {(id) => (
          <Input
            id={id}
            value={data.taxIdentifier.value}
            onChange={(event) =>
              setData({
                ...data,
                taxIdentifier: { ...data.taxIdentifier, value: event.target.value },
              })
            }
          />
        )}
      </Field>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={save.isPending}>
          {t('common.save')}
        </Button>
        {save.isSuccess && (
          <span className="text-sm text-muted-foreground">{t('common.saved')}</span>
        )}
      </div>
      {save.isError && (
        <div className="sm:col-span-2">
          <Notice tone="error">{failureText(save.error)}</Notice>
        </div>
      )}
    </form>
  )
}
