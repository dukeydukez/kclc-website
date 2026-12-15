import Link from "next/link";
import type { EventDetail } from "@/lib/portal/calendar/screen";
import { Badge, ButtonLink, Card, pageClass } from "../ui";
import { ApprovalActions } from "./ApprovalActions";
import { ClashWarning } from "./ClashWarning";
import { LEAD_TIME_NOTE, LeadTimeFlag, LeadershipOnlyBadge, OnWebsiteBadge, StatusBadge } from "./EventBadges";
import { AddToCalendar } from "./AddToCalendar";
import { DeleteEventButton } from "./DeleteEventButton";
import { keepTimes } from "./EventList";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-xs font-semibold uppercase tracking-label text-burgundy">{label}</dt>
      <dd className="min-w-0 text-darktext [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** One event: when, where, who, its flags, and the actions this person may take. */
export function EventDetailView({ detail, editHref }: { detail: EventDetail; editHref: string }) {
  return (
    <div className={pageClass("4xl")}>
      <p className="mb-4">
        <Link href="/portal/calendar" className="inline-flex min-h-11 items-center rounded text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy">
          <span aria-hidden="true">←&nbsp;</span>Back to the calendar
        </Link>
      </p>
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">{detail.theme ?? "Staff calendar"}</p>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy [overflow-wrap:anywhere] sm:text-4xl">{detail.title}</h1>
        <div className="mt-3 flex flex-wrap gap-2">
          <StatusBadge status={detail.status} />
          {detail.priority ? (
            <Badge tone="burgundy" dot>
              {detail.priority}
            </Badge>
          ) : null}
          {detail.leadershipOnly ? <LeadershipOnlyBadge /> : null}
          {detail.onWebsite ? <OnWebsiteBadge /> : null}
          {detail.leadTime ? <LeadTimeFlag /> : null}
        </div>
      </header>

      <div className="space-y-6">
        {detail.leadTime ? <p className="rounded-md border border-gold bg-gold/10 px-4 py-3 text-sm text-navy">{LEAD_TIME_NOTE}</p> : null}
        <ClashWarning groups={detail.clashes} incomplete={detail.incomplete} audience={detail.canApprove ? "approver" : "proposer"} />

        <Card id="details-heading" title="Details">
          <dl className="divide-y divide-silver/60">
            <Row label="When">
              {keepTimes(detail.when)}
              {detail.repeat ? <span className="block text-sm text-subtext">{detail.repeat}</span> : null}
            </Row>
            <Row label="Where">{detail.locationName ?? "Not set"}</Row>
            <Row label="Ministry">{detail.ministryName}</Row>
            <Row label="Owner">{detail.ownerName ?? "Not set"}</Row>
            <Row label="Support">{detail.supportTeams.length > 0 ? detail.supportTeams.join(", ") : "None needed"}</Row>
            <Row label="Visibility">{detail.visibilityLabel}</Row>
            {detail.publicSummary ? <Row label="Website summary">{detail.publicSummary}</Row> : null}
            {detail.notes ? (
              <Row label="Notes">
                <span className="block max-w-[56ch] whitespace-pre-line">{detail.notes}</span>
              </Row>
            ) : null}
          </dl>
        </Card>

        {detail.addToCalendar ? (
          <AddToCalendar googleUrl={detail.addToCalendar.googleUrl} icsHref={detail.addToCalendar.icsHref} repeats={detail.repeat !== null} proposed={detail.status === "proposed"} />
        ) : null}

        {detail.canApprove || detail.canDecline || detail.canEdit || detail.canDelete ? (
          <Card id="actions-heading" title="Actions">
            <div className="space-y-4">
              <ApprovalActions eventId={detail.id} title={detail.title} canApprove={detail.canApprove} canDecline={detail.canDecline} />
              {detail.canEdit || detail.canDelete ? (
                <div className="flex flex-wrap items-center gap-4 border-t border-silver/70 pt-4">
                  {detail.canEdit ? (
                    <ButtonLink href={editHref} variant="secondary">
                      Edit event
                    </ButtonLink>
                  ) : null}
                  {detail.canDelete ? <DeleteEventButton eventId={detail.id} title={detail.title} /> : null}
                </div>
              ) : null}
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
