import { z } from 'zod'
import { isDay } from '../billing/rules.ts'

/** A calendar day, written `YYYY-MM-DD`. */
export const day = z.string().refine(isDay, 'expected a day written YYYY-MM-DD')

export const id = z.object({ id: z.uuid() })

/** A text of one line; it may be empty. */
export const line = z.string().trim().max(200)

/** A postal address; every part may be empty. The country is an ISO 3166 code. */
export const address = {
  street: line,
  postalCode: line,
  city: line,
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-Z]{2})?$/, 'expected a country code of two letters'),
}

export const name = line.min(1)
