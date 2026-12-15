// Quick links on the portal home.

/** "Propose an event" on the home page, linking to /portal/calendar/new. */
export const PROPOSE_EVENT_ENABLED = true;

/** `staticPage`: served from public/ through a rewrite, not an app route, so it needs a full page load. */
export type QuickLink = { label: string; description: string; href: string; external: boolean; staticPage?: true };

export function quickLinks({ brandFolderId }: { brandFolderId: string | null }): QuickLink[] {
  return [
    { label: "Announcement request", description: "Ask for a Sunday or social announcement", href: "/announcements", external: false },
    { label: "Email signature", description: "Build your Kingsway signature", href: "/signature", external: false, staticPage: true },
    ...(brandFolderId
      ? [{ label: "Brand & Media folder", description: "Logos, colours and templates", href: `/portal/files/${brandFolderId}`, external: false }]
      : []),
  ];
}
