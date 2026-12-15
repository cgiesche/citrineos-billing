-- Written by hand: a change to a Station or its Location no longer raises a
-- Discrepancy (ADR 0013). The ones already raised end here, also where the
-- Transaction has gone from CitrineOS and no sync would look at it again.
UPDATE "discrepancies" SET "ended_at" = now()
WHERE "ended_at" IS NULL AND "cause" = 'sync' AND "field" IN (
  'citrineosStationId', 'stationName', 'meterSerialNumber',
  'locationName', 'locationStreet', 'locationPostalCode', 'locationCity', 'locationCountry'
);
