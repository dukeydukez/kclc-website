import type { CalendarCaller } from "./calendar/session";

/**
 * Whether the caller may post to a ministry's channel, or church-wide when
 * `ministry` is null. portal.can_post_to answers a null the same way as
 * portal.is_leadership(), but the generated types only accept a uuid, so the
 * church-wide case reads the caller's own role (approved, admin or leadership)
 * instead. Any error throws, and anything but a true answer is a refusal.
 */
export async function canPostTo(caller: CalendarCaller, ministry: string | null): Promise<boolean> {
  if (ministry === null) return caller.leadership;
  const { data, error } = await caller.supabase.schema("portal").rpc("can_post_to", { ministry });
  if (error) throw error;
  return data === true;
}
