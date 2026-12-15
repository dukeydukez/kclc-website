"use client";

import { useEffect, useState } from "react";
import { clockReading, msUntilNextMinute } from "@/lib/portal/shell/clock";

/**
 * Toronto time, turning over on the minute. Shows no time until it mounts so
 * the server's time never mismatches the browser's. Not a live region: a
 * screen reader shouldn't announce every minute.
 */
export function PortalClock({ look }: { look: "sidebar" | "bar" }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = new Date();
      setNow(current);
      timer = setTimeout(tick, msUntilNextMinute(current));
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      tick();
    };
    tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const reading = now ? clockReading(now) : null;

  // The box keeps its size before mount, so the nav and Account link never shift.
  if (look === "bar") {
    return (
      <span className="inline-block min-w-[4.5rem] text-right">
        {now && reading ? (
          <time dateTime={now.toISOString()} className="text-sm tabular-nums text-white/60">
            {reading.time}
          </time>
        ) : null}
      </span>
    );
  }
  return (
    <div className="mt-4 h-14">
      {now && reading ? (
        <time dateTime={now.toISOString()} className="block text-white/70">
          <span className="block text-xs font-semibold uppercase tracking-label">{reading.date}</span>
          <span className="mt-0.5 block font-[family-name:var(--font-display)] text-2xl tabular-nums text-white">{reading.time}</span>
        </time>
      ) : null}
    </div>
  );
}
