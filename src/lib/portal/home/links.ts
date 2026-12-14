// Quick links on the portal home.

/**
 * The 2027 planning form. Dwayne supplies the URL; the link stays hidden while
 * this is empty.
 */
export const PLANNING_FORM_URL = "";

/** "Propose an event" on the home page. Task 11 turns this on with /portal/calendar/new. */
export const PROPOSE_EVENT_ENABLED = false;

export type QuickLink = { label: string; description: string; href: string; external: boolean };

export function quickLinks({
  planningFormUrl,
  brandFolderId,
}: {
  planningFormUrl: string;
  brandFolderId: string | null;
}): QuickLink[] {
  const plan = planningFormUrl.trim();
  return [
    { label: "Announcement request", description: "Ask for a Sunday or social announcement", href: "/announcements", external: false },
    { label: "Email signature", description: "Build your Kingsway signature", href: "/signature", external: false },
    ...(plan ? [{ label: "2027 planning form", description: "Send your ministry’s 2027 plan", href: plan, external: true }] : []),
    ...(brandFolderId
      ? [{ label: "Brand & Media folder", description: "Logos, colours and templates", href: `/portal/files/${brandFolderId}`, external: false }]
      : []),
  ];
}
