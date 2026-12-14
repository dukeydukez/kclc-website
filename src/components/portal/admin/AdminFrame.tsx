import Link from "next/link";
import type { ReactNode } from "react";
import { pageClass } from "../ui";

const LINKS = [
  { href: "/portal/admin", label: "Approvals" },
  { href: "/portal/admin/people", label: "People" },
  { href: "/portal/admin/ministries", label: "Ministries" },
  { href: "/portal/admin/folders", label: "Folders" },
  { href: "/portal/admin/key-dates", label: "Key dates" },
  { href: "/portal/admin/digest", label: "Digest" },
  { href: "/portal/admin/audit", label: "Audit log" },
] as const;

type Load = { kind: "ok" } | { kind: "forbidden" } | { kind: "error" };

/** Admin page frame inside the portal shell, with the admin sub-navigation. Shows a refusal or load error in place of the content. */
export function AdminFrame({
  title,
  current,
  load,
  leading,
  children,
}: {
  title: string;
  current: string;
  load: Load;
  /** Shown before the title, such as the person's Avatar on the offboarding page. */
  leading?: ReactNode;
  children: ReactNode;
}) {
  const h1 = "font-[family-name:var(--font-display)] text-3xl text-navy";
  return (
    <div className={pageClass()}>
      <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Staff Portal · Admin</p>
      {leading ? (
        <div className="mb-4 mt-2 flex items-center gap-4">
          {leading}
          <h1 className={`${h1} min-w-0 [overflow-wrap:anywhere]`}>{title}</h1>
        </div>
      ) : (
        <h1 className={`mb-4 mt-2 ${h1}`}>{title}</h1>
      )}
      <nav aria-label="Admin" className="mb-8 border-b border-silver pb-1 text-sm">
        {/*
          Seven links: two rows of four columns below sm, so nothing sits alone on a third row at 390;
          one wrapping row from sm. Every link carries the same 8px padding each side (the -mx-2 keeps
          the first word on the left edge of the page), so the gaps between words are even and each link is
          at least 44px wide and tall.
        */}
        <div className="-mx-2 grid grid-cols-4 sm:flex sm:flex-wrap sm:gap-x-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={l.href === current ? "page" : undefined}
              className={`inline-flex min-h-11 min-w-11 items-center justify-self-start px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${l.href === current ? "font-semibold text-burgundy underline underline-offset-4" : "text-navy hover:text-burgundy"}`}
            >
              {l.label}
            </Link>
          ))}
        </div>
      </nav>
      {load.kind === "forbidden" ? (
        <p role="alert" className="rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
          This area is for portal admins. If you’re an admin, finish two-step sign-in and try again.
        </p>
      ) : load.kind === "error" ? (
        <p role="alert" className="rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
          We couldn’t load this page. Please refresh or try again later.
        </p>
      ) : (
        children
      )}
    </div>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6 rounded-lg bg-white p-6 shadow-sm">
      <h2 className="mb-4 font-[family-name:var(--font-display)] text-xl text-navy">{title}</h2>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-subtext">{children}</p>;
}
