import { useMutation } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Card } from '@/components/Card'
import { CustomerForm } from '@/components/CustomerForm'
import { PageHeader } from '@/components/PageHeader'
import { api } from '@/lib/api'

/** Enters a new Customer, and leads to its page. */
export function CustomerNew() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const create = useMutation(api.customers.create.mutationOptions())
  const created = create.data?.id
  // Only once the form knows that it is saved: before, it would hold the way back.
  useEffect(() => {
    if (created) navigate(`/customers/${created}`, { replace: true })
  }, [created, navigate])
  return (
    <>
      <PageHeader
        title={t('customers.new')}
        back={{ to: '/customers', label: t('nav.customers') }}
      />
      <Card title={t('customers.masterData')} className="max-w-4xl">
        <CustomerForm
          submitLabel={t('customers.create')}
          pending={create.isPending || create.isSuccess}
          done={create.isSuccess}
          error={create.error}
          onCancel={() => navigate('/customers')}
          onSubmit={(data) => create.mutate(data)}
        />
      </Card>
    </>
  )
}
