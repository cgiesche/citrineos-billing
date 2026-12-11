import { and, eq, notExists, sql } from 'drizzle-orm'
import { z } from 'zod'
import { languages } from '../../shared/i18n/index.ts'
import { isBic, isIban, normalizeIban } from '../../shared/iban.ts'
import type { Database } from '../db/client.ts'
import { invoices, logos, operator } from '../db/schema.ts'
import { imageTypeOf, printsLogo } from '../documents/invoice-pdf.ts'
import { numberRangeSettings } from '../invoicing/number-ranges.ts'
import { numberRanges } from '../invoicing/numbering.ts'
import { germany } from '../jurisdiction/germany.ts'
import { address } from './inputs.ts'
import { procedure, refuse, router } from './trpc.ts'

const line = z.string().trim().max(200)
const optionalEmail = line.refine(
  (value) => value === '' || z.email().safeParse(value).success,
  'expected an email address',
)
/** A text of several lines; line ends are kept as typed. */
const footerText = z.string().trim().max(1500)

const schemes = germany.operatorTaxIdentifierSchemes
type Scheme = (typeof schemes)[number]
const perScheme = <T>(value: (scheme: Scheme) => T) =>
  Object.fromEntries(schemes.map((scheme) => [scheme, value(scheme)])) as Record<Scheme, T>
const perLanguage = <T>(value: (language: (typeof languages)[number]) => T) =>
  Object.fromEntries(languages.map((language) => [language, value(language)])) as Record<
    (typeof languages)[number],
    T
  >

/** The company master data of spec section 6, but for the logo, which is a file. */
const masterData = z.object({
  companyName: line,
  nameLine2: line,
  ...address,
  /** One value per tax identifier the Jurisdiction declares; an empty value means none. */
  taxIdentifiers: z.object(perScheme(() => z.string().trim().max(50))),
  email: optionalEmail,
  phone: line,
  website: line,
  /** Empty: the company name is the account holder. */
  accountHolder: line,
  /** Empty: the Operator states no account. */
  iban: z.string().max(60).transform(normalizeIban),
  bic: z
    .string()
    .max(20)
    .transform((typed) => typed.replace(/\s+/g, '').toUpperCase()),
  bankName: line,
  /** Whole days; absent blocks the Issue of an Invoice. */
  paymentTermDays: z.number().int().min(0).max(365).nullable(),
  footerTexts: z.object(perLanguage(() => footerText)),
})

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

/** A logo may be this large: it is embedded in every PDF. */
const MAX_LOGO_BYTES = 512 * 1024

const numberRange = z.object({
  range: z.enum(numberRanges),
  /** Letters and digits, with `-`, `/`, `.` or `_` between them; may be empty. */
  prefix: z
    .string()
    .trim()
    .max(20)
    .regex(/^([A-Za-z0-9]([A-Za-z0-9/._-]*[A-Za-z0-9])?)?$/, 'expected letters and digits'),
  withYear: z.boolean(),
  counterDigits: z.number().int().min(1).max(10),
  nextCounter: z.number().int().min(1).max(999_999_999),
})

export const operatorRouter = router({
  /** The Operator's company master data. */
  get: procedure.query(async ({ ctx }) => {
    const [found] = await ctx.db
      .select({ row: operator, logo: logos })
      .from(operator)
      .leftJoin(logos, eq(logos.id, operator.logoId))
    const row = found?.row
    const logo = found?.logo
    return {
      companyName: row?.companyName ?? '',
      nameLine2: row?.nameLine2 ?? '',
      street: row?.street ?? '',
      postalCode: row?.postalCode ?? '',
      city: row?.city ?? '',
      // An Operator under German law is most likely in Germany.
      country: row?.country || germany.code,
      taxIdentifiers: perScheme(
        (scheme) =>
          row?.taxIdentifiers.find((identifier) => identifier.scheme === scheme)?.value ?? '',
      ),
      email: row?.email ?? '',
      phone: row?.phone ?? '',
      website: row?.website ?? '',
      accountHolder: row?.accountHolder ?? '',
      iban: row?.iban ?? '',
      bic: row?.bic ?? '',
      bankName: row?.bankName ?? '',
      paymentTermDays: row ? row.paymentTermDays : null,
      footerTexts: perLanguage((language) => row?.footerTexts[language] ?? ''),
      logo: logo
        ? {
            mediaType: logo.mediaType,
            dataUrl: `data:${logo.mediaType};base64,${logo.data.toString('base64')}`,
          }
        : null,
    }
  }),

  save: procedure.input(masterData).mutation(async ({ ctx, input }) => {
    if (input.iban !== '' && !isIban(input.iban)) refuse('ibanInvalid')
    if (input.bic !== '' && !isBic(input.bic)) refuse('bicInvalid')
    const data = {
      ...input,
      taxIdentifiers: schemes.flatMap((scheme) =>
        input.taxIdentifiers[scheme] === ''
          ? []
          : [{ scheme, value: input.taxIdentifiers[scheme] }],
      ),
    }
    await ctx.db
      .insert(operator)
      .values(data)
      .onConflictDoUpdate({ target: operator.id, set: data })
  }),

  /** Replaces the logo by a PNG or JPEG file, sent as base64. */
  saveLogo: procedure
    .input(z.object({ data: z.base64().max(Math.ceil((MAX_LOGO_BYTES * 4) / 3) + 4) }))
    .mutation(async ({ ctx, input }) => {
      const data = Buffer.from(input.data, 'base64')
      if (data.length > MAX_LOGO_BYTES) refuse('logoTooLarge')
      const mediaType = imageTypeOf(data)
      // A file the layout cannot print would stop every Issue.
      if (!mediaType || !(await printsLogo({ mediaType, data }))) return refuse('logoUnreadable')
      await ctx.db.transaction(async (tx) => {
        const [logo] = await tx
          .insert(logos)
          .values({ mediaType, data })
          .returning({ id: logos.id })
        if (!logo) throw new Error('the logo was not written')
        await tx
          .insert(operator)
          .values({ logoId: logo.id })
          .onConflictDoUpdate({ target: operator.id, set: { logoId: logo.id } })
        await deleteUnusedLogos(tx)
      })
    }),

  removeLogo: procedure.mutation(async ({ ctx }) => {
    await ctx.db.transaction(async (tx) => {
      await tx.update(operator).set({ logoId: null })
      await deleteUnusedLogos(tx)
    })
  }),
})

/** A logo stays for as long as the Operator or an issued Invoice points at it. */
async function deleteUnusedLogos(tx: Tx) {
  await tx
    .delete(logos)
    .where(
      and(
        notExists(tx.select({ one: sql`1` }).from(operator).where(eq(operator.logoId, logos.id))),
        notExists(tx.select({ one: sql`1` }).from(invoices).where(eq(invoices.logoId, logos.id))),
      ),
    )
}

const ranges = procedure.use(({ ctx, next }) =>
  next({ ctx: { ranges: numberRangeSettings(ctx.db, ctx) } }),
)

export const numberRangesRouter = router({
  /** Both ranges with their format and the number each hands out next. */
  list: ranges.query(({ ctx }) => ctx.ranges.list()),

  /** Sets format and start value of a range, for future numbers only. */
  save: ranges.input(numberRange).mutation(({ ctx, input }) => ctx.ranges.save(input)),
})
