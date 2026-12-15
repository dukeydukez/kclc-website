// The portal clock reads Toronto time, the church's time zone, so everyone sees
// the same clock as the calendar whatever their device is set to.
import { TORONTO } from "../calendar/zone";

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, hour: "numeric", minute: "2-digit" });
const DATE = new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, weekday: "long", month: "long", day: "numeric" });

export type ClockReading = { time: string; date: string };

/** "7:58 AM" and "Tuesday, December 15", in Toronto. */
export function clockReading(now: Date): ClockReading {
  return { time: TIME.format(now).replace(/ /g, " "), date: DATE.format(now) };
}

/** Milliseconds until the next whole minute, so the clock turns on time. */
export function msUntilNextMinute(now: Date): number {
  return 60_000 - (now.getTime() % 60_000);
}
