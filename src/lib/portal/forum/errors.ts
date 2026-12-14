// Database refusals from forum writes, turned into messages. Database text
// never reaches the page. The message checks match the exact text Task 1's
// guards raise (20261215000100_portal_forum.sql) and run before the generic
// 42501, because those refusals share its code.
import { GENERIC } from "../calendar/errors";

export const POSTING_QUICKLY = "You’re posting quickly. Try again in a little while.";
export const LOCKED = "This thread is locked.";
export const REMOVED = "This post has been removed.";
export const ATTACHMENT_CAP = "A post can have up to 5 files.";
export const NOT_ALLOWED = "You can’t do that here.";

export function mapForumError(err: unknown): string {
  const e = err && typeof err === "object" ? (err as { code?: unknown; message?: unknown }) : {};
  const code = typeof e.code === "string" ? e.code : "";
  const message = typeof e.message === "string" ? e.message : "";
  if (code === "54000") return POSTING_QUICKLY;
  if (code === "42501" && message === "thread is locked") return LOCKED;
  if (code === "42501" && message === "this post has been removed") return REMOVED;
  if (code === "23514" && message === "a post can have at most 5 attachments") return ATTACHMENT_CAP;
  if (code === "42501") return NOT_ALLOWED;
  return GENERIC;
}
