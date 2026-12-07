"use client";

import { useEffect, useState } from "react";
import { deadlineFor, earliestEligibleSunday, type IsoDate } from "@/lib/announcements/schedule";

export interface NextDeadline {
  sunday: IsoDate;
  deadline: Date;
  now: Date;
}

/** The next Sunday a request can still make, and when its window closes. Null until mounted. */
export function useNextDeadline(tickMs = 1000): NextDeadline | null {
  const [state, setState] = useState<NextDeadline | null>(null);
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const sunday = earliestEligibleSunday(now);
      setState({ sunday, deadline: deadlineFor(sunday), now });
    };
    tick();
    const id = setInterval(tick, tickMs);
    return () => clearInterval(id);
  }, [tickMs]);
  return state;
}
