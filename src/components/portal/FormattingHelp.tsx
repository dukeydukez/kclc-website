// The formatting hint shared by the forum and updates forms: plain words under
// the label, and the Markdown syntax behind a disclosure, each sample in a
// monospace chip so it reads as an example, not stray asterisks.

export const FORMAT_HINT = "Leave a blank line between paragraphs. Start a line with a dash for a list.";

const CHIP = "rounded bg-offwhite px-1.5 py-0.5 font-mono text-xs text-navy ring-1 ring-silver";

const SAMPLES = [
  { code: "**bold**", gives: <strong>bold</strong> },
  { code: "*italic*", gives: <em>italic</em> },
  { code: "- item", gives: "a list item" },
  { code: "[link text](https://…)", gives: "a link" },
] as const;

/** `autolinks`: the forum, where a pasted web address becomes a link on its own. */
export function FormattingHelp({ autolinks = false }: { autolinks?: boolean }) {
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
            <code className={CHIP}>{s.code}</code> gives {s.gives}
          </li>
        ))}
        {autolinks ? <li>Paste a web address and it becomes a link.</li> : null}
      </ul>
    </details>
  );
}
