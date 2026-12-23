import { TRPCClientError } from '@trpc/client'
import { Card } from '@/components/Card'
import { type ListQuery, NotLoaded } from '@/components/NotLoaded'
import { NotFound } from './NotFound.tsx'

/** What the page shows is not there, or its address names nothing; not a failure to load it. */
export const isGone = ({ error }: { error: unknown }) =>
  error instanceof TRPCClientError && ['NOT_FOUND', 'BAD_REQUEST'].includes(error.data?.code)

/**
 * Stands in for the page of one object while there is nothing to show. A page
 * that has its data keeps it when reading it again fails, so that nothing
 * being typed is lost.
 */
export function PageNotLoaded({ query }: { query: ListQuery & { error: unknown } }) {
  if (isGone(query)) return <NotFound />
  return (
    <Card>
      <NotLoaded query={query} />
    </Card>
  )
}
