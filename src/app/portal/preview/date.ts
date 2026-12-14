/**
 * Dev preview only. `?date=2027-03-15` renders a screen's theme line as of that
 * day (noon, Toronto). Anything else leaves the screen on today.
 */
export function previewDate(value: string | string[] | undefined): Date | undefined {
  const date = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00-05:00`) : undefined;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
}
