// Wording for two-step change alerts (migration 20261226000100). Pure: no I/O.
// These emails never carry a code, a secret, a setup key or a factor id: only
// what changed, when, and what to do if it wasn't the person.
import { escapeHtml } from "@/lib/announcements/emails";
import { keepWhole } from "../files/sensitive";
import { layout, subjectSafe, type PortalEmail } from "../email/templates";

export type AlertEvent = "factor_added" | "factor_removed" | "factor_unledgered";

export const ALERT_EVENTS: readonly AlertEvent[] = ["factor_added", "factor_removed", "factor_unledgered"];

export type AlertFacts = {
  event: AlertEvent;
  factorType: string | null;
  occurredAt: Date;
  personName: string | null;
  personEmail: string | null;
  /** Frozen when the alert was queued: an approved super admin, or a member of a ministry with a sensitive folder. */
  personOpensSensitive: boolean;
};

const TORONTO = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Toronto",
  month: "long",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "December 16, 2026 at 3:42 p.m." in Toronto time, whatever the server's zone. */
export function formatAlertTime(at: Date): string {
  const parts = Object.fromEntries(TORONTO.formatToParts(at).map((p) => [p.type, p.value]));
  const half = String(parts.dayPeriod).toUpperCase() === "AM" ? "a.m." : "p.m.";
  return `${parts.month} ${parts.day}, ${parts.year} at ${parts.hour}:${parts.minute} ${half}`;
}

/** With its article. The portal only sets up authenticator apps; anything else gets the general name. */
function method(factorType: string | null): string {
  return factorType === "totp" || factorType === null ? "an authenticator app" : "a two-step sign-in method";
}

/**
 * Binds the last two words with a no-break space so a paragraph never ends on a lone word. HTML only; the plain text stays as written.
 * A last word over 20 characters (a long email) stays as it is: gluing it would push a short word onto the next line with it.
 */
const bindEnd = (p: string) => p.replace(/ (\S{1,20})$/, "\u00a0$1");

/** Whole personal names never split across lines in the HTML. */
function bindNames(escaped: string, names: readonly string[]): string {
  return names.reduce((out, name) => out.split(escapeHtml(name)).join(escapeHtml(keepWhole(name))), escaped);
}

function build(subject: string, heading: string, paragraphs: readonly string[], names: readonly string[] = []): PortalEmail {
  const html = layout(
    escapeHtml(heading),
    paragraphs.map((p) => `<p>${bindEnd(bindNames(escapeHtml(p), names))}</p>`).join("\n"),
  );
  const text = [heading, "", ...paragraphs.flatMap((p, i) => (i === 0 ? [p] : ["", p]))].join("\n");
  return { subject: subjectSafe(subject), html, text };
}

/** The email to the account's owner. Null for an event only super admins hear about. */
export function personAlertEmail(facts: AlertFacts): PortalEmail | null {
  const when = formatAlertTime(facts.occurredAt);
  const what = method(facts.factorType);
  const names = facts.personName ? [facts.personName] : [];
  const greeting = facts.personName ? `Hi ${facts.personName},` : "Hello,";
  const ifNotYou = "If this was you, you don’t need to do anything. If this wasn’t you, tell Dwayne right away.";
  if (facts.event === "factor_added") {
    return build("Two-step sign-in: a new authenticator was added", "A new authenticator was added", [
      greeting,
      `On ${when}, ${what} was added to your KCLC staff portal account.`,
      ...(facts.personOpensSensitive ? ["For your safety, it can’t open sensitive folders until a day has passed."] : []),
      ifNotYou,
    ], names);
  }
  if (facts.event === "factor_removed") {
    return build("Two-step sign-in: an authenticator was removed", "An authenticator was removed", [
      greeting,
      `On ${when}, ${what} was removed from your KCLC staff portal account.`,
      ifNotYou,
    ], names);
  }
  return null;
}

/** The email to every other approved super admin. */
export function adminAlertEmail(facts: AlertFacts): PortalEmail {
  const when = formatAlertTime(facts.occurredAt);
  const what = method(facts.factorType);
  const who = facts.personName || facts.personEmail || "a staff member";
  const whoWithEmail = facts.personEmail && facts.personName ? `${facts.personName} (${facts.personEmail})` : who;
  const names = facts.personName ? [facts.personName] : [];
  const theirs = facts.personName ? `${facts.personName}’s` : "their";
  if (facts.event === "factor_unledgered") {
    return build(`Two-step sign-in check: ${who}`, "An authenticator the portal didn’t see added", [
      `The daily check found ${what} on the staff portal account of ${whoWithEmail} that the portal has no record of being added. It was found on ${when} and can’t open sensitive folders until a day after that.`,
      `Ask ${facts.personName || "them"} whether they added it. If they didn’t, treat ${theirs} account as taken over.`,
    ], names);
  }
  const change = facts.event === "factor_added" ? `${what} was added to` : `${what} was removed from`;
  return build(`Two-step sign-in changed: ${who}`, "Two-step sign-in changed", [
    `On ${when}, ${change} the staff portal account of ${whoWithEmail}.`,
    "We’ve emailed them too. If they tell you it wasn’t them, treat their account as taken over.",
  ], names);
}
