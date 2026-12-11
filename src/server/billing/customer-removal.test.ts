import { describe, expect, it } from 'vitest'
import type { TransactionCondition } from '../../shared/conditions.ts'
import { removalOf } from './customer-removal.ts'

const draft = { id: 'draft' }
const transaction = (condition: TransactionCondition) => ({ id: condition, condition })

describe('how a Customer is taken out of use', () => {
  it('is deleted while it never received a document', () => {
    expect(removalOf({ issuedDocuments: 0, drafts: [], transactions: [] })).toEqual({
      kind: 'delete',
    })
  })

  it('is deleted with its Drafts and its open Transactions, which hold nothing back', () => {
    expect(
      removalOf({
        issuedDocuments: 0,
        drafts: [draft],
        transactions: [transaction('onDraft'), transaction('uninvoiced'), transaction('held')],
      }),
    ).toEqual({ kind: 'delete' })
  })

  it('can only be archived once a document was issued to it', () => {
    expect(removalOf({ issuedDocuments: 1, drafts: [], transactions: [] })).toEqual({
      kind: 'archive',
      blockedBy: { drafts: [], transactions: [] },
    })
  })

  it('is archived whatever needs no action: on an issued document, dismissed, zero quantity', () => {
    expect(
      removalOf({
        issuedDocuments: 2,
        drafts: [],
        transactions: [
          transaction('onIssuedDocument'),
          transaction('dismissed'),
          transaction('zeroQuantity'),
        ],
      }),
    ).toEqual({ kind: 'archive', blockedBy: { drafts: [], transactions: [] } })
  })

  it('is not archived while it has a Draft, which the refusal lists', () => {
    expect(
      removalOf({ issuedDocuments: 1, drafts: [draft], transactions: [transaction('onDraft')] }),
    ).toEqual({
      kind: 'archive',
      // The Draft stands for the Transactions on it.
      blockedBy: { drafts: [draft], transactions: [] },
    })
  })

  it.each(['uninvoiced', 'unreceipted', 'held', 'notPriceable'] as const)(
    'is not archived while a Transaction of it is %s, which the refusal lists',
    (condition) => {
      expect(
        removalOf({
          issuedDocuments: 1,
          drafts: [],
          transactions: [transaction('onIssuedDocument'), transaction(condition)],
        }),
      ).toEqual({
        kind: 'archive',
        blockedBy: { drafts: [], transactions: [transaction(condition)] },
      })
    },
  )
})
