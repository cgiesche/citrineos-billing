/** The Price Kind of a Tariff: its prices are gross prices, which include VAT, or net prices. */
export const priceKinds = ['gross', 'net'] as const
export type PriceKind = (typeof priceKinds)[number]
