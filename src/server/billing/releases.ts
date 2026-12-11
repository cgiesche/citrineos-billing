import { sql } from 'drizzle-orm'

/**
 * Whether a release is in force for a row of `transactions`: a User released
 * the Transaction with the readings its copy has now (spec section 2.9). A
 * release of other readings, which a sync has replaced since, does not count.
 * The names are written out so that it reads the same in every query, with or
 * without joins.
 */
export const releaseInForce = sql<boolean>`EXISTS (
  SELECT 1 FROM "releases"
  WHERE "releases"."transaction_id" = "transactions"."id"
    AND "releases"."meter_start_wh" = "transactions"."meter_start_wh"
    AND "releases"."meter_stop_wh" = "transactions"."meter_stop_wh"
)`
