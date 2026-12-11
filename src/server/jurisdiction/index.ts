import { germany } from './germany.ts'
import type { Jurisdiction } from './jurisdiction.ts'

/** The Jurisdictions the product ships; the configuration names one of them by its code. */
export const jurisdictionCodes = ['DE'] as const
export type JurisdictionCode = (typeof jurisdictionCodes)[number]

export const jurisdictions: Record<JurisdictionCode, Jurisdiction> = { DE: germany }
