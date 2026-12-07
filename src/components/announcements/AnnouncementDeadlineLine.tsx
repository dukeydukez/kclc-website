"use client";

import { formatDeadlineDay, formatSunday } from "@/lib/announcements/schedule";
import { useNextDeadline } from "./useNextDeadline";

/** "Send it by Wednesday, December 9 at 11:59 PM to run Sunday, December 13." */
export default function AnnouncementDeadlineLine() {
  const next = useNextDeadline(60_000);
  if (!next) return <>Send it by Wednesday at 11:59 PM, with your design, script or recording.</>;
  return (
    <>
      Send it by {formatDeadlineDay(next.sunday)} at 11:59 PM to run {formatSunday(next.sunday)}, with your design,
      script or recording.
    </>
  );
}
