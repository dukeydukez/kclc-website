import Link from "next/link";
import { NotFoundMain } from "@/components/SiteChrome";

const NEXT_STEPS = [
  { label: "Plan a visit", href: "/visit" },
  { label: "Watch a service", href: "/watch" },
  { label: "Get in touch", href: "/connect" },
];

const LINK =
  "inline-flex min-h-11 items-center rounded px-2 font-semibold text-navy underline underline-offset-4 hover:text-burgundy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

// data-solid-nav: there's no dark hero here, so the site nav starts in its
// solid navy state (white links on navy) instead of white on white. The top
// padding clears the bar and its service countdown.
export default function NotFound() {
  return (
    <NotFoundMain className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 pb-16 pt-40 text-center">
      <div data-solid-nav="" className="contents">
        <p className="text-xs font-semibold uppercase tracking-widest text-burgundy">Page not found</p>
        <h1 className="mt-2 text-balance font-[family-name:var(--font-display)] text-3xl text-navy">We couldn’t find that page</h1>
        <p className="mt-3 text-pretty text-darktext">It may have moved, or the link may be out of&nbsp;date.</p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center rounded bg-navy px-5 font-semibold text-white hover:bg-navy/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
        >
          Go to the home page
        </Link>
        <section aria-labelledby="next-steps" className="mt-10">
          <h2 id="next-steps" className="text-balance font-[family-name:var(--font-display)] text-xl text-navy">
            Or try one of these
          </h2>
          <ul className="mt-2 flex flex-wrap justify-center gap-x-4">
            {NEXT_STEPS.map((s) => (
              <li key={s.href}>
                <Link href={s.href} className={LINK}>
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </NotFoundMain>
  );
}
