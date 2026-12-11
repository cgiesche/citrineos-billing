import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fictional } from '../../../test/support/fictional-jurisdiction.ts'
import { languages } from '../../shared/i18n/index.ts'
import { germany } from './germany.ts'
import { jurisdictions } from './index.ts'
import { type Jurisdiction, referenceValueSeriesOf } from './jurisdiction.ts'

const source = fileURLToPath(new URL('../..', import.meta.url))

/** Every source file of the service and the web UI that is not a test. */
function sourceFiles(folder = source): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name)
    if (entry.isDirectory()) return sourceFiles(file)
    return /\.tsx?$/.test(entry.name) && !entry.name.includes('.test.') ? [file] : []
  })
}

describe('the Jurisdiction seam', () => {
  it('is the only way to Germany: nothing but the list of Jurisdictions imports the module', () => {
    const importers = sourceFiles()
      .filter((file) => /from '[^']*\/germany\.ts'/.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(source, file))

    expect(importers).toEqual(['server/jurisdiction/index.ts'])
  })

  it('keeps German law out of the core: no German Tax Regime, identifier or paragraph outside the module', () => {
    const german =
      /UStG|UStDV|§|steuernummer|ustIdNr|kleinunternehmer|regularVat|strompreispauschale/i
    const holders = sourceFiles()
      .filter((file) => !file.includes(`${path.sep}i18n${path.sep}`))
      .filter((file) => german.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(source, file))

    expect(holders).toEqual(['server/jurisdiction/germany.ts'])
  })

  it('ships Germany as the one Jurisdiction of the product', () => {
    expect(jurisdictions).toEqual({ DE: germany })
  })
})

describe.each([
  ['Germany', germany],
  ['the fictional Jurisdiction', fictional],
])('%s', (_name, jurisdiction: Jurisdiction) => {
  /** Every legally fixed text, written out with sample values, by language. */
  const legalTexts = (language: (typeof languages)[number]) => [
    ...jurisdiction.taxRegimes.flatMap((regime) => [
      regime.name[language],
      ...(regime.notice ? [regime.notice[language]] : []),
    ]),
    ...jurisdiction.operatorTaxIdentifiers.map(({ label }) => label[language]),
    ...jurisdiction.customerTaxIdentifiers.map(({ label }) => label[language]),
    jurisdiction.cancellationInvoice.title[language],
    jurisdiction.cancellationInvoice.statement[language]({ number: 'N-1', date: '1.1.2027' }),
    ...jurisdiction.statutoryCostBases.flatMap((costBasis) => [
      costBasis.name[language],
      costBasis.text[language](2026, '0,34'),
    ]),
    jurisdiction.chargingReceipt.notAnInvoice[language],
    jurisdiction.chargingReceipt.replacementNote[language]({ number: 'N-1', date: '1.1.2027' }),
    jurisdiction.disclosureText[language]({
      name: 'SIM-16',
      meterSerialNumber: null,
      meteringStatement: 'notStated',
    }),
    ...referenceValueSeriesOf(jurisdiction).map((series) => series.name[language]),
  ]

  it('has every legally fixed text in every offered language', () => {
    for (const language of languages) {
      for (const text of legalTexts(language)) expect(text.trim()).not.toBe('')
    }
  })

  it('names its Reference Value series apart, so that an Override finds its own', () => {
    const keys = referenceValueSeriesOf(jurisdiction).map((series) => series.key)

    expect(new Set(keys).size).toBe(keys.length)
  })

  it('dates the values of a series by calendar year from a 1 January', () => {
    for (const series of referenceValueSeriesOf(jurisdiction)) {
      if (series.dating !== 'calendarYear') continue
      for (const { validFrom } of series.shipped) expect(validFrom).toMatch(/-01-01$/)
    }
  })
})

describe('Germany', () => {
  it('ships the Reference Values of spec section 13.3', () => {
    expect(
      referenceValueSeriesOf(germany).map(({ key, shipped }) => [key, shipped.map((v) => v.value)]),
    ).toEqual([
      ['vatRate', [1900]],
      ['strompreispauschale', [3400]],
      ['retentionInvoice', [8]],
      ['retentionChargingReceipt', [6]],
    ])
  })

  it('names the correction document Stornorechnung, and words it as spec section 13.4 does', () => {
    expect(germany.cancellationInvoice.title).toEqual({
      de: 'Stornorechnung',
      en: 'Cancellation Invoice',
    })
    expect(
      germany.cancellationInvoice.statement.de({ number: 'RE-2026-0001', date: '11.12.2026' }),
    ).toBe(
      'Stornorechnung zur Rechnung Nr. RE-2026-0001 vom 11.12.2026. Sie hebt die genannte Rechnung vollständig auf.',
    )
  })

  it('lets a Receipt Period reach the end of its calendar year and no further', () => {
    expect(germany.chargingReceipt.lastDayOfReceiptPeriod('2026-03-15')).toBe('2026-12-31')
  })

  it('puts no constraint on a number format', () => {
    expect(germany.acceptsNumberFormat('invoice', { prefix: '', withYear: false })).toBe(true)
  })
})
