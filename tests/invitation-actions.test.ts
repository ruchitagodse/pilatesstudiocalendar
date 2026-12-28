import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ principal: vi.fn(), create: vi.fn(), reissue: vi.fn(), email: vi.fn(), origin: vi.fn() }));
vi.mock("../lib/auth/server", () => ({ requireWorkspace: mocks.principal }));
vi.mock("../lib/team", () => ({ createTeamInvitation: mocks.create, reissueTeamInvitation: mocks.reissue }));
vi.mock("../lib/invitation-email", () => ({ emailTeamInvitation: mocks.email, invitationOrigin: mocks.origin }));
vi.mock("../app/fixed-worker-kick", () => ({ kickFixedGeneration: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { createInvitationAction, reissueInvitationAction } from "../app/studio/team/actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.principal.mockResolvedValue({ uid: "owner", studioId: "studio", roles: ["owner"] });
  mocks.origin.mockReturnValue("https://app.example.test");
  mocks.create.mockResolvedValue({ invitationId: "id", secret: "test-token", existingAccount: true });
  mocks.reissue.mockResolvedValue({ invitationId: "id", secret: "new-token" });
  mocks.email.mockResolvedValue(true);
});
describe("automatic invitation email actions", () => {
  it.each(["customer", "staff", "trainer"])("creates a %s invitation before sending", async (role) => {
    const form = new FormData(); form.set("email", "person@example.test"); form.set("displayName", "Maya"); form.set("roles", role);
    const result = await createInvitationAction({}, form);
    expect(mocks.create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ email: "person@example.test", roles: [role] }));
    expect(mocks.create.mock.invocationCallOrder[0]).toBeLessThan(mocks.email.mock.invocationCallOrder[0]);
    expect(result).toMatchObject({ success: expect.stringContaining("submitted by email"), existingAccount: true });
  });
  it.each([createInvitationAction, reissueInvitationAction])("never emails a failed or replayed mutation", async (action) => {
    const mutation = action === createInvitationAction ? mocks.create : mocks.reissue;
    mutation.mockRejectedValueOnce(new Error("DUPLICATE_ACTIVE_INVITATION"));
    expect(await action({}, new FormData())).toMatchObject({ error: expect.any(String) });
    mutation.mockResolvedValueOnce({ invitationId: "id", secret: null });
    expect(await action({}, new FormData())).toMatchObject({ success: expect.stringContaining("already recorded") });
    expect(mocks.email).not.toHaveBeenCalled();
  });
  it("keeps the created invitation and fallback link on delivery failure", async () => {
    mocks.email.mockResolvedValue(false);
    const result = await createInvitationAction({}, new FormData());
    expect(result).toMatchObject({ success: expect.stringContaining("email delivery could not be confirmed"), invitationPath: "https://app.example.test/invite/id?token=test-token" });
    expect(mocks.create).toHaveBeenCalledOnce();
  });
  it("resends through token replacement and preserves the new fallback link on failure", async () => {
    mocks.email.mockResolvedValue(false);
    const form = new FormData(); form.set("invitationId", "id"); form.set("operationId", "resend-operation");
    const result = await reissueInvitationAction({}, form);
    expect(mocks.reissue).toHaveBeenCalledWith(expect.anything(), { invitationId: "id", operationId: "resend-operation" });
    expect(mocks.reissue.mock.invocationCallOrder[0]).toBeLessThan(mocks.email.mock.invocationCallOrder[0]);
    expect(mocks.email).toHaveBeenCalledWith(expect.anything(), "id", "new-token");
    expect(result).toMatchObject({ success: expect.stringContaining("could not be confirmed"), invitationPath: "https://app.example.test/invite/id?token=new-token" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("reports a submitted replacement without creating another invitation", async () => {
    expect(await reissueInvitationAction({}, new FormData())).toMatchObject({ success: expect.stringContaining("previous link no longer works") });
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
