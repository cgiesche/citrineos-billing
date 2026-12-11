import { crc32, deflateRawSync } from 'node:zlib'

/**
 * A ZIP archive of files held in memory, written without a library: deflated
 * entries, UTF-8 names, no ZIP64. Every entry carries the one time `at`, in
 * UTC, so the same files at the same time give the same archive.
 */

export type ZipFile = { name: string; content: Buffer }

/** A document number as the name of its PDF: whatever a file system could trip over becomes `_`. */
export const pdfFileNameOf = (number: string) => `${number.replaceAll(/[^A-Za-z0-9._-]/g, '_')}.pdf`

/** What the format holds without ZIP64. */
const MAX_ENTRIES = 0xffff
const MAX_BYTES = 0xffffffff

export function zip(files: readonly ZipFile[], at: Date): Buffer {
  if (files.length > MAX_ENTRIES) throw new Error('too many files for one ZIP archive')
  if (new Set(files.map((file) => file.name)).size !== files.length) {
    throw new Error('two files of a ZIP archive have the same name')
  }
  // MS-DOS date and time: years from 1980, seconds in steps of two.
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1)
  const date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate()

  const parts: Buffer[] = []
  const directory: Buffer[] = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8')
    const deflated = deflateRawSync(file.content)
    // A PDF is compressed already: where deflating gains nothing the file is stored.
    const stored = deflated.length >= file.content.length
    const data = stored ? file.content : deflated

    /** What the local header and the central directory say alike. */
    const common = Buffer.alloc(26)
    common.writeUInt16LE(20, 0) // version needed: 2.0
    common.writeUInt16LE(0x0800, 2) // flags: the name is UTF-8
    common.writeUInt16LE(stored ? 0 : 8, 4)
    common.writeUInt16LE(time, 6)
    common.writeUInt16LE(date, 8)
    common.writeUInt32LE(crc32(file.content), 10)
    common.writeUInt32LE(data.length, 14)
    common.writeUInt32LE(file.content.length, 18)
    common.writeUInt16LE(name.length, 22)
    common.writeUInt16LE(0, 24) // no extra field

    const local = Buffer.alloc(4)
    local.writeUInt32LE(0x04034b50, 0)
    parts.push(local, common, name, data)

    const central = Buffer.alloc(6)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4) // version made by: 2.0, MS-DOS attributes
    // No comment, disk 0, no internal and no external attributes, then the offset.
    const rest = Buffer.alloc(14)
    rest.writeUInt32LE(offset, 10)
    directory.push(central, common, rest, name)

    offset += 4 + common.length + name.length + data.length
  }

  const directorySize = directory.reduce((sum, part) => sum + part.length, 0)
  if (offset + directorySize > MAX_BYTES) throw new Error('too large for one ZIP archive')
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directorySize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, ...directory, end])
}
