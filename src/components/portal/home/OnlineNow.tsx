"use client";

import Link from "next/link";
import type { OnlinePerson } from "@/lib/portal/home/select";
import { Avatar } from "../Avatar";
import { useOnline } from "../online/OnlineContext";

/** Faces shown before the rest collapse into "+N". */
const MAX_FACES = 6;

const FACE_LINK =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/**
 * Who has the portal open right now, for admins. Renders nothing for anyone else
 * (the context is null) and when nobody else is here.
 */
export function OnlineNow({ people }: { people: OnlinePerson[] }) {
  const online = useOnline();
  if (!online || online.size === 0) return null;
  const here = people.filter((p) => online.has(p.id));
  if (here.length === 0) return null;
  const faces = here.slice(0, MAX_FACES);
  const rest = here.length - faces.length;
  return (
    <section aria-labelledby="online-now-heading" className="mb-6 min-w-0">
      <h2 id="online-now-heading" className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">
        Online now
      </h2>
      <ul className="mt-1 flex flex-wrap items-center gap-1">
        {faces.map((p) => (
          <li key={p.id}>
            <Link href={`/portal/directory#person-${p.id}`} aria-label={p.name} className={FACE_LINK}>
              <Avatar name={p.name} src={p.avatarSrc} size="md" nameShown={false} />
            </Link>
          </li>
        ))}
        {rest > 0 ? (
          <li className="px-2 text-sm font-semibold text-navy">
            <span aria-hidden="true">+{rest}</span>
            <span className="sr-only">and {rest} more</span>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
