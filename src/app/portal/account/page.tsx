import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { CalendarFeedSection } from "@/components/portal/account/CalendarFeedSection";
import { ProfileForm } from "@/components/portal/account/ProfileForm";
import { SignOutButton } from "@/components/portal/SignOutButton";
import { pageClass } from "@/components/portal/ui";
import { TextLink } from "@/components/portal/auth/fields";
import { type AccountView, loadAccount } from "@/lib/portal/account/load";

const SETUP_HREF = `/portal/security/setup?next=${encodeURIComponent("/portal/account")}`;

const longDate = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "2027-03-01" -> "March 1, 2027". A date-only value, so read it as UTC to avoid shifting a day. */
function formatDay(day: string): string {
  return longDate.format(new Date(`${day.slice(0, 10)}T00:00:00Z`));
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="mb-6 rounded-lg bg-white p-6 shadow-sm sm:p-8" aria-labelledby={id}>
      <h2 id={id} className="mb-4 font-[family-name:var(--font-display)] text-xl text-navy">
        {title}
      </h2>
      {children}
    </section>
  );
}

function TwoStepStatus({ view }: { view: AccountView }) {
  const requiredForRole = (view.churchRole === "admin" || view.churchRole === "leadership") && view.mfaRequiredFrom;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-darktext">
          Status: <strong className="text-navy">{view.hasTotp ? "On" : "Not set up"}</strong>
        </p>
        <p className="mt-1 text-sm text-subtext">
          {requiredForRole
            ? `Required for your role from ${formatDay(view.mfaRequiredFrom ?? "")}.`
            : "Optional for your role, and recommended."}
        </p>
      </div>
      {view.hasTotp ? null : <TextLink href={SETUP_HREF}>Set up</TextLink>}
    </div>
  );
}

export default async function AccountPage() {
  const loaded = await loadAccount();
  if (loaded.kind === "signed_out") redirect(`/portal/sign-in?next=${encodeURIComponent("/portal/account")}`);

  return (
    <div className={pageClass("3xl")}>
      <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Staff Portal</p>
      <h1 className="mb-8 mt-2 font-[family-name:var(--font-display)] text-3xl text-navy">My account</h1>
      {loaded.kind === "error" ? (
        <p role="alert" className="rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
          We couldn’t load your account. Please refresh the page or try again later.
        </p>
      ) : (
        <>
          <Section id="two-step" title="Two-step sign-in">
            <TwoStepStatus view={loaded.view} />
          </Section>
          <Section id="profile" title="Profile">
            {loaded.view.email ? (
              <p className="mb-4 text-sm text-subtext">
                Signed in as <span className="font-semibold text-darktext">{loaded.view.email}</span>. To change your
                email, speak with the church office.
              </p>
            ) : null}
            <ProfileForm initial={loaded.view.profile} />
          </Section>
          <Section id="calendar-link" title="Calendar link">
            <CalendarFeedSection
              hasFeed={loaded.view.feed.exists}
              ministries={loaded.view.ministries}
              selected={loaded.view.feed.ministryIds}
            />
          </Section>
        </>
      )}
      <Section id="sign-out" title="Sign out">
        <p className="mb-4 text-sm text-subtext">On a shared or church device, sign out when you’re done.</p>
        <div className="max-w-xs">
          <SignOutButton />
        </div>
      </Section>
    </div>
  );
}
