import Link from "next/link";
import { NotFoundMain } from "@/components/SiteChrome";

export default function NotFound() {
  return (
    <NotFoundMain className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-burgundy">Page not found</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl text-navy">We couldn’t find that page</h1>
      <p className="mt-3 text-darktext">It may have moved, or the link may be out of date.</p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-11 items-center rounded bg-navy px-5 font-semibold text-white hover:bg-navy/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
      >
        Go to the home page
      </Link>
    </NotFoundMain>
  );
}
