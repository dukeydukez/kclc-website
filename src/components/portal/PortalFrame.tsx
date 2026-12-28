"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { onPrefChange } from "@/lib/portal/online/prefSync";
import { SEEN_EVENT, type SeenDetail } from "@/lib/portal/seen/events";
import { NO_UNREAD, SEEN_SECTIONS, type SeenSection, type UnreadFlags } from "@/lib/portal/seen/sections";
import { shellAccess } from "@/lib/portal/shell/actions";
import { DEV_PREVIEW_PATH } from "@/lib/portal/access";
import { type ShellViewer, showsPortalShell } from "@/lib/portal/shell/nav";
import { OnlineProvider } from "./online/OnlineContext";
import { PortalShell } from "./PortalShell";
import { BadgeSync } from "./push/BadgeSync";
import { PushDeviceCheck } from "./push/PushDeviceCheck";
import { RegisterWorker } from "./push/RegisterWorker";
import { listenForViewChanges } from "./view-as/broadcast";
import { reloadPage } from "./view-as/reload";
import { ViewAsBanner } from "./view-as/ViewAsBanner";
import { ViewAsProvider } from "./view-as/ViewAsContext";
import { ViewAsFrame } from "./view-as/ViewAsFrame";
import { ViewEndedNotice } from "./view-as/ViewEndedNotice";

const NONE: ShellViewer = { admin: false, plans: false, unread: NO_UNREAD, me: null, viewAs: null, viewEnded: null };

const sameUnread = (a: UnreadFlags, b: UnreadFlags) => SEEN_SECTIONS.every((s) => a[s] === b[s]);
const sameMe = (a: ShellViewer["me"], b: ShellViewer["me"]) =>
  a === b || (a !== null && b !== null && a.id === b.id && a.showOnline === b.showOnline);

function withCleared(flags: UnreadFlags, sections: readonly SeenSection[]): UnreadFlags {
  return { ...flags, ...Object.fromEntries(sections.map((s) => [s, false])) };
}

/**
 * Keeps the Admin and Plans tabs true to current access, and the unread dots true to what's been seen. The layout's value is
 * fresh on a full load, but layouts don't re-render on client navigation, so
 * each later navigation asks the server again. Never while viewing as someone:
 * shellAccess() is a POST, which the read-only gate refuses, so the layout's
 * value stands until the view ends with a full load.
 */
function useShellViewer(initial: ShellViewer, pathname: string | null, inShell: boolean): ShellViewer {
  const [viewer, setViewer] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const firstPath = useRef(pathname);
  // Counts SEEN_EVENTs and remembers when each section was last cleared. A refresh
  // that started before a clear must not re-light that section when it resolves
  // late: markSeen can still be writing when shellAccess() reads.
  const clock = useRef(0);
  const clearedAt = useRef<Partial<Record<SeenSection, number>>>({});
  // The same guard for "Show me as online": the latest saved switch (from any tab of this
  // browser) and when it arrived. A refresh started before it must not undo an opt-out.
  const pref = useRef<{ at: number; showOnline: boolean } | null>(null);

  // Compare by value: the layout sends a new object on every render. A new
  // layout value resets the viewer during render, not in an effect.
  if (
    initial.admin !== seen.admin ||
    initial.plans !== seen.plans ||
    !sameUnread(initial.unread, seen.unread) ||
    !sameMe(initial.me, seen.me) ||
    initial.viewAs?.id !== seen.viewAs?.id ||
    initial.viewAs?.expiresAt !== seen.viewAs?.expiresAt ||
    initial.viewAs?.warning !== seen.viewAs?.warning ||
    initial.viewEnded !== seen.viewEnded
  ) {
    setSeen(initial);
    setViewer(initial);
  }

  useEffect(() => {
    const onSeen = (e: Event) => {
      const { sections } = (e as CustomEvent<SeenDetail>).detail;
      clock.current += 1;
      for (const s of sections) clearedAt.current[s] = clock.current;
      setViewer((v) => ({ ...v, unread: withCleared(v.unread, sections) }));
    };
    window.addEventListener(SEEN_EVENT, onSeen);
    return () => window.removeEventListener(SEEN_EVENT, onSeen);
  }, []);

  useEffect(
    () =>
      onPrefChange((showOnline) => {
        clock.current += 1;
        pref.current = { at: clock.current, showOnline };
        setViewer((v) => (v.me && v.me.showOnline !== showOnline ? { ...v, me: { ...v.me, showOnline } } : v));
      }),
    [],
  );

  const viewing = Boolean(initial.viewAs);
  const viewExpiresAt = initial.viewAs?.expiresAt ?? null;
  useEffect(() => {
    if (!inShell || pathname === firstPath.current) return;
    firstPath.current = null;
    if (viewing) {
      // A viewing tab never calls the server from here. Its one signal is the clock: once the
      // view has run out, a full load lets the layout show the expiry notice and the admin's own portal.
      if (viewExpiresAt !== null && Date.parse(viewExpiresAt) <= Date.now()) reloadPage();
      return;
    }
    let live = true;
    const startedAt = clock.current;
    shellAccess()
      .then((next) => {
        if (!live) return;
        // A view started in another tab: this tab's controls are live, so start again from the layout.
        if (next.viewAs) return reloadPage();
        const clearedSince = SEEN_SECTIONS.filter((s) => (clearedAt.current[s] ?? 0) > startedAt);
        const latest = pref.current;
        const me = next.me && latest && latest.at > startedAt ? { ...next.me, showOnline: latest.showOnline } : next.me;
        setViewer({ ...next, unread: withCleared(next.unread, clearedSince), me });
      })
      .catch(() => {
        if (!live) return;
        // Fail closed (no Admin tab) while the page reloads. The proxy refuses this POST when a
        // view started in another tab, and only a full load picks that up.
        setViewer(NONE);
        reloadPage();
      });
    return () => {
      live = false;
    };
  }, [pathname, inShell, viewing, viewExpiresAt]);

  return viewer;
}

/**
 * Wraps signed-in screens in the shell and "Online now"; sign-in, pending, two-step and
 * preview stay bare and never join presence. While a Super Admin views as someone,
 * nothing runs in the background as them: no presence, no badge, no device check,
 * no shell refresh, and every screen below reads useViewAs() as read-only.
 */
export function PortalFrame({
  viewer,
  pushEnabled = false,
  children,
}: {
  viewer: ShellViewer;
  pushEnabled?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const inShell = showsPortalShell(pathname);
  const current = useShellViewer(viewer, pathname, inShell);
  const viewAs = current.viewAs;
  // Another tab started or ended a view: this tab's controls and data are stale, so load again.
  useEffect(() => listenForViewChanges(reloadPage), []);
  // Above the shell, never inside it, so it can't read as normal portal UI.
  const banner = viewAs ? <ViewAsBanner value={viewAs} /> : null;
  // An expiry reload can land on a bare route (security, pending), so both branches show it.
  const notice = current.viewEnded === "expired" && !viewAs ? <ViewEndedNotice /> : null;
  // The worker belongs to the signed-in shell. The dev preview renders bare but
  // registers it too, so the Playwright check can see it; nothing ever subscribes there.
  // With the switch off, RegisterWorker removes a worker installed earlier.
  const isPreview = pathname === DEV_PREVIEW_PATH || !!pathname?.startsWith(`${DEV_PREVIEW_PATH}/`);
  const worker = pushEnabled ? (inShell || isPreview ? <RegisterWorker enabled /> : null) : <RegisterWorker enabled={false} />;
  // While viewing, the bar's expected height and the notch padding reach the shell before it measures.
  const framed = (content: ReactNode) =>
    viewAs ? <ViewAsFrame warning={viewAs.warning !== null}>{content}</ViewAsFrame> : content;
  if (!inShell) {
    return (
      <ViewAsProvider value={viewAs}>
        {framed(
          <>
            {banner}
            {notice}
            {worker}
            {children}
          </>,
        )}
      </ViewAsProvider>
    );
  }
  // Shell only: the badge and the handover check run on every signed-in page, never on the bare routes.
  return (
    <ViewAsProvider value={viewAs}>
      {framed(
        <>
          {banner}
          <OnlineProvider me={viewAs ? null : current.me} canSee={current.admin}>
            {worker}
            {pushEnabled && !viewAs ? (
              <>
                <BadgeSync enabled />
                <PushDeviceCheck enabled />
              </>
            ) : null}
            <PortalShell isAdmin={current.admin} plans={current.plans} unread={current.unread}>
              {notice}
              {children}
            </PortalShell>
          </OnlineProvider>
        </>,
      )}
    </ViewAsProvider>
  );
}
