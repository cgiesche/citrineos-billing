import { inflateSync } from 'node:zlib'
import { extractText } from 'unpdf'

/** The text of a rendered PDF, with every run of white space as one space. */
export async function textOf(pdf: Buffer) {
  const { text } = await extractText(new Uint8Array(pdf), { mergePages: true })
  return text.replace(/\s+/g, ' ')
}

/**
 * How many rectangles a PDF draws. A QR code is drawn as some hundreds of
 * them, and nothing else on a document comes near that.
 */
export function rectanglesOf(pdf: Buffer) {
  let count = 0
  for (let at = pdf.indexOf('stream\n'); at >= 0; at = pdf.indexOf('stream\n', at + 1)) {
    const end = pdf.indexOf('endstream', at)
    try {
      const drawn = inflateSync(pdf.subarray(at + 7, end)).toString('latin1')
      count += drawn.split(' re\n').length - 1
    } catch {
      // Not a stream of drawing instructions.
    }
  }
  return count
}

/** Whether a PDF shows a QR code. */
export const showsQrCode = (pdf: Buffer) => rectanglesOf(pdf) > 300
