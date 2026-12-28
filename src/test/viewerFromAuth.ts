import { vi } from "vitest";
import type * as Viewer from "@/lib/portal/view-as/viewer";

/**
 * A vi.mock factory for "@/lib/portal/view-as/viewer" in tests written before
 * view-as: getPortalViewer is whoever the test's mocked client says is signed
 * in, never viewing. readOnlyRefusal stays real; serviceRoleRefusal allows.
 *
 *   vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());
 */
export async function viewerFromAuth(): Promise<typeof Viewer> {
  const actual = await vi.importActual<typeof Viewer>("@/lib/portal/view-as/viewer");
  const getPortalViewer = async () => {
    const { createPortalServerClient } = await import("@/lib/portal/supabase/server");
    const client = await createPortalServerClient();
    const { data } = await client.auth.getUser();
    const id = data?.user?.id;
    return id ? { uid: id, realUid: id, viewingAs: null } : null;
  };
  // Never viewing, so the service-role guard allows (the real one reads my_view_state, which these mocks lack).
  return { ...actual, getPortalViewer, serviceRoleRefusal: async () => null };
}
