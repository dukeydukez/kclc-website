import Link from "next/link";
import type { DigestControl, DigestPageModel } from "@/lib/portal/digest/preview";
import { Panel } from "./AdminFrame";
import { DigestSendButton } from "./DigestSendButton";
import { formatStamp } from "./format";

type Props = {
  model: DigestPageModel;
  /** The page's own path, for the view toggle (the admin page or its dev preview). */
  basePath: string;
  /** Dev preview only: the send button never calls the server. */
  preview?: boolean;
};

const NOTE = "text-sm text-subtext max-w-[60ch] text-pretty";

function SendControl({ control, weekStart, preview }: { control: DigestControl; weekStart: string; preview: boolean }) {
  if (control.kind === "off") return <p className="text-sm text-darktext">The digest is switched off.</p>;
  if (control.kind === "done") {
    const when = control.finishedAt ? ` ${formatStamp(control.finishedAt)}` : "";
    return (
      <p className="text-sm text-darktext max-w-[60ch] text-pretty">
        This week’s digest went out{when}: {control.sent} sent, {control.failed} not sent, {control.skipped} with nothing new.
      </p>
    );
  }
  if (control.kind === "needs-aal2") {
    return <p className="text-sm text-darktext max-w-[60ch] text-pretty">Finish two-step sign-in to send the digest by hand.</p>;
  }
  return (
    <>
      {control.unfinished ? (
        <p role="status" className="mb-3 max-w-[60ch] rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-pretty text-burgundy">
          A run started this week and didn’t finish. Check the audit log or your inbox before sending again.
        </p>
      ) : null}
      <DigestSendButton weekStart={weekStart} count={control.count} preview={preview} />
    </>
  );
}

function ViewToggle({ asStaff, basePath }: { asStaff: boolean; basePath: string }) {
  const views = [
    { href: basePath, label: "As leadership see it", current: !asStaff },
    { href: `${basePath}?as=staff`, label: "As staff see it", current: asStaff },
  ];
  return (
    <nav aria-label="Digest view" className="mb-4 flex flex-wrap gap-x-5 text-sm">
      {views.map((v) => (
        <Link
          key={v.href}
          href={v.href}
          aria-current={v.current ? "page" : undefined}
          className={`inline-flex min-h-11 min-w-11 items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${v.current ? "font-semibold text-burgundy underline underline-offset-4" : "text-navy hover:text-burgundy"}`}
        >
          {v.label}
        </Link>
      ))}
    </nav>
  );
}

/** This week's digest as the viewer (or a staff member) gets it, plus the manual send for a missed Monday. */
export function DigestPreview({ model, basePath, preview = false }: Props) {
  return (
    <>
      {model.testTo ? (
        <p role="status" className="mb-6 rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy break-words">
          Test mode: digest goes only to {model.testTo}.
        </p>
      ) : null}

      <Panel title={`Week of ${model.weekLabel}`}>
        <p className={`${NOTE} mb-4`}>
          The digest goes out on its own on Monday mornings. Send it by hand only if a Monday was missed; it can never go twice in one week.
        </p>
        <SendControl control={model.control} weekStart={model.weekStart} preview={preview} />
      </Panel>

      <Panel title="Preview">
        <ViewToggle asStaff={model.asStaff} basePath={basePath} />
        {model.email ? (
          <>
            <p className="mb-3 text-sm text-darktext break-words">
              <span className="font-semibold text-navy">Subject:</span> {model.email.subject}
            </p>
            <iframe
              title="Digest email preview"
              sandbox=""
              srcDoc={model.email.html}
              className="block h-[75vh] min-h-[480px] w-full rounded border border-line bg-white"
            />
          </>
        ) : (
          <p className={NOTE}>Nothing to send in this view this week, so nobody who sees it this way gets an email.</p>
        )}
      </Panel>
    </>
  );
}
