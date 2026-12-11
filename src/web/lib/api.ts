import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { createTRPCClient, httpBatchLink, TRPCClientError } from '@trpc/client'
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query'
import type { AppRouter } from '../../server/api/router.ts'

const isUnauthorized = (error: unknown) =>
  error instanceof TRPCClientError && error.data?.code === 'UNAUTHORIZED'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: (failures, error) => !isUnauthorized(error) && failures < 2 },
  },
  // Every procedure needs a session. Without one, or once it has ended after
  // 12 hours, the browser goes through the login.
  queryCache: new QueryCache({
    onError(error) {
      if (isUnauthorized(error)) window.location.assign('/auth/login')
    },
  }),
  // Lists, Drafts and totals all follow from the same few tables: after any
  // change everything on screen is read again instead of tracking what depends on what.
  mutationCache: new MutationCache({
    onSuccess: () => queryClient.invalidateQueries(),
    onError(error) {
      if (isUnauthorized(error)) window.location.assign('/auth/login')
    },
  }),
})

const client = createTRPCClient<AppRouter>({ links: [httpBatchLink({ url: '/trpc' })] })

export const api = createTRPCOptionsProxy<AppRouter>({ client, queryClient })
