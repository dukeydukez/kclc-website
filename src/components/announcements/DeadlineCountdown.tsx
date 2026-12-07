"use client";

import { formatSundayShort } from "@/lib/announcements/schedule";
import { useNextDeadline } from "./useNextDeadline";

const pad = (n: number) => String(n).padStart(2, "0");

/** Replaces the service countdown on /announcements: counts down to the next request cutoff. */
export default function DeadlineCountdown() {
  const next = useNextDeadline();
  if (!next) return null;
  const ms = Math.max(0, next.deadline.getTime() - next.now.getTime());
  const days = Math.floor(ms / 86_400_000);
  const hours = Math.floor((ms / 3_600_000) % 24);
  const minutes = Math.floor((ms / 60_000) % 60);
  const seconds = Math.floor((ms / 1000) % 60);
  return (
    <div className="flex items-center justify-center gap-2 bg-navy-light/80 px-4 py-1.5 text-xs tracking-wide text-white/70">
      <span className="font-semibold uppercase">Deadline for {formatSundayShort(next.sunday)} in</span>
      <span className="font-mono font-bold text-gold">
        {days}d {pad(hours)}h {pad(minutes)}m {pad(seconds)}s
      </span>
    </div>
  );
}
