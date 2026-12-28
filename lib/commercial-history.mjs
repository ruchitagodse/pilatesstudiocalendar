// Shared read-only migration analysis. Never infer dates from Slot dates or MOVE successors.
const validId = value => typeof value === "string" && /^[A-Za-z0-9_-]+$/.test(value);
function instant(value) {
  if (!value || typeof value.toDate !== "function") return null;
  const date = value.toDate();
  return Number.isFinite(date.getTime()) ? date : null;
}
function month(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(date);
  return `${parts.find(p => p.type === "year").value}-${parts.find(p => p.type === "month").value}`;
}

/** Input records include an id; reservations use a tenant-relative subscription/ledger key. */
export function analyzeCommercialHistory({ members, bookings, reservations, studioId = undefined }) {
  const exceptions = [], monthly = {}, attributions = [];
  const records = new Map(bookings.map(record => [record.id, record]));
  const ledger = new Map(reservations.map(record => [`${record.ownerSubscriptionId ?? record.subscriptionId}/${record.id}`, record]));
  const visited = new Set(), funding = new Set();
  const fail = (bookingId, code) => exceptions.push({ bookingId, code });
  for (const root of bookings.filter(record => record.rescheduledFromBookingId === undefined)) {
    const chain = [], seen = new Set();
    let current = root, invalid = false;
    while (current) {
      if (seen.has(current.id) || visited.has(current.id)) { fail(root.id, "INVALID_RESCHEDULE_CHAIN"); invalid = true; break; }
      seen.add(current.id); visited.add(current.id); chain.push(current);
      if (!validId(current.slotId) || current.customerUid !== root.customerUid || current.subscriptionId !== root.subscriptionId || current.reservationLedgerId !== root.reservationLedgerId) { fail(root.id, "FUNDING_MISMATCH"); invalid = true; break; }
      if (current.rescheduledToBookingId === undefined) {
        if (current.rescheduledAt !== undefined || current.rescheduleOperationId !== undefined) { fail(root.id, "INCOMPLETE_RESCHEDULE"); invalid = true; }
        break;
      }
      const next = records.get(current.rescheduledToBookingId);
      if (current.status !== "cancelled-free" || !next || next.rescheduledFromBookingId !== current.id || !validId(current.rescheduleOperationId) || next.operationId !== current.rescheduleOperationId) {
        fail(root.id, "INVALID_RESCHEDULE_LINK"); invalid = true; break;
      }
      current = next;
    }
    const key = `${root.subscriptionId}/${root.reservationLedgerId}`, reservation = ledger.get(key);
    if (!validId(root.customerUid) || !validId(root.subscriptionId) || !validId(root.reservationLedgerId) || !validId(root.slotId) || !reservation || reservation.action !== "reservation" || reservation.amount !== -1 || reservation.referenceId !== root.id || (reservation.slotId !== undefined && reservation.slotId !== root.slotId) || (reservation.customerUid !== undefined && reservation.customerUid !== root.customerUid) || (reservation.subscriptionId !== undefined && reservation.subscriptionId !== root.subscriptionId) || (studioId !== undefined && reservation.studioId !== undefined && reservation.studioId !== studioId) || funding.has(key)) {
      fail(root.id, "INVALID_RESERVATION_EVIDENCE"); invalid = true;
    }
    funding.add(key);
    const stored = root.commercialAttribution;
    const confirmedAt = instant(stored === undefined ? root.confirmedAt : stored?.originalConfirmedAt);
    const timezone = stored === undefined ? root.timezone : stored?.timezone;
    let confirmationMonth;
    try {
      if (!confirmedAt || typeof timezone !== "string" || !timezone) throw new Error();
      confirmationMonth = month(confirmedAt, timezone);
      if (stored !== undefined && (stored?.schemaVersion !== 1 || stored.rootBookingId !== root.id || stored.confirmationMonth !== confirmationMonth || instant(root.confirmedAt)?.getTime() !== confirmedAt.getTime())) throw new Error();
      for (const node of chain) if (node.commercialAttribution !== undefined) {
        const a = node.commercialAttribution;
        if (a?.schemaVersion !== 1 || a.rootBookingId !== root.id || a.confirmationMonth !== confirmationMonth || a.timezone !== timezone || instant(a.originalConfirmedAt)?.getTime() !== confirmedAt.getTime()) throw new Error();
      }
    } catch { fail(root.id, "AMBIGUOUS_CONFIRMATION_ATTRIBUTION"); invalid = true; }
    const leaf = chain.at(-1);
    if (!leaf || !["confirmed", "attended", "no-show", "cancelled-free", "cancelled-late", "voided"].includes(leaf.status)) {
      fail(root.id, "UNKNOWN_BOOKING_OUTCOME"); invalid = true;
    }
    if (invalid) continue;
    const counted = ["confirmed", "attended", "no-show"].includes(leaf.status);
    monthly[confirmationMonth] = (monthly[confirmationMonth] ?? 0) + Number(counted);
    attributions.push({ rootBookingId: root.id, bookingIds: chain.map(record => record.id), originalConfirmedAt: confirmedAt.toISOString(), confirmationMonth, timezone, counted });
  }
  for (const booking of bookings) if (!visited.has(booking.id)) fail(booking.id, "ORPHAN_OR_CYCLIC_LINEAGE");
  return {
    migrationState: exceptions.length ? "pending_migration" : "review_required",
    enforcementEnabled: false,
    activeCustomers: members.filter(record => record.status === "active" && Array.isArray(record.roles) && record.roles.includes("customer")).length,
    activeTrainers: members.filter(record => record.status === "active" && Array.isArray(record.roles) && record.roles.includes("trainer")).length,
    // Never publish a partial total or an apparently complete partial attribution set.
    monthlyActiveBookings: exceptions.length ? null : monthly,
    attributions: exceptions.length ? null : attributions,
    exceptions,
  };
}
