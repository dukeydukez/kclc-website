"use client";

import { useState } from "react";
import { PRIORITIES, SUPPORT_TEAMS, SUPPORT_TEAM_LABELS, untilLimit } from "@/lib/portal/calendar/schema";
import type { FormSetup } from "@/lib/portal/calendar/screen";
import { themeFor } from "@/lib/portal/calendar/themes";
import { PRIORITY_LABELS } from "@/lib/portal/calendar/view";
import { Choice, Control, FieldGroup } from "./FormControls";

type Props = { setup: FormSetup; errors: Record<string, string> };

const LONG_DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

function themeLine(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const theme = themeFor(new Date(`${date}T16:00:00Z`)); // midday in Toronto, never another day
  return theme ? `${theme.month} 2027 theme: ${theme.theme}` : null;
}

/** Every input on the event form. Values are read from FormData on submit. */
export function EventFormFields({ setup, errors }: Props) {
  const init = setup.initial;
  const [allDay, setAllDay] = useState(init.allDay);
  const [recurrence, setRecurrence] = useState(init.recurrence);
  const [startDate, setStartDate] = useState(init.startDate);
  const theme = themeLine(startDate);
  const limit = /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? untilLimit(startDate) : null;

  return (
    <div className="space-y-6">
      <Control id="title" label="Event name" error={errors.title}>
        {(p) => <input {...p} name="title" defaultValue={init.title} required minLength={3} maxLength={120} autoComplete="off" />}
      </Control>

      <Control id="ministryId" label="Ministry" error={errors.ministryId}>
        {(p) => (
          <select {...p} name="ministryId" defaultValue={init.ministryId}>
            {setup.allowChurchWide ? <option value="">Church-wide</option> : null}
            {setup.ministries.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
      </Control>

      <FieldGroup id="when" legend="When" hint={theme ?? undefined}>
        <Choice type="checkbox" name="allDay" value="on" label="All day" defaultChecked={init.allDay} onChange={setAllDay} />
        <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Control id="startDate" label="Start date" error={errors.startDate}>
            {(p) => <input {...p} type="date" name="startDate" defaultValue={init.startDate} required onChange={(e) => setStartDate(e.target.value)} />}
          </Control>
          {allDay ? null : (
            <Control id="startTime" label="Start time" error={errors.startTime}>
              {(p) => <input {...p} type="time" name="startTime" defaultValue={init.startTime} required />}
            </Control>
          )}
          <Control id="endDate" label="End date" error={errors.endDate}>
            {(p) => <input {...p} type="date" name="endDate" defaultValue={init.endDate} required />}
          </Control>
          {allDay ? null : (
            <Control id="endTime" label="End time" error={errors.endTime}>
              {(p) => <input {...p} type="time" name="endTime" defaultValue={init.endTime} required />}
            </Control>
          )}
        </div>
      </FieldGroup>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Control id="recurrence" label="Repeats" error={errors.recurrence}>
          {(p) => (
            <select {...p} name="recurrence" defaultValue={init.recurrence} onChange={(e) => setRecurrence(e.target.value)}>
              <option value="none">Doesn’t repeat</option>
              <option value="weekly">Every week</option>
              <option value="monthly">Every month, same date</option>
            </select>
          )}
        </Control>
        {recurrence === "none" ? null : (
          <Control
            id="recurrenceUntil"
            label="Repeat until"
            hint={limit ? `Up to 18 months: ${LONG_DATE.format(new Date(`${limit}T00:00:00Z`))} at the latest.` : "Up to 18 months from the first date."}
            error={errors.recurrenceUntil}
          >
            {(p) => <input {...p} type="date" name="recurrenceUntil" defaultValue={init.recurrenceUntil} max={limit ?? undefined} required />}
          </Control>
        )}
      </div>

      <Control id="locationId" label="Location" error={errors.locationId}>
        {(p) => (
          <select {...p} name="locationId" defaultValue={init.locationId}>
            {setup.locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
      </Control>

      <FieldGroup id="supportTeams" legend="Support needed" hint="Media and Events need at least 21 days’ notice." error={errors.supportTeams}>
        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          {SUPPORT_TEAMS.map((t) => (
            <Choice key={t} type="checkbox" name="supportTeams" value={t} label={SUPPORT_TEAM_LABELS[t]} defaultChecked={init.supportTeams.includes(t)} />
          ))}
        </div>
      </FieldGroup>

      <Control id="priority" label="Manifest priority" optional error={errors.priority}>
        {(p) => (
          <select {...p} name="priority" defaultValue={init.priority}>
            <option value="">None</option>
            {PRIORITIES.map((key) => (
              <option key={key} value={key}>
                {PRIORITY_LABELS[key]}
              </option>
            ))}
          </select>
        )}
      </Control>

      {setup.allowLeadershipVisibility ? (
        <FieldGroup id="visibility" legend="Who can see it" error={errors.visibility}>
          <Choice type="radio" name="visibility" value="staff" label="All staff" defaultChecked={init.visibility !== "leadership"} />
          <Choice type="radio" name="visibility" value="leadership" label="Leadership only" defaultChecked={init.visibility === "leadership"} />
        </FieldGroup>
      ) : (
        <input type="hidden" name="visibility" value="staff" />
      )}

      <Control id="notes" label="Notes" optional hint="Up to 2000 characters." error={errors.notes}>
        {(p) => <textarea {...p} name="notes" defaultValue={init.notes} rows={4} maxLength={2000} />}
      </Control>
    </div>
  );
}
