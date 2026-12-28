import { expect } from "vitest";
import type { Firestore } from "firebase-admin/firestore";

/** Entry-point regression assertion, independent of shared metering internals. */
export async function assertMeteredRoot(db: Firestore, root: string, bookingId: string, counted = true) {
  const booking = (await db.doc(`${root}/bookings/${bookingId}`).get()).data()!;
  expect(booking.commercialAttribution).toMatchObject({ schemaVersion: 1, rootBookingId: bookingId });
  expect(booking.commercialContribution).toMatchObject({ schemaVersion: 1, counted });
  const month = (await db.doc(`${root}/bookingUsage/${booking.commercialAttribution.confirmationMonth}`).get()).data()!;
  expect(month.activeBookings).toBeGreaterThanOrEqual(counted ? 1 : 0);
  return month;
}
