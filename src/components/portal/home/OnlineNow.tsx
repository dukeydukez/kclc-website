"use client";

import Link from "next/link";
import type { OnlinePerson } from "@/lib/portal/home/select";
import { Avatar } from "../Avatar";
import { useOnline } from "../online/OnlineContext";

/** Faces shown before the rest collapse into "+N". */
const MAX_FACES = 6;

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
// 44px wide on a phone on purpose: six faces and the +N link have to fit one line at 375, so the name truncates
// there. From 768 up there is room, so the item grows to fit the name (capped at 6rem) and centres it under the face.
const FACE_LINK = `inline-flex min-h-11 w-11 min-w-11 flex-col items-center rounded-lg md:w-auto md:max-w-24 ${FOCUS}`;
const MORE_LINK = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-2 text-sm font-semibold text-navy ${FOCUS}`;

/** The first word of a name, or "" when the name is only spaces. */
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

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
      <ul className="mt-1 flex flex-wrap items-start gap-1">
        {faces.map((p) => (
          <li key={p.id}>
            <Link href={`/portal/directory#person-${p.id}`} aria-label={p.name} className={FACE_LINK}>
              <Avatar name={p.name} src={p.avatarSrc} size="md" nameShown={false} />
              {firstName(p.name) ? (
                <span aria-hidden="true" className="mt-0.5 block w-full truncate text-center text-xs text-subtext">
                  {firstName(p.name)}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
        {rest > 0 ? (
          <li>
            <Link href="/portal/directory?online=1" aria-label={`See all ${here.length} people online`} className={MORE_LINK}>
              <span aria-hidden="true" className="underline underline-offset-4">
                +{rest}
              </span>
            </Link>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
