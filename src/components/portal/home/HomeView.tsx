import Link from "next/link";
import { PROPOSE_EVENT_ENABLED } from "@/lib/portal/home/links";
import type { HomeData, HomePost } from "@/lib/portal/home/select";
import { DRAFT_LABEL } from "@/lib/portal/plans/view";
import type { PushContext } from "@/lib/portal/push/context";
import type { PushClientConfig } from "@/lib/portal/push/load";
import { PushOptInCard } from "../push/PushOptInCard";
import { Badge, ButtonLink, Card, EmptyState, pageClass } from "../ui";
import { BirthdayShoutout } from "./BirthdayShoutout";
import { OnlineNow } from "./OnlineNow";
import { ThemeCard } from "./ThemeCard";
import { ThemeStrip } from "./ThemeStrip";
import { WhatsNew } from "./WhatsNew";

const LINK = "rounded text-navy underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

function WeekCard({ events, proposeEnabled }: { events: HomeData["events"]; proposeEnabled: boolean }) {
  return (
    <Card
      id="week-heading"
      title="This week"
      className="lg:col-span-2"
      headerAlign="baseline"
      action={
        <>
          <ButtonLink href="/portal/calendar" variant="quiet">
            Open calendar
          </ButtonLink>
          {/* Phones get Propose under the list, so the title row stays one line and the first event clears the tab bar. */}
          {proposeEnabled ? (
            <span className="hidden sm:inline-flex">
              <ButtonLink href="/portal/calendar/new" variant="primary">
                Propose an event
              </ButtonLink>
            </span>
          ) : null}
        </>
      }
    >
      {events.length === 0 ? (
        <EmptyState title="Nothing on the calendar in the next seven days">
          Events appear here once they’re added to the staff calendar.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-silver/60">
          {events.map((e) => (
            <li key={e.key} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
              <div>
                <p className="font-semibold text-navy">{e.title}</p>
                <p className="text-sm text-subtext">{e.when}</p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                <Badge tone="neutral">{e.ministry}</Badge>
                {e.priority ? (
                  <Badge tone="burgundy" dot>
                    {e.priority}
                  </Badge>
                ) : null}
                {e.proposed ? <Badge tone="gold">Proposed</Badge> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {proposeEnabled ? (
        <div className="mt-5 sm:hidden">
          <ButtonLink href="/portal/calendar/new" variant="primary">
            Propose an event
          </ButtonLink>
        </div>
      ) : null}
    </Card>
  );
}

function KeyDatesCard({ dates }: { dates: HomeData["keyDates"] }) {
  return (
    <Card id="dates-heading" title="Key dates">
      {dates.length === 0 ? (
        <EmptyState title="No key dates coming up" />
      ) : (
        <ul className="space-y-4">
          {dates.map((d) => (
            <li key={d.id} className="border-l-2 border-gold pl-3">
              <p className="text-xs font-semibold uppercase tracking-label text-burgundy">{d.date}</p>
              <p className="flex flex-wrap items-center gap-2 text-sm text-navy">
                <span>{d.label}</span>
                {d.proposed ? <Badge tone="gold">Proposed</Badge> : null}
              </p>
              {d.blackout ? <p className="mt-0.5 text-tab font-semibold text-burgundy">Reserved: no other events</p> : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The writer's "2027 plan" card: the next plan date, then each of their plans with where it stands. */
function PlanCard({ card }: { card: NonNullable<HomeData["plan"]> }) {
  return (
    <Card id="plan-heading" title="2027 plan">
      <p className="text-sm font-semibold text-burgundy">{card.dateLine}</p>
      <ul className="mt-3 space-y-2">
        {card.plans.map((p) => (
          <li key={p.ministryId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <Link href={p.href} className={`inline-flex min-h-11 items-center font-semibold ${LINK}`}>
              {p.name}
            </Link>
            <Badge tone={p.label === "Final" ? "navy" : p.label === DRAFT_LABEL ? "gold" : "neutral"}>{p.label}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const QUICK_LINK =
  "group flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-2 hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

function QuickLinkBody({ link }: { link: HomeData["quickLinks"][number] }) {
  return (
    <>
      <span>
        <span className="block font-semibold text-navy">{link.label}</span>
        <span className="block text-xs text-subtext">{link.description}</span>
        {link.external ? <span className="sr-only"> (opens in a new tab)</span> : null}
      </span>
      <span aria-hidden="true" className="text-burgundy transition-transform duration-200 ease-standard group-hover:translate-x-1">
        {link.external ? "↗" : "→"}
      </span>
    </>
  );
}

/** App routes go through next/link; static pages load in full; external links open a new tab. */
function QuickLinksCard({ links }: { links: HomeData["quickLinks"] }) {
  return (
    <Card id="links-heading" title="Quick links">
      <ul className="-mx-2">
        {links.map((l) => (
          <li key={l.label}>
            {l.external ? (
              <a href={l.href} target="_blank" rel="noopener noreferrer" className={QUICK_LINK}>
                <QuickLinkBody link={l} />
              </a>
            ) : l.staticPage ? (
              <a href={l.href} className={QUICK_LINK}>
                <QuickLinkBody link={l} />
              </a>
            ) : (
              <Link href={l.href} className={QUICK_LINK}>
                <QuickLinkBody link={l} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

type PostsCardProps = { id: string; title: string; posts: HomePost[]; empty: string; more: string };

function PostsCard({ id, title, posts, empty, more }: PostsCardProps) {
  return (
    <Card id={id} title={title}>
      {posts.length === 0 ? (
        <EmptyState title={empty}>New posts show up here as soon as they’re shared.</EmptyState>
      ) : (
        <ul className="space-y-5">
          {posts.map((p) => (
            <li key={p.id}>
              <p className="text-xs text-subtext">
                <span className="font-semibold text-burgundy">{p.ministry}</span> · {p.date}
              </p>
              <Link href={`/portal/updates#post-${p.id}`} className={`inline-flex min-h-11 items-center font-semibold ${LINK}`}>
                {p.title}
              </Link>
              {p.excerpt ? <p className="mt-1 text-sm text-darktext/80">{p.excerpt}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 border-t border-silver/70 pt-2">
        <ButtonLink href="/portal/updates" variant="quiet" className="-ml-1">
          {more}
        </ButtonLink>
      </div>
    </Card>
  );
}

const NO_PUSH: PushClientConfig = { enabled: false, vapidKey: null };

/** The portal home. Presentational: the page and the preview pass the data in. */
export function HomeView({
  data,
  proposeEnabled = PROPOSE_EVENT_ENABLED,
  push = NO_PUSH,
  alertsPreview,
}: {
  data: HomeData;
  proposeEnabled?: boolean;
  /** The alerts switch and public key; off unless the page passes it. */
  push?: PushClientConfig;
  /** Dev preview only: freeze the alerts card in a state. */
  alertsPreview?: PushContext;
}) {
  return (
    <div className={pageClass()}>
      <header className="mb-4 sm:mb-6">
        <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">{data.todayLabel}</p>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">{data.greeting}</h1>
      </header>
      <BirthdayShoutout people={data.birthdays} />
      <OnlineNow people={data.people} />
      {push.enabled ? (
        <div className="mb-6 min-w-0 empty:hidden">
          <PushOptInCard enabled vapidKey={push.vapidKey} preview={alertsPreview} />
        </div>
      ) : null}
      <div className="mb-6 min-w-0">
        <WhatsNew items={data.whatsNew.items} more={data.whatsNew.more} moreBySection={data.whatsNew.moreBySection} latestChange={data.whatsNew.latestChange} />
      </div>
      {/* grid-cols-1 + min-w-0 on every child: an implicit auto track would size to the widest unbreakable content and overflow at 390. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-3 lg:col-span-3">
          <ThemeCard theme={data.theme} />
          <ThemeStrip currentMonth={data.theme?.month ?? null} />
        </div>
        <WeekCard events={data.events} proposeEnabled={proposeEnabled} />
        <KeyDatesCard dates={data.keyDates} />
        {data.plan ? <PlanCard card={data.plan} /> : null}
        <PostsCard id="church-heading" title="Announcements" posts={data.churchPosts} empty="No announcements yet" more="All announcements" />
        <PostsCard id="ministry-heading" title="Ministry updates" posts={data.ministryPosts} empty="No ministry updates yet" more="All ministry updates" />
        <QuickLinksCard links={data.quickLinks} />
      </div>
    </div>
  );
}
