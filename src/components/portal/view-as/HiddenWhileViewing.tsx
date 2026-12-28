import Link from "next/link";
import { pageClass } from "../ui";

export function hiddenWhileViewingCopy(firstName: string): string {
  return `Hidden while viewing as ${firstName}. This is their private account information.`;
}

const HOME_LINK =
  "inline-flex min-h-11 items-center gap-1 rounded text-sm font-semibold text-burgundy underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/**
 * Stands in for a private page (account, security) while viewing as someone.
 * The security pages have no shell, so the way home is on the page itself.
 */
export function HiddenWhileViewing({ firstName }: { firstName: string }) {
  return (
    <div className={pageClass("3xl")}>
      <section className="rounded-lg bg-white p-6 shadow-sm sm:p-8">
        <p data-view-as-hidden="" role="status" className="text-darktext">
          {hiddenWhileViewingCopy(firstName)}
        </p>
        <Link href="/portal" className={`mt-4 ${HOME_LINK}`}>
          <span aria-hidden="true">←</span> Home
        </Link>
      </section>
    </div>
  );
}
