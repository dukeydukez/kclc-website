// The formatting hint shared by the forum and updates forms: plain words under
// the label, and the Markdown syntax behind a disclosure, each sample in a
// monospace chip so it reads as an example, not stray asterisks.

export const FORMAT_HINT = "Leave a blank line between paragraphs. Start a line with a dash for a list.";

const CHIP = "rounded bg-offwhite px-1.5 py-0.5 font-mono text-xs text-navy ring-1 ring-silver";

// Plain data only: JSX at module scope runs at import time, which breaks the
// production-mode import check in preview.test.ts.
const SAMPLES = [
  { code: "**bold**", gives: "bold", as: "strong" },
  { code: "*italic*", gives: "italic", as: "em" },
  { code: "- item", gives: "a list item", as: null },
  { code: "[link text](https://…)", gives: "a link", as: null },
] as const;

export function FormattingHelp() {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded text-sm font-semibold text-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="inline-block text-burgundy transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none">
          ▸
        </span>
        Formatting help
      </summary>
      <ul className="mt-1 space-y-2 text-sm text-darktext">
        {SAMPLES.map((s) => (
          <li key={s.code}>
            <code className={CHIP}>{s.code}</code> gives {s.as === "strong" ? <strong>{s.gives}</strong> : s.as === "em" ? <em>{s.gives}</em> : s.gives}
          </li>
        ))}
      </ul>
    </details>
  );
}
