/**
 * IBAN and BIC as the settings accept them (spec section 6): an IBAN by its
 * shape and its checksum (ISO 13616, ISO 7064 mod 97-10), a BIC by its shape
 * (ISO 9362). Neither says that the account exists.
 */

/** An IBAN as stored: without spaces, in capitals. */
export const normalizeIban = (typed: string) => typed.replace(/\s+/g, '').toUpperCase()

/** Whether a normalized IBAN has the shape of one and a checksum that holds. */
export function isIban(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  // Country and check digits move to the end; a letter counts as 10 to 35.
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (letter) =>
    String(letter.charCodeAt(0) - 55),
  )
  let remainder = 0
  for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97
  return remainder === 1
}

/** Whether a BIC in capitals has 8 or 11 characters of the right kinds. */
export const isBic = (bic: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)
