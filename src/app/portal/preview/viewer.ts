// The one signed-in person every dev-only preview route renders as. Home's
// greeting, the directory's "This is you", the updates author and every shell's
// Admin and Plans tabs all read from here, so no two preview screens disagree.
// Keisha leads Youth and sits in Leadership, so she sees Plans.
export const PREVIEW_VIEWER = {
  id: "p-keisha",
  fullName: "Keisha Campbell-Richards",
  roleTitle: "Youth Pastor",
  isAdmin: true,
  plans: true,
} as const;

/**
 * The forum previews a staff member's view by default, with no Admin or Plans
 * tab, so a staff list or thread never sits under an admin's nav. ?as=admin
 * switches to the shared viewer, for the moderation states.
 */
export function forumShell(asAdmin: boolean): { isAdmin: boolean; plans: boolean } {
  return asAdmin ? { isAdmin: PREVIEW_VIEWER.isAdmin, plans: PREVIEW_VIEWER.plans } : { isAdmin: false, plans: false };
}
