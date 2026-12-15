"use client";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { createPortalBrowserClient } from "../supabase/browser";
import {
  HIDDEN_UNTRACK_MS,
  ONLINE_PREF_EVENT,
  ONLINE_TOPIC,
  type OnlineMe,
  type OnlinePrefDetail,
  onlineIds,
} from "./presence";

const NOBODY: ReadonlySet<string> = new Set();

/** Swallows a Realtime call's failure: presence is a nicety, never an error screen. */
function quietly(run: () => Promise<unknown>): void {
  try {
    run().catch(() => {});
  } catch {
    // A synchronous throw from the client is just as ignorable.
  }
}

type Presence = {
  /** Whether the viewer wants to be seen (their saved switch). */
  setWant: (want: boolean) => void;
  stop: () => void;
};

/**
 * Joins the channel and keeps `track()` in step with three things: the channel is joined,
 * the viewer wants to be seen, and the tab hasn't been hidden for HIDDEN_UNTRACK_MS.
 * Realtime rejoins on its own after a drop; we only track again on each SUBSCRIBED.
 */
function startPresence(
  client: SupabaseClient,
  me: OnlineMe,
  onIds: (ids: ReadonlySet<string>) => void,
): Presence {
  let live = true;
  let channel: RealtimeChannel | null = null;
  let joined = false;
  let tracked = false;
  let want = me.showOnline;
  let idle = false;
  let hiddenTimer: ReturnType<typeof setTimeout> | undefined;

  const reconcile = () => {
    if (!live || !channel || !joined) return;
    const should = want && !idle;
    const ch = channel;
    if (should && !tracked) {
      tracked = true;
      quietly(() => ch.track({ at: Date.now() }));
    } else if (!should && tracked) {
      tracked = false;
      quietly(() => ch.untrack());
    }
  };

  const onVisibility = () => {
    clearTimeout(hiddenTimer);
    if (document.visibilityState === "hidden") {
      hiddenTimer = setTimeout(() => {
        idle = true;
        reconcile();
      }, HIDDEN_UNTRACK_MS);
    } else {
      idle = false;
      reconcile();
    }
  };

  const join = () => {
    const ch = client.channel(ONLINE_TOPIC, { config: { private: true, presence: { key: me.id } } });
    channel = ch;
    ch.on("presence", { event: "sync" }, () => {
      if (live) onIds(onlineIds(ch.presenceState(), me.id));
    }).subscribe((status) => {
      if (!live) return;
      // A fresh join (first or after a drop) starts with nothing tracked server-side.
      tracked = false;
      joined = status === "SUBSCRIBED";
      if (!joined) onIds(NOBODY);
      reconcile();
    });
  };

  document.addEventListener("visibilitychange", onVisibility);
  onVisibility();
  // Hand Realtime the session JWT first: the private channel's RLS reads it on join.
  client.realtime
    .setAuth()
    .then(() => {
      if (live) join();
    })
    .catch(() => {});

  return {
    setWant: (next) => {
      want = next;
      reconcile();
    },
    stop: () => {
      live = false;
      clearTimeout(hiddenTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      const ch = channel;
      if (ch) quietly(() => client.removeChannel(ch));
    },
  };
}

/**
 * Who has the portal open right now, for viewers allowed to see it (`canSee`), else null.
 * Everyone signed in joins and announces themselves unless they've switched it off; the
 * viewer is never in the set. Failures stay quiet: an admin just sees nobody online.
 */
export function useOnlinePresence({
  me,
  canSee,
  client,
}: {
  me: OnlineMe | null;
  canSee: boolean;
  client?: SupabaseClient;
}): ReadonlySet<string> | null {
  const [ids, setIds] = useState<ReadonlySet<string>>(NOBODY);
  const presence = useRef<Presence | null>(null);
  const id = me?.id ?? null;
  const showOnline = me?.showOnline ?? false;
  const wantRef = useRef(showOnline);

  useEffect(() => {
    if (!id) return;
    let p: Presence;
    try {
      p = startPresence(client ?? createPortalBrowserClient(), { id, showOnline: wantRef.current }, setIds);
    } catch {
      return;
    }
    presence.current = p;
    const onPref = (e: Event) => {
      const want = (e as CustomEvent<OnlinePrefDetail>).detail?.showOnline;
      if (typeof want !== "boolean") return;
      wantRef.current = want;
      p.setWant(want);
    };
    window.addEventListener(ONLINE_PREF_EVENT, onPref);
    return () => {
      window.removeEventListener(ONLINE_PREF_EVENT, onPref);
      p.stop();
      presence.current = null;
      setIds(NOBODY);
    };
  }, [id, client]);

  // A fresh shell value (after navigation) can carry a changed switch.
  useEffect(() => {
    wantRef.current = showOnline;
    presence.current?.setWant(showOnline);
  }, [showOnline]);

  return id && canSee ? ids : null;
}
