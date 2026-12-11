import { describe, expect, it } from 'vitest'
import { fictional } from '../../../test/support/fictional-jurisdiction.ts'
import { germany } from '../jurisdiction/germany.ts'
import { lineTaxOn, missingInvoiceFields, taxRegimeOn } from './tax.ts'

describe('the Tax Regime', () => {
  it('is the first one of the Jurisdiction while the Operator has chosen none', () => {
    expect(taxRegimeOn(fictional, [], '2026-12-11').code).toBe('standard')
    expect(taxRegimeOn(germany, [], '2026-12-11').code).toBe('regularVat')
  })

  it('is a dated setting: a choice holds from its day until the next one begins', () => {
    const settings = [
      { validFrom: '2027-01-01', taxRegime: 'levyFree' },
      { validFrom: '2028-01-01', taxRegime: 'standard' },
    ]

    expect(taxRegimeOn(fictional, settings, '2026-12-31').code).toBe('standard')
    expect(taxRegimeOn(fictional, settings, '2027-01-01').code).toBe('levyFree')
    expect(taxRegimeOn(fictional, settings, '2027-12-31').code).toBe('levyFree')
    expect(taxRegimeOn(fictional, settings, '2028-01-01').code).toBe('standard')
  })
})

describe('the tax of a line', () => {
  const rules = { jurisdiction: fictional, taxRegimes: [], overrides: [] }

  it('is the VAT rate of the day the Transaction ended', () => {
    expect(lineTaxOn('2026-12-31', rules)).toEqual({
      taxRegime: 'standard',
      vatCategory: 'S',
      vatRateBasisPoints: 1000,
      vatRateOverrideId: null,
      vatRateMissing: false,
    })
    expect(lineTaxOn('2027-01-01', rules).vatRateBasisPoints).toBe(1250)
  })

  it('has no rate under a Tax Regime without VAT', () => {
    const levyFree = { ...rules, taxRegimes: [{ validFrom: '2026-12-01', taxRegime: 'levyFree' }] }

    expect(lineTaxOn('2026-12-11', levyFree)).toEqual({
      taxRegime: 'levyFree',
      vatCategory: 'O',
      vatRateBasisPoints: null,
      vatRateOverrideId: null,
      vatRateMissing: false,
    })
  })

  it('names the Override its rate came from', () => {
    const overridden = {
      ...rules,
      overrides: [{ id: 'o1', series: 'levyRate', validFrom: '2026-12-01', value: 700 }],
    }

    expect(lineTaxOn('2026-12-11', overridden)).toMatchObject({
      vatRateBasisPoints: 700,
      vatRateOverrideId: 'o1',
    })
  })

  it('lacks its rate where there is neither a shipped value nor an Override for the day', () => {
    expect(lineTaxOn('2025-12-31', rules)).toMatchObject({
      vatRateBasisPoints: null,
      vatRateMissing: true,
    })
  })

  it('needs no rate under a Tax Regime without VAT, shipped or not', () => {
    const levyFree = { ...rules, taxRegimes: [{ validFrom: '2025-01-01', taxRegime: 'levyFree' }] }

    expect(lineTaxOn('2025-12-31', levyFree).vatRateMissing).toBe(false)
  })
})

describe('the master data an Invoice lacks', () => {
  const nobody = { name: '', street: '', postalCode: '', city: '', country: '' }
  const somebody = {
    name: 'Erika Mustermann',
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
  }
  const missing = (
    jurisdiction: typeof fictional,
    regime: number,
    operator: typeof nobody & { taxIdentifiers: { scheme: string; value: string }[] },
    customer: typeof nobody,
  ) =>
    missingInvoiceFields(
      jurisdiction.taxRegimes[regime]?.mandatoryInvoiceFields ?? [],
      jurisdiction.operatorTaxIdentifiers,
      operator,
      customer,
    )

  it('is what the Tax Regime of the Jurisdiction makes mandatory, and nothing else', () => {
    expect(missing(fictional, 0, { ...nobody, taxIdentifiers: [] }, nobody)).toEqual([
      'operatorName',
      'operatorAddress',
      'customerName',
    ])
    expect(missing(fictional, 1, { ...nobody, taxIdentifiers: [] }, nobody)).toEqual([
      'operatorName',
      'operatorTaxIdentifier',
      'customerName',
    ])
    expect(missing(germany, 0, { ...nobody, taxIdentifiers: [] }, nobody)).toEqual([
      'operatorName',
      'operatorAddress',
      'operatorTaxIdentifier',
      'customerName',
      'customerAddress',
    ])
  })

  it('counts a tax identifier only under a scheme the Jurisdiction declares for the Operator', () => {
    const german = { ...somebody, taxIdentifiers: [{ scheme: 'steuernummer', value: '12/345' }] }

    expect(missing(germany, 0, german, somebody)).toEqual([])
    expect(missing(fictional, 1, german, somebody)).toEqual(['operatorTaxIdentifier'])
    expect(
      missing(
        fictional,
        1,
        { ...somebody, taxIdentifiers: [{ scheme: 'registryNumber', value: 'R-1' }] },
        somebody,
      ),
    ).toEqual([])
  })

  it('is the same under both German Tax Regimes: the reduced list needs the same master data', () => {
    expect(germany.taxRegimes[1]?.mandatoryInvoiceFields).toEqual(
      germany.taxRegimes[0].mandatoryInvoiceFields,
    )
  })
})
