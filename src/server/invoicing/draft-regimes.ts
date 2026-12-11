import { asc, eq, inArray } from 'drizzle-orm'
import { assignmentCovering, dayOf } from '../billing/rules.ts'
import { regimeSpanOn, type TaxRules } from '../billing/tax.ts'
import type { Db } from '../db/client.ts'
import { assignments, invoiceLines, invoices, transactions } from '../db/schema.ts'
import type { Instance } from '../instance.ts'
import { type DraftKey, draftKeyOf, draftPlans, sameDraft } from './draft-split.ts'
import { tariffResolution } from './tariffs.ts'

/**
 * Lets every Invoice Draft follow a change of the Tax Regime settings, which
 * has just been written (spec section 5.4): an Invoice lies within one Tax
 * Regime, and prints the requested period cut to the days that regime was in
 * force. A Draft whose Transactions now ended under two regimes keeps those
 * of one, with its period cut; the others move to the Draft of their regime,
 * which is created where there is none. Drafts a switch had split and that
 * lie under one regime again are joined. The end day of a Transaction decides
 * its regime, as when Drafts are built.
 */
export async function settleDraftsToTaxRegimes(
  tx: Db,
  tax: TaxRules,
  { timeZone, now }: Pick<Instance, 'timeZone' | 'now'>,
): Promise<void> {
  // Holds the Drafts, so that none is issued while its lines are sorted anew.
  const drafts = await tx
    .select({
      id: invoices.id,
      customerId: invoices.customerId,
      periodFrom: invoices.periodFrom,
      periodTo: invoices.periodTo,
      requestedFrom: invoices.requestedFrom,
      requestedTo: invoices.requestedTo,
      priceKind: invoices.priceKind,
      createdAt: invoices.createdAt,
    })
    .from(invoices)
    .where(eq(invoices.state, 'draft'))
    .orderBy(invoices.id)
    .for('update')
  if (drafts.length === 0) return

  const lines = await tx
    .select({
      lineId: invoiceLines.id,
      invoiceId: invoiceLines.invoiceId,
      authorizationId: transactions.authorizationId,
      startedAt: transactions.startedAt,
      endedAt: transactions.endedAt,
    })
    .from(invoiceLines)
    .innerJoin(transactions, eq(transactions.id, invoiceLines.transactionId))
    .where(
      inArray(
        invoiceLines.invoiceId,
        drafts.map((draft) => draft.id),
      ),
    )
    .orderBy(asc(transactions.startedAt))
  const assigned = await tx
    .select()
    .from(assignments)
    .where(eq(assignments.billingMode, 'invoiced'))
  const { priceKindOf } = await tariffResolution(tx)

  /** The Drafts there are by now, each with what tells it from the others. */
  const standing = drafts.map((draft) => ({ id: draft.id, key: draftKeyOf(draft, tax) }))

  // The earliest Draft first, so that it is the one that stays where Drafts are joined.
  const inOrder = [...drafts].sort(
    (a, b) =>
      a.periodFrom.localeCompare(b.periodFrom) || a.createdAt.getTime() - b.createdAt.getTime(),
  )
  for (const draft of inOrder) {
    const self = standing.find((each) => each.id === draft.id)
    if (!self) continue
    const { customerId, requested } = self.key
    const ofCustomer = assigned.filter((assignment) => assignment.customerId === customerId)
    const plans = draftPlans(
      lines.filter((line) => line.invoiceId === draft.id),
      {
        requested,
        regimeSpanOf: (line) =>
          regimeSpanOn(
            tax.jurisdiction,
            tax.taxRegimes,
            dayOf(line.endedAt ?? line.startedAt, timeZone),
          ),
        priceKindOf: (line) => {
          const assignment = assignmentCovering(
            ofCustomer,
            line.authorizationId,
            dayOf(line.startedAt, timeZone),
          )
          // A line no Assignment of the Customer covers leaves the Draft elsewhere.
          return assignment ? priceKindOf(assignment) : (draft.priceKind ?? 'gross')
        },
      },
    ).map((plan) => {
      const key: DraftKey = {
        customerId,
        requested,
        period: plan.period,
        priceKind: plan.priceKind,
      }
      return { ...plan, key }
    })

    // Whether the Draft stays what it is: otherwise it becomes the first of the
    // Drafts its lines make that no other Draft stands for.
    let stays = plans.some((plan) => sameDraft(plan.key, self.key))
    let left = 0
    for (const plan of plans) {
      let target = standing.find((other) => other !== self && sameDraft(other.key, plan.key))
      if (!target && sameDraft(plan.key, self.key)) {
        left += plan.transactions.length
        continue
      }
      const cut = plan.period.from !== requested.from || plan.period.to !== requested.to
      const written = {
        periodFrom: plan.period.from,
        periodTo: plan.period.to,
        requestedFrom: cut ? requested.from : null,
        requestedTo: cut ? requested.to : null,
        priceKind: plan.priceKind,
      }
      if (!target && !stays) {
        await tx.update(invoices).set(written).where(eq(invoices.id, draft.id))
        self.key = plan.key
        stays = true
        left += plan.transactions.length
        continue
      }
      if (!target) {
        const [created] = await tx
          .insert(invoices)
          .values({ customerId, ...written, createdAt: now() })
          .returning({ id: invoices.id })
        if (!created) throw new Error('the Draft was not written')
        target = { id: created.id, key: plan.key }
        standing.push(target)
      }
      const { id: targetId } = target
      await tx
        .update(invoiceLines)
        .set({ invoiceId: targetId })
        .where(
          inArray(
            invoiceLines.id,
            plan.transactions.map((line) => line.lineId),
          ),
        )
      for (const line of plan.transactions) line.invoiceId = targetId
    }
    // A Draft never exists without lines.
    if (left === 0) {
      await tx.delete(invoices).where(eq(invoices.id, draft.id))
      standing.splice(standing.indexOf(self), 1)
    }
  }
}
