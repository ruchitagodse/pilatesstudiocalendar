import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WaitlistManagement } from "../app/components/waitlist-management";

describe("waitlist page states", () => {
  it("labels page-local filters, true rank and accessible navigation", () => {
    const markup = renderToStaticMarkup(<WaitlistManagement entries={[{ id: "entry", slotId: "slot", customerUid: "customer", customer: "Later customer", email: "", className: "Reformer", localDate: "2026-11-05", startTime: "10:00", joinedAt: "05 Nov", position: 130 }]} timezone="Asia/Kolkata" after="previous" nextCursor="next" sectionClosed={false} />);
    expect(markup).toContain("Search this waitlist page");
    expect(markup).toContain("All sessions on this page");
    expect(markup).toContain("Queue position 130");
    expect(markup).toContain("First page");
    expect(markup).toContain("/studio/waitlist?after=next");
    expect(markup).toContain("Remove Later customer from Reformer waitlist");
  });

  it("keeps continuation available after closing a whole section", () => {
    const markup = renderToStaticMarkup(<WaitlistManagement entries={[]} timezone="Asia/Kolkata" nextCursor="next" sectionClosed />);
    expect(markup).toContain("No active entries on this page");
    expect(markup).toContain("Entries for classes that have started were closed");
    expect(markup).toContain("Next page");
    expect(markup).toContain("First page");
    expect(markup).not.toContain("No customers waiting");
  });

  it("shows the complete empty state without page controls for an empty queue", () => {
    const markup = renderToStaticMarkup(<WaitlistManagement entries={[]} timezone="Asia/Kolkata" nextCursor={null} sectionClosed={false} />);
    expect(markup).toContain("No customers waiting");
    expect(markup).not.toContain("Next page");
    expect(markup).not.toContain("First page");
  });
});
