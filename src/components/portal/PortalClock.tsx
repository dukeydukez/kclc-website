"use client";

import { useEffect, useState } from "react";
import { clockReading, msUntilNextMinute } from "@/lib/portal/shell/clock";

/**
 * Toronto time, turning over on the minute. Renders nothing until it mounts so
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

  if (!now) return null;
  const { time, date } = clockReading(now);

  if (look === "bar") {
    return (
      <time dateTime={now.toISOString()} className="text-sm font-semibold tabular-nums text-white/80">
        {time}
      </time>
    );
  }
  return (
    <time dateTime={now.toISOString()} className="mt-4 block text-white/70">
      <span className="block text-xs font-semibold uppercase tracking-label">{date}</span>
      <span className="mt-0.5 block font-[family-name:var(--font-display)] text-2xl tabular-nums text-white">{time}</span>
    </time>
  );
}
