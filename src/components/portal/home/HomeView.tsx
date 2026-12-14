import Link from "next/link";
import type { HomeData, HomePost } from "@/lib/portal/home/select";
import { Badge, ButtonLink, Card, EmptyState } from "../ui";
import { ThemeCard } from "./ThemeCard";

const LINK = "rounded text-navy underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

function WeekCard({ events }: { events: HomeData["events"] }) {
  return (
    <Card id="week-heading" eyebrow="Next seven days" title="This week" action={<ButtonLink href="/portal/calendar" variant="quiet">Open calendar</ButtonLink>} className="lg:col-span-2">
      {events.length === 0 ? (
        <EmptyState title="Nothing on the calendar in the next seven days">
          Events appear here once they're added to the staff calendar.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-silver/60">
          {events.map((e) => (
            <li key={e.key} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
              <div>
                <p className="font-semibold text-navy">{e.title}</p>
                <p className="text-sm text-subtext">{e.when}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge tone="neutral">{e.ministry}</Badge>
                {e.proposed ? <Badge tone="gold">Proposed</Badge> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function KeyDatesCard({ dates }: { dates: HomeData["keyDates"] }) {
  return (
    <Card id="dates-heading" eyebrow="Coming up" title="Key dates">
      {dates.length === 0 ? (
        <EmptyState title="No key dates coming up" />
      ) : (
        <ul className="space-y-4">
          {dates.map((d) => (
            <li key={d.id} className="border-l-2 border-gold pl-3">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-burgundy">{d.date}</p>
              <p className="text-sm text-navy">{d.label}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function QuickLinksCard({ links }: { links: HomeData["quickLinks"] }) {
  return (
    <Card id="links-heading" eyebrow="Shortcuts" title="Quick links">
      <ul className="-mx-2">
        {links.map((l) => (
          <li key={l.label}>
            <a
              href={l.href}
              {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="group flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-2 hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
            >
              <span>
                <span className="block font-semibold text-navy">{l.label}</span>
                <span className="block text-xs text-subtext">{l.description}</span>
                {l.external ? <span className="sr-only"> (opens in a new tab)</span> : null}
              </span>
              <span aria-hidden="true" className="text-gold transition-transform duration-200 group-hover:translate-x-1">
                {l.external ? "↗" : "→"}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PostsCard({ id, eyebrow, title, posts, empty }: { id: string; eyebrow: string; title: string; posts: HomePost[]; empty: string }) {
  return (
    <Card id={id} eyebrow={eyebrow} title={title} action={<ButtonLink href="/portal/updates" variant="quiet">All updates</ButtonLink>}>
      {posts.length === 0 ? (
        <EmptyState title={empty}>New posts show up here as soon as they're shared.</EmptyState>
      ) : (
        <ul className="space-y-5">
          {posts.map((p) => (
            <li key={p.id}>
              <p className="text-xs text-subtext">
                <span className="font-semibold text-burgundy">{p.ministry}</span> · {p.date}
              </p>
              <Link href={`/portal/updates#post-${p.id}`} className={`mt-0.5 inline-block font-semibold ${LINK}`}>
                {p.title}
              </Link>
              {p.excerpt ? <p className="mt-1 text-sm text-darktext/80">{p.excerpt}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The portal home. Presentational: the page and the preview pass the data in. */
export function HomeView({ data }: { data: HomeData }) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-burgundy">{data.todayLabel}</p>
        <h1 className="mt-1 font-[family-name:var(--font-display)] text-3xl text-navy sm:text-4xl">Welcome back</h1>
      </header>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-3">
          <ThemeCard theme={data.theme} />
        </div>
        <WeekCard events={data.events} />
        <KeyDatesCard dates={data.keyDates} />
        <PostsCard id="church-heading" eyebrow="Church-wide" title="Announcements" posts={data.churchPosts} empty="No church-wide announcements yet" />
        <PostsCard id="ministry-heading" eyebrow="From the ministries" title="Ministry updates" posts={data.ministryPosts} empty="No ministry updates yet" />
        <QuickLinksCard links={data.quickLinks} />
      </div>
    </main>
  );
}
