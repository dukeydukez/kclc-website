"use client";

import Link from "next/link";
import { useState } from "react";
import {
  reinstatePerson,
  resetTwoFactor,
  setChurchRole,
  setMfaRequiredFrom,
  suspendPerson,
} from "@/lib/portal/admin/actions";
import type { PersonEntry } from "@/lib/portal/admin/load";
import type { ChurchRole } from "@/lib/portal/database.aliases";
import { Avatar } from "../Avatar";
import { FormMessage } from "../auth/fields";
import { ActionButton } from "./ActionButton";
import { useAdminRun } from "./useAdminRun";
import { INPUT, ROLE_LABELS, SECONDARY, STATUS_LABELS, formatDay } from "./format";
import { unbreakableName } from "@/lib/portal/names";

/** Stacked under xl (each row a card), a table cell from xl. */
const CELL = "block py-1 xl:table-cell xl:py-3 xl:pr-4";

/** The column heading, shown only while the row is stacked (the table header takes over at xl). */
function CellLabel({ children }: { children: string }) {
  return <span className="block text-xs font-semibold uppercase tracking-wide text-burgundy xl:hidden">{children}</span>;
}

const PERSON_LINK =
  "inline-flex min-h-11 min-w-11 items-center text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

function RoleControl({ person, preview }: { person: PersonEntry; preview: boolean }) {
  const [role, setRole] = useState<ChurchRole>(person.churchRole);
  const { result, pending, run } = useAdminRun(preview);
  const id = `role-${person.id}`;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="sr-only">Church role for {person.fullName}</label>
      <div className="flex gap-2">
        <select id={id} className={INPUT} value={role} onChange={(e) => setRole(e.target.value as ChurchRole)}>
          {(Object.keys(ROLE_LABELS) as ChurchRole[]).map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
        <button type="button" className={SECONDARY} disabled={pending || role === person.churchRole} onClick={() => run(() => setChurchRole(person.id, role))}>
          Save
        </button>
      </div>
      <FormMessage result={result} />
    </div>
  );
}

/** "Required from December 28, 2026", the date held on one line so the year never wraps alone. */
function requiredLine(from: string | null) {
  return from ? (
    <>
      Required from <span className="whitespace-nowrap">{formatDay(from)}</span>
    </>
  ) : (
    "Not required"
  );
}

function MfaControl({ person, preview }: { person: PersonEntry; preview: boolean }) {
  const [date, setDate] = useState(person.mfaRequiredFrom ?? "");
  const { result, pending, run } = useAdminRun(preview);
  const id = `mfa-${person.id}`;
  // Admin and leadership dates can only move earlier, and can't be cleared.
  const requiredRole = person.churchRole === "admin" || person.churchRole === "leadership";
  return (
    <div className="space-y-1">
      <p className="text-xs text-subtext">{requiredLine(person.mfaRequiredFrom)}</p>
      <label htmlFor={id} className="sr-only">Two-step sign-in required from, for {person.fullName}</label>
      <div className="flex flex-wrap gap-2">
        {/* In the table (xl) the date takes the cell's full width and the buttons sit under it, at every width from 1280 up. */}
        <input id={id} type="date" className={`${INPUT} xl:basis-full`} value={date} onChange={(e) => setDate(e.target.value)} />
        <button type="button" className={SECONDARY} disabled={pending || !date} onClick={() => run(() => setMfaRequiredFrom(person.id, date))}>
          Save
        </button>
        {person.mfaRequiredFrom && !requiredRole ? (
          <button type="button" className={SECONDARY} disabled={pending} onClick={() => run(() => setMfaRequiredFrom(person.id, null))}>
            Clear
          </button>
        ) : null}
      </div>
      {requiredRole ? <p className="text-xs text-subtext">Can only be moved earlier.</p> : null}
      <FormMessage result={result} />
    </div>
  );
}

function MfaSummary({ person }: { person: PersonEntry }) {
  return (
    <p className="text-xs text-subtext">
      {requiredLine(person.mfaRequiredFrom)}. Another admin manages your date.
    </p>
  );
}

/** `preview`: dev preview only, never calls an action. */
export function PersonRow({ person, isSelf, preview = false }: { person: PersonEntry; isSelf: boolean; preview?: boolean }) {
  return (
    <tr className="block border-t border-silver py-3 align-top first:border-t-0 xl:table-row xl:py-0 xl:first:border-t">
      <th scope="row" className={`${CELL} text-left font-semibold text-navy`}>
        {/* The avatar lines up with the name's first line (32px circle, 24px line, so 4px down), not the middle of the block. */}
        <div className="flex items-start gap-3">
          <Avatar name={person.fullName} src={person.avatarUrl} size="sm" />
          <div className="min-w-0 pt-1">
            {unbreakableName(person.fullName) || "No name given"}
            {isSelf ? <span className="ml-1 font-normal text-subtext">(you)</span> : null}
            {person.roleTitle ? <span className="block text-xs font-normal text-balance text-subtext">{person.roleTitle}</span> : null}
          </div>
        </div>
      </th>
      <td className={`${CELL} text-sm`}>
        <CellLabel>Status</CellLabel>
        {STATUS_LABELS[person.status]}
      </td>
      <td className={CELL}>
        <CellLabel>Church role</CellLabel>
        <RoleControl person={person} preview={preview} />
      </td>
      <td className={`${CELL} text-sm`}>
        <CellLabel>Ministries</CellLabel>
        {person.ministries.length ? person.ministries.join(", ") : "None"}
      </td>
      <td className={CELL}>
        <CellLabel>Two-step sign-in</CellLabel>
        {isSelf ? <MfaSummary person={person} /> : <MfaControl person={person} preview={preview} />}
      </td>
      <td className="block space-y-2 py-1 xl:table-cell xl:py-3">
        <CellLabel>Account</CellLabel>
        <div>
          <Link href={`/portal/admin/people/${person.id}`} className={`${PERSON_LINK} text-navy hover:text-burgundy`}>
            Picture<span className="sr-only"> for {person.fullName}</span>
          </Link>
        </div>
        {isSelf ? null : person.status === "suspended" ? (
          <ActionButton label="Reinstate" confirm={`Let ${person.fullName} sign in again?`} action={() => reinstatePerson(person.id)} preview={preview} />
        ) : (
          <ActionButton
            label="Suspend"
            tone="danger"
            confirm={`Suspend ${person.fullName}? They’ll be signed out and blocked from signing in.`}
            action={() => suspendPerson(person.id)}
            preview={preview}
          />
        )}
        {!isSelf && person.status === "approved" ? (
          <div>
            <Link href={`/portal/admin/people/${person.id}/offboard`} className={`${PERSON_LINK} font-semibold text-burgundy`}>
              Offboard<span className="sr-only"> {person.fullName}</span>
            </Link>
          </div>
        ) : null}
        {isSelf ? (
          <p className="text-xs text-subtext">Another admin manages your account.</p>
        ) : (
          <div>
            <ActionButton
              label="Reset two-step sign-in"
              tone="danger"
              confirm={`Remove ${person.fullName}’s sign-in app? Only do this after confirming who they are.`}
              action={() => resetTwoFactor(person.id)}
              preview={preview}
            />
          </div>
        )}
      </td>
    </tr>
  );
}
