import { describe, expect, it } from 'vitest'
import { germany } from './germany.ts'

// The German disclosure texts as spec section 13.4 decided them, word for word.
describe('the disclosure text of a Station', () => {
  const station = { name: 'SIM-16', meterSerialNumber: '1EBZ0100123456' }
  const unnumbered = { name: 'SIM-16', meterSerialNumber: null }

  it('says for "not stated" where the quantities come from', () => {
    expect(germany.disclosureText.de({ ...station, meteringStatement: 'notStated' })).toBe(
      'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des Zählers der Ladestation SIM-16 (Zählernummer 1EBZ0100123456). Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen.',
    )
  })

  it('leaves the bracket out for "not stated" without a meter serial number', () => {
    expect(germany.disclosureText.de({ ...unnumbered, meteringStatement: 'notStated' })).toBe(
      'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des Zählers der Ladestation SIM-16. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen.',
    )
  })

  it('names the conformity-assessed meter and says that there are no signed records', () => {
    expect(
      germany.disclosureText.de({ ...station, meteringStatement: 'conformityAssessedMeter' }),
    ).toBe(
      'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des konformitätsbewerteten Zählers (MID) der Ladestation SIM-16 (Zählernummer 1EBZ0100123456). Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen. Signierte Messdatensätze liegen nicht vor.',
    )
  })

  it('leaves the bracket out for a conformity-assessed meter without a meter serial number', () => {
    expect(
      germany.disclosureText.de({ ...unnumbered, meteringStatement: 'conformityAssessedMeter' }),
    ).toBe(
      'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des konformitätsbewerteten Zählers (MID) der Ladestation SIM-16. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen. Signierte Messdatensätze liegen nicht vor.',
    )
  })

  it('offers the signed records on request for "signed records"', () => {
    expect(germany.disclosureText.de({ ...station, meteringStatement: 'signedRecords' })).toBe(
      'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des Zählers der Ladestation SIM-16 (Zählernummer 1EBZ0100123456). Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen. Signierte Messdatensätze der Ladestation stellt der Betreiber auf Anfrage bereit.',
    )
  })

  it('leaves the bracket out for "signed records" without a meter serial number', () => {
    expect(germany.disclosureText.de({ ...unnumbered, meteringStatement: 'signedRecords' })).toBe(
      'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des Zählers der Ladestation SIM-16. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen. Signierte Messdatensätze der Ladestation stellt der Betreiber auf Anfrage bereit.',
    )
  })

  it('never claims conformity with calibration law', () => {
    for (const meteringStatement of [
      'notStated',
      'conformityAssessedMeter',
      'signedRecords',
    ] as const) {
      const text = germany.disclosureText.de({ ...station, meteringStatement })
      expect(text).not.toMatch(/eichrecht|geeicht|MessEG|MessEV/i)
    }
  })
})
