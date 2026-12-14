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
