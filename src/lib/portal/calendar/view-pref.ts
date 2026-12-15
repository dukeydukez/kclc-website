/**
 * Which calendar tab opens when a link doesn't name one. Phones open on the
 * Agenda list (the month grid is only dots at phone width), and each device
 * remembers the last Month or Agenda tab its person picked.
 */
export type CalendarTabName = "month" | "agenda" | "queue";
type SavedView = "month" | "agenda";

export const CALENDAR_VIEW_COOKIE = "kclc_calendar_view";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** iPhone, iPod or an Android phone (Android tablets leave "Mobile" out). iPads count as tablets. */
const PHONE_UA = /\b(iPhone|iPod)\b|\bAndroid\b.*\bMobile\b/i;

/** Sec-CH-UA-Mobile wins when the browser sends it; otherwise read the user agent. */
export function isPhone(userAgent: string | null, chMobile: string | null): boolean {
  if (chMobile === "?1") return true;
  if (chMobile === "?0") return false;
  return userAgent ? PHONE_UA.test(userAgent) : false;
}

const asTab = (v: unknown): CalendarTabName | undefined =>
  v === "month" || v === "agenda" || v === "queue" ? v : undefined;
const asSaved = (v: unknown): SavedView | undefined => (v === "month" || v === "agenda" ? v : undefined);

/** The link's tab, then the saved choice, then Agenda on phones and Month elsewhere. */
export function chooseCalendarTab(input: { requested: unknown; saved: unknown; phone: boolean }): CalendarTabName {
  return asTab(input.requested) ?? asSaved(input.saved) ?? (input.phone ? "agenda" : "month");
}

/**
 * The tab to remember: only one the link named and the page then showed. A
 * non-leader asking for the queue sees Month, so nothing is saved, and the
 * queue itself never is.
 */
export function rememberableView(requested: unknown, shown: CalendarTabName): SavedView | undefined {
  return requested === shown ? asSaved(shown) : undefined;
}

/** The cookie that remembers a Month or Agenda choice. Holds no personal data. Secure only over HTTPS, so dev over http still saves it. */
export function viewCookie(view: SavedView, secure: boolean): string {
  return `${CALENDAR_VIEW_COOKIE}=${view}; Path=/portal/calendar; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure ? "; Secure" : ""}`;
}
