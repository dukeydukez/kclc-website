import Link from "next/link";
import { Card, buttonClass } from "../ui";

// Lines that change what staff should tap sit above the buttons.
const NOTICE = "max-w-[60ch] text-sm font-semibold text-navy";
const LINK = "font-semibold text-burgundy underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/** Copy one event (or its whole series) into a personal calendar. */
export function AddToCalendar({
  googleUrl,
  icsHref,
  repeats,
  proposed,
}: {
  googleUrl: string;
  icsHref: string;
  repeats: boolean;
  proposed: boolean;
}) {
  return (
    <Card id="add-to-calendar-heading" title="Add to your calendar">
      <div className="space-y-4">
        {proposed ? <p className={NOTICE}>This event isn’t approved yet. If it’s declined, delete it from your calendar.</p> : null}
        {/* Google's phone page drops a link's repeat (seen on iPhone Safari, December 15, 2026). */}
        {repeats ? <p className={NOTICE}>On a phone, tap Apple or Outlook to get every date. Google adds only the first one.</p> : null}
        <div className="flex flex-wrap gap-3">
          <a href={googleUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>
            Google Calendar<span className="sr-only"> (opens in a new tab)</span>
          </a>
          <a href={icsHref} download className={buttonClass("secondary")}>
            Apple or Outlook<span className="sr-only"> (downloads a calendar file)</span>
          </a>
        </div>
        <p className="max-w-[60ch] text-sm text-subtext">
          {repeats ? "Apple or Outlook adds every date in the series. " : null}
          It’s a copy, so if the event changes, your calendar won’t. To keep every staff event current, use the{" "}
          <Link href="/portal/account#calendar-link" className={LINK}>
            calendar link on your account page
          </Link>
          .
        </p>
      </div>
    </Card>
  );
}
