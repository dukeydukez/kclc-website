"use client";

import Link from "next/link";
import { resetTwoFactor } from "@/lib/portal/admin/actions";
import type { AccountStatus } from "@/lib/portal/database.aliases";
import { ActionButton } from "./ActionButton";
import { useViewAs } from "../view-as/ViewAsContext";
import { ReadOnlyNote } from "../view-as/ReadOnlyNote";

const OFFBOARD =
  "inline-flex min-h-11 items-center text-sm font-semibold text-burgundy underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/**
 * The rarer account actions, moved here from the People row: reset two-step
 * sign-in (the same confirm step and the same requireAdmin, aal2-gated action)
 * and the link to offboarding (whose page keeps its own gates). Never for yourself.
 */
export function PersonAccountActions({ person, preview = false }: { person: { id: string; fullName: string; status: AccountStatus }; preview?: boolean }) {
  const { firstName } = useViewAs();
  return (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
      <ReadOnlyNote firstName={firstName} className="mb-0 basis-full" />
      <ActionButton
        label="Reset two-step sign-in"
        tone="danger"
        confirm={`Remove ${person.fullName}’s sign-in app? Only do this after confirming who they are.`}
        action={() => resetTwoFactor(person.id)}
        preview={preview}
      />
      {person.status === "approved" ? (
        <Link href={`/portal/admin/people/${person.id}/offboard`} className={OFFBOARD}>
          Offboard<span className="sr-only"> {person.fullName}</span>
        </Link>
      ) : null}
    </div>
  );
}
