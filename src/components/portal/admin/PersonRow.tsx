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
import { FormMessage } from "../auth/fields";
import { ActionButton } from "./ActionButton";
import { useAdminRun } from "./useAdminRun";
import { INPUT, ROLE_LABELS, SECONDARY, STATUS_LABELS, formatDay } from "./format";

const PERSON_LINK =
  "inline-flex min-h-11 items-center text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

function RoleControl({ person }: { person: PersonEntry }) {
  const [role, setRole] = useState<ChurchRole>(person.churchRole);
  const { result, pending, run } = useAdminRun();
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

function MfaControl({ person }: { person: PersonEntry }) {
  const [date, setDate] = useState(person.mfaRequiredFrom ?? "");
  const { result, pending, run } = useAdminRun();
  const id = `mfa-${person.id}`;
  // Admin and leadership dates can only move earlier, and can't be cleared.
  const requiredRole = person.churchRole === "admin" || person.churchRole === "leadership";
  return (
    <div className="space-y-1">
      <p className="text-xs text-subtext">{person.mfaRequiredFrom ? `Required from ${formatDay(person.mfaRequiredFrom)}` : "Not required"}</p>
      <label htmlFor={id} className="sr-only">Two-step sign-in required from, for {person.fullName}</label>
      <div className="flex flex-wrap gap-2">
        <input id={id} type="date" className={INPUT} value={date} onChange={(e) => setDate(e.target.value)} />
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
      {person.mfaRequiredFrom ? `Required from ${formatDay(person.mfaRequiredFrom)}` : "Not required"}. Another admin manages your date.
    </p>
  );
}

export function PersonRow({ person, isSelf }: { person: PersonEntry; isSelf: boolean }) {
  return (
    <tr className="border-t border-silver align-top">
      <th scope="row" className="py-3 pr-4 text-left font-semibold text-navy">
        {person.fullName || "No name given"}
        {isSelf ? <span className="ml-1 font-normal text-subtext">(you)</span> : null}
        {person.roleTitle ? <span className="block text-xs font-normal text-subtext">{person.roleTitle}</span> : null}
      </th>
      <td className="py-3 pr-4 text-sm">{STATUS_LABELS[person.status]}</td>
      <td className="py-3 pr-4"><RoleControl person={person} /></td>
      <td className="py-3 pr-4 text-sm">{person.ministries.length ? person.ministries.join(", ") : "None"}</td>
      <td className="py-3 pr-4">{isSelf ? <MfaSummary person={person} /> : <MfaControl person={person} />}</td>
      <td className="space-y-2 py-3">
        <div>
          <Link href={`/portal/admin/people/${person.id}`} className={`${PERSON_LINK} text-navy hover:text-burgundy`}>
            Picture<span className="sr-only"> for {person.fullName}</span>
          </Link>
        </div>
        {isSelf ? null : person.status === "suspended" ? (
          <ActionButton label="Reinstate" confirm={`Let ${person.fullName} sign in again?`} action={() => reinstatePerson(person.id)} />
        ) : (
          <ActionButton
            label="Suspend"
            tone="danger"
            confirm={`Suspend ${person.fullName}? They’ll be signed out and blocked from signing in.`}
            action={() => suspendPerson(person.id)}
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
            />
          </div>
        )}
      </td>
    </tr>
  );
}
