// Storage paths for forum attachments, in the shared portal-files bucket.
// forum_attachments.storage_path must match `^forum/<thread_id>/[^/]+$`; the
// uuid prefix keeps two uploads of the same name apart. These live outside the
// "use server" attachments module because server action files may only export
// async functions.
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** `forum/<threadId>/<uuid>-<safeName>`. */
export function forumPathFor(threadId: string, safeName: string): string {
  return `forum/${threadId.toLowerCase()}/${crypto.randomUUID()}-${safeName}`;
}

/** Whether `path` is exactly what forumPathFor would make for this thread and name. Mirrors isUploadPathFor. */
export function isForumPathFor(path: string, threadId: string, safeName: string): boolean {
  const thread = threadId.toLowerCase();
  if (!new RegExp(`^${UUID}$`).test(thread)) return false;
  const escaped = safeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^forum/${thread}/${UUID}-${escaped}$`).test(path);
}
