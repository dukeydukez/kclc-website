import { notFound } from "next/navigation";
import { HomeView } from "@/components/portal/home/HomeView";
import { PortalShell } from "@/components/portal/PortalShell";
import { ViewAsBanner } from "@/components/portal/view-as/ViewAsBanner";
import { ViewAsButton } from "@/components/portal/view-as/ViewAsButton";
import { ViewAsProvider } from "@/components/portal/view-as/ViewAsContext";
import { FileNotOpened } from "@/components/portal/view-as/FileNotOpened";
import { ViewAsFrame } from "@/components/portal/view-as/ViewAsFrame";
import { ViewEndedNotice } from "@/components/portal/view-as/ViewEndedNotice";
import { NOT_OPENED_COPY } from "@/lib/portal/view-as/file-refusal";
import type { ViewAsBanner as BannerValue } from "@/lib/portal/view-as/state";
import { previewDirectory } from "../directory/fixtures";
import { previewHome } from "../fixtures";
import { PREVIEW_VIEWER } from "../viewer";
import { SeedEnded } from "./SeedEnded";

// Dev-only fixture screen for screenshots and design review. Production 404s.
// ?state=banner (default) a staff member in two ministries, 27 minutes left;
// warning adds the line for someone who'd be blocked; long a long name and five
// ministries; member a member in no ministry; ending the last moment of a view;
// confirm the Account card with View as (click it for the confirm step);
// urgent 3 minutes left (bold minutes); ended the notice after a view ran out (named; ended-plain without a name);
// notopened the page a closed file lands on. Buttons here call nothing real.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const MINUTE = 60_000;

function bannerFor(state: string): BannerValue {
  const base: BannerValue = {
    id: "44444444-4444-4444-8444-444444444444",
    name: "Celine Morrison",
    firstName: "Celine",
    role: "staff",
    ministries: ["Children’s Ministry", "Worship"],
    expiresAt: new Date(Date.now() + 27 * MINUTE).toISOString(),
    warning: null,
  };
  if (state === "warning") return { ...base, warning: "Celine can’t get in yet: two-step setup not done (required since January 5, 2027)." };
  if (state === "long") {
    return {
      ...base,
      name: "Bartholomew Oluwaseun-Fitzgerald",
      firstName: "Bartholomew",
      role: "leadership",
      ministries: ["Children’s Ministry", "Hospitality", "Media and Technical Arts", "Prayer", "Youth Ministry"],
    };
  }
  if (state === "member") return { ...base, name: "Marcus Bell", firstName: "Marcus", role: "member", ministries: [] };
  if (state === "urgent") return { ...base, expiresAt: new Date(Date.now() + 3 * MINUTE).toISOString() };
  if (state === "ending") return { ...base, expiresAt: new Date(Date.now() - 1_000).toISOString() };
  return base;
}

function home() {
  const people = previewDirectory().cards.map((c) => ({ id: c.id, name: c.name, avatarSrc: c.avatarUrl }));
  return <HomeView data={{ ...previewHome("full", "overflow", false, "none"), people }} push={{ enabled: false, vapidKey: null }} />;
}

export default async function ViewAsPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const raw = (await searchParams).state;
  const state = typeof raw === "string" ? raw : "banner";

  if (state === "confirm") {
    return (
      <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal/admin">
        <div className="p-4 lg:p-8">
          <section aria-labelledby="person-account" className="mb-6 max-w-2xl rounded-lg bg-white p-6 shadow-sm">
            <h2 id="person-account" className="mb-4 font-[family-name:var(--font-display)] text-xl text-navy">
              Account
            </h2>
            <div className="mb-4">
              <ViewAsButton
                personId="44444444-4444-4444-8444-444444444444"
                name="Celine Morrison"
                hint="See the portal as they do, read-only, for up to 30 minutes."
              />
            </div>
          </section>
        </div>
      </PortalShell>
    );
  }

  if (state === "ended" || state === "ended-plain") {
    return (
      <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} currentPath="/portal">
        {state === "ended" ? <SeedEnded name="Celine M." /> : null}
        <ViewEndedNotice />
        {home()}
      </PortalShell>
    );
  }

  const value = bannerFor(state);
  return (
    <ViewAsProvider value={value}>
      <ViewAsFrame warning={value.warning !== null}>
        <ViewAsBanner value={value} />
        <PortalShell isAdmin={false} plans={PREVIEW_VIEWER.plans} currentPath={state === "notopened" ? "/portal/files" : "/portal"}>
          {state === "notopened" ? <FileNotOpened message={NOT_OPENED_COPY.sensitive} /> : home()}
        </PortalShell>
      </ViewAsFrame>
    </ViewAsProvider>
  );
}
