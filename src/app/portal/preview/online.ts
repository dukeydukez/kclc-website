// ?online=p-marcus,p-bo fakes the "Online now" context on a dev-only preview screen.
// No param means null, which is what a non-admin gets: nothing online-related shows.
export function previewOnline(param: string | string[] | undefined): ReadonlySet<string> | null {
  const raw = Array.isArray(param) ? param[0] : param;
  if (!raw) return null;
  const ids = raw.split(",").map((id) => id.trim()).filter(Boolean);
  return ids.length > 0 ? new Set(ids) : null;
}
