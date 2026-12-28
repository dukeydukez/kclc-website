/**
 * Sits above a write form or control while viewing as someone: the controls
 * below are disabled. Renders nothing when `firstName` is null (not viewing),
 * so a screen can pass useViewAs().firstName straight through.
 */
export function ReadOnlyNote({ firstName, className = "mb-4" }: { firstName: string | null; className?: string }) {
  if (firstName === null) return null;
  return (
    <p data-read-only-note="" className={`${className} rounded border border-line bg-offwhite px-3 py-2 text-sm text-subtext`}>
      Read-only while viewing as {firstName}.
    </p>
  );
}
