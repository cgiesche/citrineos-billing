/**
 * What the simulated Stations do during a fixture capture. Everything here is
 * invented: names, tokens, serial numbers and the Location belong to no real
 * person or site.
 *
 * The cases, by what the adapter work needs to see (issue "Fixture capture",
 * spec sections 3.3 and 19.1):
 *
 * - a finished OCPP 1.6 Transaction started with a known Authorization
 * - an OCPP 1.6 start with a token unknown to CitrineOS (UA-1)
 * - a finished OCPP 2.0.1 Transaction started with a known Authorization (UA-2)
 * - a finished OCPP 2.0.1 Transaction started with a token unknown to CitrineOS (UA-1)
 * - a Transaction that is still running, one per protocol
 * - an Authorization with a `name` entry in `additionalInfo` and one without
 */
import { connectStation, type OcppProtocol, type SimulatedStation } from './station-simulator.ts'

export const cast = {
  location: {
    name: 'Musterhof',
    address: 'Musterstraße 1',
    city: 'Musterstadt',
    postalCode: '12345',
    state: '',
    country: 'DE',
    timeZone: 'Europe/Berlin',
    // The centre of Germany as a stand-in; CitrineOS requires coordinates.
    coordinates: { type: 'Point', coordinates: [10.4515, 51.1657] },
  },
  authorizations: {
    /** Known to CitrineOS, with a `name` entry in `additionalInfo`. */
    named: { idToken: '04A1B2C3D4E5F6', idTokenType: 'ISO14443', name: 'Testkarte Blau' },
    /** Known to CitrineOS, without `additionalInfo`. */
    unnamed: { idToken: '04F6E5D4C3B2A1', idTokenType: 'ISO14443' },
  },
  /** Never created in CitrineOS. */
  unknownToken: 'DEADBEEF000001',
  stations: {
    ocpp16: { name: 'SIM-16', protocol: 'ocpp1.6', meterSerialNumber: 'SIM-METER-16-0001' },
    ocpp201: { name: 'SIM-201', protocol: 'ocpp2.0.1' },
  },
  transactions: {
    ocpp201Known: '3f1c2a50-0000-4000-8000-000000000001',
    ocpp201UnknownToken: '3f1c2a50-0000-4000-8000-000000000002',
    ocpp201Running: '3f1c2a50-0000-4000-8000-000000000003',
  },
} as const

const ENERGY_REGISTER = 'Energy.Active.Import.Register'

/**
 * Plays every case against the CitrineOS at `ocppUrl`. The Stations stamp
 * their messages with times counted in minutes from `firstStart`, which has
 * to lie far enough in the past for the last message not to be in the future.
 */
export async function playScenarios(options: {
  ocppUrl: string
  firstStart: Date
  /** Runs once both Stations are known to CitrineOS and before any Transaction starts. */
  afterBoot: () => Promise<void>
}): Promise<void> {
  const at = (minutes: number) =>
    new Date(options.firstStart.getTime() + minutes * 60_000).toISOString()

  const connect = (station: { name: string; protocol: OcppProtocol }) =>
    connectStation({ url: options.ocppUrl, ...station })

  let station16: SimulatedStation | undefined
  let station201: SimulatedStation | undefined
  try {
    station16 = await connect(cast.stations.ocpp16)
    station201 = await connect(cast.stations.ocpp201)
    await station16.call('BootNotification', {
      chargePointVendor: 'Simulator',
      chargePointModel: 'Scripted 1.6',
      chargePointSerialNumber: 'SIM-16-0001',
      firmwareVersion: '1.0.0',
      meterSerialNumber: cast.stations.ocpp16.meterSerialNumber,
    })
    await station16.call('StatusNotification', {
      connectorId: 1,
      errorCode: 'NoError',
      status: 'Available',
      timestamp: at(-5),
    })
    // OCPP 2.0.1 has no meter serial number in its BootNotification.
    await station201.call('BootNotification', {
      reason: 'PowerUp',
      chargingStation: {
        vendorName: 'Simulator',
        model: 'Scripted 2.0.1',
        serialNumber: 'SIM-201-0001',
        firmwareVersion: '1.0.0',
      },
    })
    await station201.call('StatusNotification', {
      timestamp: at(-5),
      connectorStatus: 'Available',
      evseId: 1,
      connectorId: 1,
    })
    await options.afterBoot()

    // OCPP 1.6, known Authorization, finished: 7.25 kWh in 90 minutes.
    await runTransactionOcpp16(station16, {
      idTag: cast.authorizations.named.idToken,
      readingsWh: [1_500_000, 1_502_400, 1_504_900, 1_507_250],
      times: [at(0), at(30), at(60), at(90)],
      stop: true,
    })

    // OCPP 1.6, token unknown to CitrineOS: the Station starts regardless of
    // the refused Authorize, as one with a stale local list would.
    await station16.call('Authorize', { idTag: cast.unknownToken })
    const refusedStart = await station16.call<{ transactionId?: number }>('StartTransaction', {
      connectorId: 1,
      idTag: cast.unknownToken,
      meterStart: 1_507_250,
      timestamp: at(100),
    })
    // A Station that got no transaction id back has none to report.
    const refusedId = refusedStart.transactionId ?? 0
    await station16.call('MeterValues', {
      connectorId: 1,
      transactionId: refusedId,
      meterValue: [
        {
          timestamp: at(115),
          sampledValue: [
            {
              value: '1508300',
              context: 'Sample.Periodic',
              measurand: ENERGY_REGISTER,
              unit: 'Wh',
            },
          ],
        },
      ],
    })
    await station16.call('StopTransaction', {
      transactionId: refusedId,
      meterStop: 1_509_250,
      timestamp: at(130),
      reason: 'Local',
    })

    // OCPP 2.0.1, known Authorization, finished: 11.5 kWh in 120 minutes.
    await runTransactionOcpp201(station201, {
      transactionId: cast.transactions.ocpp201Known,
      idToken: cast.authorizations.unnamed.idToken,
      readingsWh: [820_000, 823_800, 827_700, 831_500],
      times: [at(10), at(50), at(90), at(130)],
      stop: true,
    })

    // OCPP 2.0.1, token unknown to CitrineOS, finished: 3 kWh in 40 minutes.
    await station201.call('Authorize', {
      idToken: { idToken: cast.unknownToken, type: 'ISO14443' },
    })
    await runTransactionOcpp201(station201, {
      transactionId: cast.transactions.ocpp201UnknownToken,
      idToken: cast.unknownToken,
      readingsWh: [831_500, 833_000, 834_500],
      times: [at(140), at(160), at(180)],
      stop: true,
    })

    // Still running when the capture reads, one per protocol. They come last:
    // CitrineOS ends other running Transactions at an EVSE when a new one starts.
    await runTransactionOcpp16(station16, {
      idTag: cast.authorizations.named.idToken,
      readingsWh: [1_509_250, 1_511_000],
      times: [at(190), at(210)],
      stop: false,
    })
    await runTransactionOcpp201(station201, {
      transactionId: cast.transactions.ocpp201Running,
      idToken: cast.authorizations.unnamed.idToken,
      readingsWh: [834_500, 836_100],
      times: [at(190), at(210)],
      stop: false,
    })
  } finally {
    await station16?.disconnect()
    await station201?.disconnect()
  }
}

type SimulatedTransaction = {
  /** Energy register readings in Wh: the first at the start, the last at the stop or latest sample. */
  readingsWh: readonly number[]
  /** One time per reading. */
  times: readonly string[]
  /** Whether the Transaction ends; otherwise it is left running. */
  stop: boolean
}

function samples(transaction: SimulatedTransaction) {
  return transaction.readingsWh.map((wh, index) => {
    const time = transaction.times[index]
    if (!time) throw new Error('A simulated Transaction needs one time per reading')
    return { wh, time, isFirst: index === 0, isLast: index === transaction.readingsWh.length - 1 }
  })
}

async function runTransactionOcpp16(
  station: SimulatedStation,
  transaction: SimulatedTransaction & { idTag: string },
) {
  let transactionId: number | undefined
  for (const sample of samples(transaction)) {
    if (sample.isFirst) {
      await station.call('Authorize', { idTag: transaction.idTag })
      const started = await station.call<{ transactionId?: number }>('StartTransaction', {
        connectorId: 1,
        idTag: transaction.idTag,
        meterStart: sample.wh,
        timestamp: sample.time,
      })
      transactionId = started.transactionId
      if (transactionId === undefined) throw new Error('CitrineOS gave no transaction id')
    } else if (sample.isLast && transaction.stop) {
      await station.call('StopTransaction', {
        transactionId,
        idTag: transaction.idTag,
        meterStop: sample.wh,
        timestamp: sample.time,
        reason: 'Local',
      })
    } else {
      await station.call('MeterValues', {
        connectorId: 1,
        transactionId,
        meterValue: [
          {
            timestamp: sample.time,
            sampledValue: [
              {
                value: String(sample.wh),
                context: 'Sample.Periodic',
                measurand: ENERGY_REGISTER,
                unit: 'Wh',
              },
            ],
          },
        ],
      })
    }
  }
}

async function runTransactionOcpp201(
  station: SimulatedStation,
  transaction: SimulatedTransaction & { transactionId: string; idToken: string },
) {
  let seqNo = 0
  for (const sample of samples(transaction)) {
    const ends = sample.isLast && transaction.stop
    const meterValue = (context: string) => [
      {
        timestamp: sample.time,
        sampledValue: [
          {
            value: sample.wh,
            context,
            measurand: ENERGY_REGISTER,
            unitOfMeasure: { unit: 'Wh' },
          },
        ],
      },
    ]
    if (sample.isFirst) {
      await station.call('TransactionEvent', {
        eventType: 'Started',
        timestamp: sample.time,
        triggerReason: 'Authorized',
        seqNo: seqNo++,
        transactionInfo: { transactionId: transaction.transactionId, chargingState: 'Charging' },
        idToken: { idToken: transaction.idToken, type: 'ISO14443' },
        evse: { id: 1, connectorId: 1 },
        meterValue: meterValue('Transaction.Begin'),
      })
    } else if (ends) {
      await station.call('TransactionEvent', {
        eventType: 'Ended',
        timestamp: sample.time,
        triggerReason: 'StopAuthorized',
        seqNo: seqNo++,
        transactionInfo: {
          transactionId: transaction.transactionId,
          chargingState: 'EVConnected',
          stoppedReason: 'Local',
        },
        idToken: { idToken: transaction.idToken, type: 'ISO14443' },
        evse: { id: 1, connectorId: 1 },
        meterValue: meterValue('Transaction.End'),
      })
    } else {
      await station.call('TransactionEvent', {
        eventType: 'Updated',
        timestamp: sample.time,
        triggerReason: 'MeterValuePeriodic',
        seqNo: seqNo++,
        transactionInfo: { transactionId: transaction.transactionId, chargingState: 'Charging' },
        evse: { id: 1, connectorId: 1 },
        meterValue: meterValue('Sample.Periodic'),
      })
    }
  }
}
