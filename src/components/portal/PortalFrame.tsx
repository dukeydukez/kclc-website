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

const NONE: ShellViewer = { admin: false, plans: false, unread: NO_UNREAD, me: null };

const sameUnread = (a: UnreadFlags, b: UnreadFlags) => SEEN_SECTIONS.every((s) => a[s] === b[s]);
const sameMe = (a: ShellViewer["me"], b: ShellViewer["me"]) =>
  a === b || (a !== null && b !== null && a.id === b.id && a.showOnline === b.showOnline);

function withCleared(flags: UnreadFlags, sections: readonly SeenSection[]): UnreadFlags {
  return { ...flags, ...Object.fromEntries(sections.map((s) => [s, false])) };
}

/**
 * Keeps the Admin and Plans tabs true to current access, and the unread dots true to what's been seen. The layout's value is
 * fresh on a full load, but layouts don't re-render on client navigation, so
 * each later navigation asks the server again.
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
    !sameMe(initial.me, seen.me)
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

  useEffect(() => {
    if (!inShell || pathname === firstPath.current) return;
    firstPath.current = null;
    let live = true;
    const startedAt = clock.current;
    shellAccess()
      .then((next) => {
        if (!live) return;
        const clearedSince = SEEN_SECTIONS.filter((s) => (clearedAt.current[s] ?? 0) > startedAt);
        const latest = pref.current;
        const me = next.me && latest && latest.at > startedAt ? { ...next.me, showOnline: latest.showOnline } : next.me;
        setViewer({ ...next, unread: withCleared(next.unread, clearedSince), me });
      })
      .catch(() => {
        if (live) setViewer(NONE);
      });
    return () => {
      live = false;
    };
  }, [pathname, inShell]);

  return viewer;
}

/**
 * Wraps signed-in screens in the shell and "Online now"; sign-in, pending, two-step and
 * preview stay bare and never join presence.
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
  // The worker belongs to the signed-in shell. The dev preview renders bare but
  // registers it too, so the Playwright check can see it; nothing ever subscribes there.
  // With the switch off, RegisterWorker removes a worker installed earlier.
  const isPreview = pathname === DEV_PREVIEW_PATH || !!pathname?.startsWith(`${DEV_PREVIEW_PATH}/`);
  const worker = pushEnabled ? (inShell || isPreview ? <RegisterWorker enabled /> : null) : <RegisterWorker enabled={false} />;
  if (!inShell) {
    return (
      <>
        {worker}
        {children}
      </>
    );
  }
  // Shell only: the badge and the handover check run on every signed-in page, never on the bare routes.
  return (
    <OnlineProvider me={current.me} canSee={current.admin}>
      {worker}
      {pushEnabled ? (
        <>
          <BadgeSync enabled />
          <PushDeviceCheck enabled />
        </>
      ) : null}
      <PortalShell isAdmin={current.admin} plans={current.plans} unread={current.unread}>
        {children}
      </PortalShell>
    </OnlineProvider>
  );
}
