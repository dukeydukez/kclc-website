import type { ViewAsBanner } from "@/lib/portal/view-as/state";
import type { ViewingAs } from "@/lib/portal/view-as/state";

export const CELINE_ID = "11111111-1111-4111-8111-111111111111";
export const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

export const CELINE: ViewingAs = {
  id: CELINE_ID,
  name: "Celine Robinson",
  firstName: "Celine",
  role: "staff",
  ministries: ["Graphics", "Media"],
  expiresAt: "2026-12-27T18:30:00Z",
  mfaEnrolled: false,
};

export const CELINE_BANNER: ViewAsBanner = {
  id: CELINE.id,
  name: CELINE.name,
  firstName: CELINE.firstName,
  role: CELINE.role,
  ministries: CELINE.ministries,
  expiresAt: CELINE.expiresAt,
  warning: null,
};
