"use client";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import type { Database } from "../database.types";
import { createPortalBrowserClient } from "../supabase/browser";
import { onPrefChange } from "./prefSync";
import { HIDDEN_UNTRACK_MS, ONLINE_TOPIC, type OnlineMe, onlineIds } from "./presence";
import { readOwnShowOnline } from "./readOwn";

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

/** The saved switch, or null when it can't be read (keep the last known choice then). */
async function rereadShowOnline(client: SupabaseClient<Database>): Promise<boolean | null> {
  try {
    return await readOwnShowOnline(client);
  } catch {
    return null;
  }
}

/**
 * Joins the channel and keeps `track()` in step with three things: the channel is joined,
 * the viewer wants to be seen, and the tab hasn't been hidden for HIDDEN_UNTRACK_MS.
 * Realtime rejoins on its own after a drop; we only track again on each SUBSCRIBED.
 * Each return to the tab re-reads the saved switch first, so a change made on another
 * device applies before this tab announces itself again. If that read fails the tab
 * stays hidden: an opt-out made elsewhere must never be overridden by a guess.
 */
function startPresence(
  client: SupabaseClient<Database>,
  me: OnlineMe,
  onIds: (ids: ReadonlySet<string>) => void,
): Presence {
  let live = true;
  let channel: RealtimeChannel | null = null;
  let joined = false;
  let tracked = false;
  let want = me.showOnline;
  let idle = false;
  // Set when a return-to-tab re-read of the saved switch fails: with no answer we can't
  // honour an opt-out made elsewhere, so stay hidden until a read succeeds or the switch is flipped here.
  let unverified = false;
  let hiddenTimer: ReturnType<typeof setTimeout> | undefined;
  // Bumped on every visibility change and every explicit switch value, so a re-read that
  // resolves late never overrides something newer.
  let visits = 0;
  let prefs = 0;

  const reconcile = () => {
    if (!live || !channel || !joined) return;
    const should = want && !idle && !unverified;
    const ch = channel;
    if (should && !tracked) {
      tracked = true;
      quietly(() => ch.track({ at: Date.now() }));
    } else if (!should && tracked) {
      tracked = false;
      quietly(() => ch.untrack());
    }
  };

  const startHiddenTimer = () => {
    hiddenTimer = setTimeout(() => {
      idle = true;
      reconcile();
    }, HIDDEN_UNTRACK_MS);
  };

  // Back on the tab: re-read the saved switch, then apply it. An idle tab stays untracked
  // until the answer arrives; a failed read stays hidden (privacy over a stale choice).
  const onReturn = (visit: number) => {
    const prefsAtStart = prefs;
    void rereadShowOnline(client).then((saved) => {
      if (!live || visit !== visits) return;
      if (prefs === prefsAtStart) {
        if (saved === null) unverified = true;
        else {
          unverified = false;
          want = saved;
        }
      }
      idle = false;
      reconcile();
    });
  };

  const onVisibility = () => {
    clearTimeout(hiddenTimer);
    visits += 1;
    if (document.visibilityState === "hidden") startHiddenTimer();
    else onReturn(visits);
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
  // The value handed in is fresh from the shell, so only a tab that starts hidden needs work now.
  if (document.visibilityState === "hidden") startHiddenTimer();
  // Hand Realtime the session JWT first: the private channel's RLS reads it on join.
  client.realtime
    .setAuth()
    .then(() => {
      if (live) join();
    })
    .catch(() => {});

  return {
    setWant: (next) => {
      prefs += 1;
      want = next;
      unverified = false;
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
  client?: SupabaseClient<Database>;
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
    // This tab's switch (window event) and any other tab of this browser (BroadcastChannel or storage).
    const stopPrefs = onPrefChange((want) => {
      wantRef.current = want;
      p.setWant(want);
    });
    return () => {
      stopPrefs();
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
