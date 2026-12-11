import { describe, expect, it } from 'vitest'
import { registerReadings } from './register-readings.ts'

const at = (time: string) => new Date(`2027-01-05T${time}Z`)
const register = (value: unknown, more: Record<string, unknown> = {}) => ({
  value,
  measurand: 'Energy.Active.Import.Register',
  unitOfMeasure: { unit: 'Wh', multiplier: 0 },
  ...more,
})

describe('the start and end readings of an OCPP 2.0.1 Transaction', () => {
  it('are the first and the last energy register value by time, picked from an unordered list', () => {
    expect(
      registerReadings([
        { timestamp: at('11:00:00'), sampledValue: [register(823_800)] },
        { timestamp: at('12:00:00'), sampledValue: [register(831_500)] },
        { timestamp: at('10:00:00'), sampledValue: [register(820_000)] },
        { timestamp: at('11:30:00'), sampledValue: [register(827_700)] },
      ]),
    ).toEqual({ meterStartWh: 820_000, meterStopWh: 831_500 })
  })

  it('do not depend on the context a Station gives its values', () => {
    expect(
      registerReadings([
        {
          timestamp: at('12:00:00'),
          sampledValue: [register(831_500, { context: 'Sample.Periodic' })],
        },
        {
          timestamp: at('11:00:00'),
          sampledValue: [register(823_800, { context: 'Transaction.Begin' })],
        },
        {
          timestamp: at('10:00:00'),
          sampledValue: [register(820_000, { context: 'Sample.Clock' })],
        },
      ]),
    ).toEqual({ meterStartWh: 820_000, meterStopWh: 831_500 })
  })

  it('are taken from the energy register among the other values of a message', () => {
    expect(
      registerReadings([
        {
          timestamp: at('10:00:00'),
          sampledValue: [
            { value: 11_000, measurand: 'Power.Active.Import', unitOfMeasure: { unit: 'W' } },
            register(100, { phase: 'L1' }),
            register(5, { location: 'Inlet' }),
            register(820_000),
            { value: 40, measurand: 'Energy.Active.Import.Interval' },
          ],
        },
        {
          timestamp: at('12:00:00'),
          sampledValue: [
            { value: 0, measurand: 'Power.Active.Import', unitOfMeasure: { unit: 'W' } },
            register(831_500, { location: 'Outlet' }),
          ],
        },
        // Later than every register value, and no register value itself.
        { timestamp: at('12:30:00'), sampledValue: [{ value: 80, measurand: 'SoC' }] },
      ]),
    ).toEqual({ meterStartWh: 820_000, meterStopWh: 831_500 })
  })

  it('read a value without measurand and unit as the energy register in Wh, as OCPP defines it', () => {
    expect(
      registerReadings([
        { timestamp: at('10:00:00'), sampledValue: [{ value: 820_000 }] },
        { timestamp: at('12:00:00'), sampledValue: [{ value: 831_500, unitOfMeasure: {} }] },
      ]),
    ).toEqual({ meterStartWh: 820_000, meterStopWh: 831_500 })
  })

  it.each([
    ['kWh', { unit: 'kWh' }, 820.123, 820_123],
    ['kWh with a multiplier', { unit: 'kWh', multiplier: -1 }, 8201.23, 820_123],
    ['Wh with a multiplier', { unit: 'Wh', multiplier: 3 }, 820.123, 820_123],
    ['Wh without a multiplier', { unit: 'Wh' }, 820_123, 820_123],
  ])('are converted to whole Wh from %s', (_, unitOfMeasure, value, expected) => {
    expect(
      registerReadings([
        { timestamp: at('10:00:00'), sampledValue: [register(0)] },
        { timestamp: at('12:00:00'), sampledValue: [register(value, { unitOfMeasure })] },
      ]),
    ).toEqual({ meterStartWh: 0, meterStopWh: expected })
  })

  it.each([
    ['is no whole number of Wh', register(831_500.5)],
    [
      'is in a unit that is no energy unit of OCPP',
      register(831, { unitOfMeasure: { unit: 'MJ' } }),
    ],
    ['is no number', register('831500')],
    ['is negative', register(-1)],
  ])('lack the reading whose register value %s', (_, last) => {
    expect(
      registerReadings([
        { timestamp: at('10:00:00'), sampledValue: [register(820_000)] },
        { timestamp: at('11:00:00'), sampledValue: [register(823_800)] },
        { timestamp: at('12:00:00'), sampledValue: [last] },
      ]),
    ).toEqual({ meterStartWh: 820_000, meterStopWh: null })
  })

  it.each([
    ['there are no meter values', []],
    [
      'no meter value holds an energy register value',
      [
        { timestamp: at('10:00:00'), sampledValue: [{ value: 1, measurand: 'SoC' }] },
        { timestamp: at('12:00:00'), sampledValue: [{ value: 80, measurand: 'SoC' }] },
      ],
    ],
    [
      'there is only one energy register value',
      [{ timestamp: at('10:00:00'), sampledValue: [register(820_000)] }],
    ],
    [
      'all energy register values are of the same moment',
      [
        { timestamp: at('10:00:00'), sampledValue: [register(820_000)] },
        { timestamp: at('10:00:00'), sampledValue: [register(831_500)] },
      ],
    ],
    [
      'an energy register value has no time',
      [
        { timestamp: at('10:00:00'), sampledValue: [register(820_000)] },
        { timestamp: null, sampledValue: [register(823_800)] },
        { timestamp: at('12:00:00'), sampledValue: [register(831_500)] },
      ],
    ],
    [
      'the values of a message are no list',
      [
        { timestamp: at('10:00:00'), sampledValue: [register(820_000)] },
        { timestamp: at('11:00:00'), sampledValue: 'unreadable' },
        { timestamp: at('12:00:00'), sampledValue: [register(831_500)] },
      ],
    ],
  ])('are both missing when %s', (_, meterValues) => {
    expect(registerReadings(meterValues)).toEqual({ meterStartWh: null, meterStopWh: null })
  })

  it('lack the reading of a moment for which the Station reported two different register values', () => {
    expect(
      registerReadings([
        { timestamp: at('10:00:00'), sampledValue: [register(820_000)] },
        { timestamp: at('12:00:00'), sampledValue: [register(831_500)] },
        { timestamp: at('12:00:00'), sampledValue: [register(831_400)] },
      ]),
    ).toEqual({ meterStartWh: 820_000, meterStopWh: null })
  })

  it('take a register value reported twice for the same moment once', () => {
    expect(
      registerReadings([
        { timestamp: at('10:00:00'), sampledValue: [register(820_000)] },
        { timestamp: at('10:00:00'), sampledValue: [register(820_000)] },
        { timestamp: at('12:00:00'), sampledValue: [register(831_500)] },
      ]),
    ).toEqual({ meterStartWh: 820_000, meterStopWh: 831_500 })
  })
})
