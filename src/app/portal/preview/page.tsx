import { notFound } from "next/navigation";
import { HomeView } from "@/components/portal/home/HomeView";
import { PortalShell } from "@/components/portal/PortalShell";
import { OnlineContext } from "@/components/portal/online/OnlineContext";
import { NO_UNREAD } from "@/lib/portal/seen/sections";
import { previewDirectory } from "./directory/fixtures";
import { type WhatsNewState, previewHome } from "./fixtures";
import { previewOnline } from "./online";
import { PREVIEW_VIEWER } from "./viewer";

// Dev-only fixture screen for screenshots and design review. The proxy lets it
// through only under `next dev`; production returns 404 here as well.
export const dynamic = "force-dynamic";

// ?state=empty, ?whatsnew=items | portal | caught-up (default shows "and 4 more"), ?unread=1 shows the nav dots, ?unread=changes shows only the What’s new dot, ?online=p-marcus,p-bo shows the Online now row.
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function PortalPreviewPage({ searchParams }: { searchParams: SearchParams }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  const state = params.state === "empty" ? "empty" : "full";
  const whatsNew: WhatsNewState = params.whatsnew === "items" || params.whatsnew === "caught-up" || params.whatsnew === "portal" ? params.whatsnew : "overflow";
  // ?unread=1 puts the gold unread dots on Updates, Calendar and Forum.
  // ?unread=changes puts the dot on What's new only.
  const unread =
    params.unread === "1"
      ? { updates: true, calendar: true, forum: true, changes: true }
      : params.unread === "changes"
        ? { ...NO_UNREAD, changes: true }
        : undefined;
  // The Directory cast, as the Home loader would list them for an admin.
  const people = previewDirectory().cards.map((c) => ({ id: c.id, name: c.name, avatarSrc: c.avatarUrl }));
  return (
    <PortalShell isAdmin={PREVIEW_VIEWER.isAdmin} plans={PREVIEW_VIEWER.plans} unread={unread} currentPath="/portal">
      <OnlineContext.Provider value={previewOnline(params.online)}>
        <HomeView data={{ ...previewHome(state, whatsNew), people }} />
      </OnlineContext.Provider>
    </PortalShell>
  );
}
