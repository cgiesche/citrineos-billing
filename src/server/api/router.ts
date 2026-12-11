import { authorizationsRouter, exemptionsRouter } from './authorizations.ts'
import { chargingReceiptsRouter } from './charging-receipts.ts'
import { assignmentsRouter, customersRouter } from './customers.ts'
import { deliveriesRouter } from './deliveries.ts'
import { discrepanciesRouter } from './discrepancies.ts'
import { documentsRouter } from './documents.ts'
import { invoicesRouter } from './invoices.ts'
import { invoicingRunRouter } from './invoicing-run.ts'
import { numberRangesRouter, operatorRouter } from './operator.ts'
import { retentionRouter, usersRouter } from './retention.ts'
import { stationsRouter } from './stations.ts'
import { syncRouter } from './sync.ts'
import { priceVersionsRouter, tariffsRouter } from './tariffs.ts'
import { referenceValuesRouter, taxRegimeRouter } from './taxation.ts'
import { transactionsRouter } from './transactions.ts'
import { procedure, router } from './trpc.ts'

export const appRouter = router({
  session: router({
    /**
     * The logged-in User, as the layout shows them, the time zone of the
     * instance, in which the UI shows every time, as the documents do, and
     * what the UI needs of the Jurisdiction: its country and currency, the
     * tax identifiers a party can have and the name of the correction
     * document.
     */
    me: procedure.query(({ ctx }) => ({
      displayName: ctx.user.displayName,
      email: ctx.user.email,
      timeZone: ctx.timeZone,
      jurisdiction: {
        code: ctx.jurisdiction.code,
        country: ctx.jurisdiction.country,
        cancellationInvoice: { title: ctx.jurisdiction.cancellationInvoice.title },
        currency: ctx.jurisdiction.currency,
        operatorTaxIdentifiers: ctx.jurisdiction.operatorTaxIdentifiers,
        customerTaxIdentifiers: ctx.jurisdiction.customerTaxIdentifiers,
      },
    })),
  }),
  sync: syncRouter,
  transactions: transactionsRouter,
  customers: customersRouter,
  authorizations: authorizationsRouter,
  stations: stationsRouter,
  assignments: assignmentsRouter,
  exemptions: exemptionsRouter,
  tariffs: tariffsRouter,
  priceVersions: priceVersionsRouter,
  operator: operatorRouter,
  numberRanges: numberRangesRouter,
  invoices: invoicesRouter,
  chargingReceipts: chargingReceiptsRouter,
  discrepancies: discrepanciesRouter,
  documents: documentsRouter,
  invoicingRun: invoicingRunRouter,
  deliveries: deliveriesRouter,
  taxRegime: taxRegimeRouter,
  referenceValues: referenceValuesRouter,
  retention: retentionRouter,
  users: usersRouter,
})

export type AppRouter = typeof appRouter
