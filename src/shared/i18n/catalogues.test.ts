import { describe, expect, it } from 'vitest'
import { de } from './de.ts'
import { en } from './en.ts'

/** Every text of a catalogue by its dotted key. */
function textsOf(catalogue: object, prefix = ''): Map<string, string> {
  const texts = new Map<string, string>()
  for (const [key, value] of Object.entries(catalogue)) {
    if (typeof value === 'string') texts.set(prefix + key, value)
    else for (const [name, text] of textsOf(value, `${prefix}${key}.`)) texts.set(name, text)
  }
  return texts
}

/** The values a text takes, e.g. `count` of `{{count}}`. */
const valuesOf = (text: string) =>
  [...text.matchAll(/\{\{\s*([^},\s]+)/g)]
    .map(([, name]) => name)
    .sort()
    .join()

/** The key of a text without its plural form: `lines_one` and `lines_other` are one text. */
const withoutPlural = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, '')

describe('the message catalogues', () => {
  const german = textsOf(de)
  const english = textsOf(en)

  it('hold the same texts in German and English', () => {
    const germanKeys = new Set([...german.keys()].map(withoutPlural))
    const englishKeys = new Set([...english.keys()].map(withoutPlural))
    expect([...germanKeys].filter((key) => !englishKeys.has(key))).toEqual([])
    expect([...englishKeys].filter((key) => !germanKeys.has(key))).toEqual([])
  })

  it('leave no text empty', () => {
    const empty = (texts: Map<string, string>) =>
      [...texts].filter(([, text]) => text.trim() === '').map(([key]) => key)
    expect(empty(german)).toEqual([])
    expect(empty(english)).toEqual([])
  })

  it('fill the same values into a text in both languages', () => {
    const differing = [...german]
      .filter(
        ([key, text]) => english.has(key) && valuesOf(text) !== valuesOf(english.get(key) ?? ''),
      )
      .map(([key]) => key)
    expect(differing).toEqual([])
  })
})
