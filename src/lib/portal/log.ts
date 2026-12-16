// Neutral portal logging for screens that aren't admin-only (home, shell).
// Logs carry a code, never an error's message: messages can hold names or emails.

export function errorCode(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) return String((err as { code: unknown }).code);
  return err instanceof Error ? err.name : "unknown";
}

export function logPortalFailure(where: string, err: unknown): void {
  console.error(`[portal] ${where} failed`, errorCode(err));
}

export function logPortalNotice(message: string): void {
  console.warn(`[portal] ${message}`);
}

const noticed = new Set<string>();

/** A notice that would repeat on every request (a missing migration): logged once per process. */
export function logPortalNoticeOnce(message: string): void {
  if (noticed.has(message)) return;
  noticed.add(message);
  logPortalNotice(message);
}

/** Tests only: forget which once-notices were logged. */
export function resetPortalNoticesForTests(): void {
  noticed.clear();
}
