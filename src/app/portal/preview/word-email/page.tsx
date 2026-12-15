import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portal/PortalShell";
import { pageClass } from "@/components/portal/ui";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { WORD_FAILURE, WORD_NOTICE, PREVIEW_SITE_URL } from "@/app/portal/preview/forum/drafts/fixtures";
import { wordDraftEmail, wordDraftFailedEmail, wordDraftReminderEmail } from "@/lib/portal/word-drafts/email";

// Dev-only: The Word This Week's three emails, each in its own sandboxed frame
// so its inline styles stay its own. Production 404s.
export const dynamic = "force-dynamic";

const EMAILS = [
  { key: "ready", label: "Ready for your OK", email: wordDraftEmail(WORD_NOTICE, PREVIEW_SITE_URL) },
  { key: "waiting", label: "Still waiting (Tuesday reminder)", email: wordDraftReminderEmail(WORD_NOTICE, PREVIEW_SITE_URL) },
  { key: "failed", label: "Didn’t get drafted", email: wordDraftFailedEmail(WORD_FAILURE, PREVIEW_SITE_URL) },
];

export default async function WordEmailPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/forum">
      <div className={`${pageClass("3xl")} space-y-10`}>
        {EMAILS.map(({ key, label, email }) => (
          <section key={key} aria-labelledby={`word-email-${key}`}>
            <h2 id={`word-email-${key}`} className="font-[family-name:var(--font-display)] text-2xl">
              {label}
            </h2>
            <p className="mt-1 mb-3 text-sm text-darktext break-words">
              <span className="font-semibold text-navy">Subject:</span> {email.subject}
            </p>
            <iframe
              title={`${label} email`}
              data-email={key}
              sandbox=""
              srcDoc={email.html}
              className="block h-[720px] w-full rounded border border-line bg-white"
            />
          </section>
        ))}
      </div>
    </PortalShell>
  );
}
