const ZONE = "America/Toronto";
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const TIME = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "numeric", minute: "2-digit" });
const MONTH_DAY = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, month: "long", day: "numeric" });

/** "Today, 3:12 PM" for today in Toronto, otherwise "December 12". */
export function formatWhatsNewStamp(at: Date, now: Date): string {
  if (DAY_KEY.format(at) === DAY_KEY.format(now)) return `Today, ${TIME.format(at).replace(/\s/g, " ")}`;
  return MONTH_DAY.format(at);
}
