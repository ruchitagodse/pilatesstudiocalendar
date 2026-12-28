import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AttendanceRosterActions } from "../app/components/attendance-roster";

const pathname = "/trainer/slots/11111111-1111-4111-8111-111111111111";
const roster = {
  slotId: "11111111-1111-4111-8111-111111111111", window: "locked" as const, role: "trainer" as const,
  entries: [{ bookingId: "one", customerName: "Client One", customerEmail: "", status: "attended" as const }],
  nextCursor: "last-on-page", totalCount: 85,
};

describe("attendance roster page navigation", () => {
  it("keeps the class context in the next link and distinguishes page filters from class totals", () => {
    const html = renderToStaticMarkup(<AttendanceRosterActions roster={roster} paginationPath={pathname} />);
    expect(html).toContain(`${pathname}?after=last-on-page`);
    expect(html).toContain("85 in class");
    expect(html).toContain("Search and status filters apply to this page");
    expect(html).toContain("Filter customers on this roster page");
  });

  it("keeps small-class search unchanged and gives empty later pages a route back", () => {
    const small = renderToStaticMarkup(<AttendanceRosterActions roster={{ ...roster, nextCursor: null, totalCount: 1 }} paginationPath={pathname} />);
    expect(small).not.toContain("Search and status filters apply to this page");
    expect(small).toContain("Search roster clients");
    const empty = renderToStaticMarkup(<AttendanceRosterActions roster={{ ...roster, entries: [], after: "last-record", nextCursor: null }} paginationPath={pathname} />);
    expect(empty).toContain("No customers on this page");
    expect(empty).toContain("First page");
    expect(empty).not.toContain("There are no eligible bookings");
  });
});
