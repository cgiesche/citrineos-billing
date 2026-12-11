import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { entriesOf } from '../../../test/support/zip.ts'
import { zip } from './zip.ts'

const at = new Date('2027-03-01T08:00:00Z')

describe('a ZIP archive', () => {
  const files = [
    { name: 'description.txt', content: Buffer.from('Über die Tabellen\n'.repeat(50)) },
    { name: 'invoices/RE-2027-0001.pdf', content: Buffer.from([0, 1, 2, 255, 254, 0, 37]) },
    { name: 'empty.csv', content: Buffer.alloc(0) },
  ]

  it('gives every file back byte for byte, under its name', () => {
    const entries = entriesOf(zip(files, at))
    expect([...entries.keys()]).toEqual(files.map((file) => file.name))
    for (const file of files) expect(entries.get(file.name)?.equals(file.content)).toBe(true)
  })

  it('is the same archive for the same files at the same time', () => {
    expect(zip(files, at).equals(zip(files, at))).toBe(true)
  })

  it('refuses two files of one name', () => {
    expect(() => zip([files[0], files[0]] as typeof files, at)).toThrow()
  })

  // Wherever the test runs with Info-ZIP at hand: an archiver of another make reads it too.
  it.skipIf(!hasUnzip())('is read by unzip', () => {
    const folder = mkdtempSync(join(tmpdir(), 'zip-test-'))
    try {
      const archive = join(folder, 'export.zip')
      writeFileSync(archive, zip(files, at))
      execFileSync('unzip', ['-q', archive, '-d', join(folder, 'out')])
      for (const file of files) {
        expect(readFileSync(join(folder, 'out', file.name)).equals(file.content)).toBe(true)
      }
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})

function hasUnzip() {
  try {
    execFileSync('unzip', ['-v'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}
