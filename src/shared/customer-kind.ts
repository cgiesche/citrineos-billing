/** What a Customer is: a private person or a business. It decides which tax identifiers it can have. */
export const customerKinds = ['private', 'business'] as const
export type CustomerKind = (typeof customerKinds)[number]
