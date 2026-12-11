import { crc32, inflateRawSync } from 'node:zlib'

/**
 * The files of a ZIP archive by name, in the order of its central directory.
 * Reads what the product writes: stored or deflated entries, no ZIP64. It
 * checks the CRC-32 of every file.
 */
export function entriesOf(archive: Buffer): Map<string, Buffer> {
  const end = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (end < 0) throw new Error('not a ZIP archive: no end of central directory')
  const count = archive.readUInt16LE(end + 10)
  let at = archive.readUInt32LE(end + 16)
  const entries = new Map<string, Buffer>()
  for (let index = 0; index < count; index++) {
    if (archive.readUInt32LE(at) !== 0x02014b50) throw new Error('broken central directory')
    const method = archive.readUInt16LE(at + 10)
    const expectedCrc = archive.readUInt32LE(at + 16)
    const compressedSize = archive.readUInt32LE(at + 20)
    const size = archive.readUInt32LE(at + 24)
    const nameLength = archive.readUInt16LE(at + 28)
    const extraLength = archive.readUInt16LE(at + 30)
    const commentLength = archive.readUInt16LE(at + 32)
    const local = archive.readUInt32LE(at + 42)
    const name = archive.subarray(at + 46, at + 46 + nameLength).toString('utf8')

    if (archive.readUInt32LE(local) !== 0x04034b50) throw new Error(`${name}: no local header`)
    const dataAt = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28)
    const data = archive.subarray(dataAt, dataAt + compressedSize)
    const content = method === 0 ? Buffer.from(data) : inflateRawSync(data)
    if (content.length !== size) throw new Error(`${name}: wrong size`)
    if (crc32(content) !== expectedCrc) throw new Error(`${name}: wrong CRC-32`)
    entries.set(name, content)
    at += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

/** A CSV file as rows of fields by column name (RFC 4180, as the product writes it). */
export function rowsOf(csvFile: Buffer): Record<string, string>[] {
  const text = csvFile.toString('utf8')
  const records: string[][] = []
  let record: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index] as string
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"'
        index++
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      record.push(field)
      field = ''
    } else if (char === '\r' && text[index + 1] === '\n') {
      record.push(field)
      records.push(record)
      record = []
      field = ''
      index++
    } else field += char
  }
  if (field !== '' || record.length > 0) throw new Error('the last line of the CSV does not end')
  const [header, ...rows] = records
  if (!header) throw new Error('the CSV has no header line')
  return rows.map((row) => {
    if (row.length !== header.length) throw new Error('a CSV row has another number of fields')
    return Object.fromEntries(header.map((name, column) => [name, row[column] as string]))
  })
}
