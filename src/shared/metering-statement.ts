/**
 * The Metering Statement: the Operator's own declaration of how a Station
 * measures energy. A newly synced Station is "not stated".
 */
export const meteringStatements = ['signedRecords', 'conformityAssessedMeter', 'notStated'] as const
export type MeteringStatement = (typeof meteringStatements)[number]
