"use client";

import Link from "next/link";
import { useState } from "react";
import {
  reinstatePerson,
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
import { GRANTABLE_ROLES, INPUT, ROLE_LABELS, SECONDARY, STATUS_LABELS, formatDay, ministryList, roleLine } from "./format";
import { unbreakableName } from "@/lib/portal/names";
import { useViewAs } from "../view-as/ViewAsContext";
import { ViewAsButton } from "../view-as/ViewAsButton";

function RoleControl({ person, preview, layout }: { person: PersonEntry; preview: boolean; layout: Layout }) {
  // Rows carry no note of their own while viewing: the banner says read-only and the buttons go dim.
  const { readOnly } = useViewAs();
  const [role, setRole] = useState<ChurchRole>(person.churchRole);
  const { result, pending, run } = useAdminRun(preview);
  const id = `role-${layout}-${person.id}`;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="sr-only">Church role for {person.fullName}</label>
      <div className="flex gap-2">
        <select id={id} className={INPUT} value={role} onChange={(e) => setRole(e.target.value as ChurchRole)}>
          {GRANTABLE_ROLES.map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
        <button type="button" className={SECONDARY} disabled={pending || readOnly || role === person.churchRole} onClick={() => run(() => setChurchRole(person.id, role))}>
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

function MfaControl({ person, preview, layout }: { person: PersonEntry; preview: boolean; layout: Layout }) {
  const { readOnly } = useViewAs();
  const [date, setDate] = useState(person.mfaRequiredFrom ?? "");
  const { result, pending, run } = useAdminRun(preview);
  const id = `mfa-${layout}-${person.id}`;
  // Super admin, admin and leadership dates can only move earlier, and can't be cleared.
  const requiredRole = person.churchRole === "super_admin" || person.churchRole === "admin" || person.churchRole === "leadership";
  return (
    <div className="space-y-1">
      <p className="text-xs text-subtext">{requiredLine(person.mfaRequiredFrom)}</p>
      <label htmlFor={id} className="sr-only">Two-step sign-in required from, for {person.fullName}</label>
      {/* Date and Save side by side in both layouts, so a table row stays one control tall. */}
      <div className="flex flex-wrap gap-2 xl:flex-nowrap">
        <input id={id} type="date" className={INPUT} value={date} onChange={(e) => setDate(e.target.value)} />
        <button type="button" className={SECONDARY} disabled={pending || readOnly || !date} onClick={() => run(() => setMfaRequiredFrom(person.id, date))}>
          Save
        </button>
        {person.mfaRequiredFrom && !requiredRole ? (
          <button type="button" className={SECONDARY} disabled={pending || readOnly} onClick={() => run(() => setMfaRequiredFrom(person.id, null))}>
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

type Layout = "card" | "table";
/** `canViewAs`: the signed-in admin is a Super Admin, so approved rows (not their own) offer View as. */
type RowProps = { person: PersonEntry; isSelf: boolean; preview?: boolean; canViewAs?: boolean };

const NAME_LINK =
  "inline-flex min-h-11 items-center rounded leading-snug underline-offset-4 hover:text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/** The name, linked to the person's page (picture, two-step reset, offboarding). */
function NameLink({ person }: { person: PersonEntry }) {
  return (
    <Link href={`/portal/admin/people/${person.id}`} className={NAME_LINK}>
      {unbreakableName(person.fullName) || "No name given"}
    </Link>
  );
}

/** The role title, with "· You" on the signed-in admin's own entry; nothing when there's neither. */
function RoleLine({ person, isSelf, className }: { person: PersonEntry; isSelf: boolean; className: string }) {
  const line = roleLine(person.roleTitle, isSelf);
  return line ? <span className={className}>{line}</span> : null;
}

/** Suspend or Reinstate, the one account action kept in the list, and View as for a Super Admin. Rarer ones live on the person page. */
function AccountAction({ person, isSelf, preview, canViewAs }: { person: PersonEntry; isSelf: boolean; preview: boolean; canViewAs: boolean }) {
  if (isSelf) return <p className="text-xs text-subtext">Managed by another admin.</p>;
  const viewAs = canViewAs && person.status === "approved" && !preview ? <ViewAsButton personId={person.id} name={person.fullName} /> : null;
  return (
    <div className="flex flex-wrap gap-2">
      <SuspendOrReinstate person={person} preview={preview} />
      {viewAs}
    </div>
  );
}

function SuspendOrReinstate({ person, preview }: { person: PersonEntry; preview: boolean }) {
  return person.status === "suspended" ? (
    <ActionButton label="Reinstate" confirm={`Let ${person.fullName} sign in again?`} action={() => reinstatePerson(person.id)} preview={preview} />
  ) : (
    <ActionButton
      label="Suspend"
      tone="danger"
      confirm={`Suspend ${person.fullName}? They’ll be signed out and blocked from signing in.`}
      action={() => suspendPerson(person.id)}
      preview={preview}
    />
  );
}

const MINISTRIES = "text-sm text-balance";
const CELL = "py-3 pr-4 align-top";

/** A table row, from xl. `preview`: dev preview only, never calls an action. */
export function PersonRow({ person, isSelf, preview = false, canViewAs = false }: RowProps) {
  return (
    <tr className="border-t border-silver">
      <th scope="row" className={`${CELL} text-left font-semibold text-navy`}>
        {/* The avatar lines up with the name's first line: a 32px circle beside a 44px link, so 6px down. */}
        <div className="flex items-start gap-3">
          <span className="shrink-0 pt-1.5">
            <Avatar name={person.fullName} src={person.avatarUrl} size="sm" />
          </span>
          <div className="min-w-0">
            <NameLink person={person} />
            <RoleLine person={person} isSelf={isSelf} className="block text-xs font-normal text-balance text-subtext" />
          </div>
        </div>
      </th>
      <td className={`${CELL} pt-[1.375rem] text-sm`}>{STATUS_LABELS[person.status]}</td>
      <td className={CELL}>
        <RoleControl person={person} preview={preview} layout="table" />
      </td>
      <td className={`${CELL} pt-[1.375rem] ${MINISTRIES}`}>{ministryList(person.ministries)}</td>
      <td className={CELL}>
        {isSelf ? <MfaSummary person={person} /> : <MfaControl person={person} preview={preview} layout="table" />}
      </td>
      <td className="py-3 align-top">
        <AccountAction person={person} isSelf={isSelf} preview={preview} canViewAs={canViewAs} />
      </td>
    </tr>
  );
}

const TERM = "text-xs font-semibold uppercase tracking-wide text-burgundy";

/** A card, below xl: the name at 18px with the status beside it, then label and value pairs. */
export function PersonCard({ person, isSelf, preview = false, canViewAs = false }: RowProps) {
  return (
    <li className="rounded-lg bg-white p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="shrink-0 pt-1.5">
          <Avatar name={person.fullName} src={person.avatarUrl} size="sm" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3">
            <h2 className="text-lg font-semibold text-navy">
              <NameLink person={person} />
            </h2>
            <span className="text-sm text-subtext">{STATUS_LABELS[person.status]}</span>
          </div>
          <RoleLine person={person} isSelf={isSelf} className="block text-sm text-balance text-subtext" />
        </div>
      </div>
      <dl className="mt-3 grid gap-3">
        <div>
          <dt className={TERM}>Church role</dt>
          <dd className="mt-1">
            <RoleControl person={person} preview={preview} layout="card" />
          </dd>
        </div>
        <div>
          <dt className={TERM}>Ministries</dt>
          <dd className={`mt-1 ${MINISTRIES}`}>{ministryList(person.ministries)}</dd>
        </div>
        <div>
          <dt className={TERM}>Two-step sign-in</dt>
          <dd className="mt-1">
            {isSelf ? <MfaSummary person={person} /> : <MfaControl person={person} preview={preview} layout="card" />}
          </dd>
        </div>
        <div>
          <dt className={TERM}>Account</dt>
          <dd className="mt-1">
            <AccountAction person={person} isSelf={isSelf} preview={preview} canViewAs={canViewAs} />
          </dd>
        </div>
      </dl>
    </li>
  );
}
