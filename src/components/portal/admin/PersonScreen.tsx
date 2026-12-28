import Link from "next/link";
import type { PersonPageData } from "@/lib/portal/admin/person-load";
import { AvatarEditor } from "../account/AvatarEditor";
import { Empty } from "./AdminFrame";
import { PersonAccountActions } from "./PersonAccountActions";
import { PlanSwitch } from "./PlanSwitch";
import { PreferredNameLine } from "./PreferredNameLine";
import { STATUS_LABELS } from "./format";
import { ViewAsButton } from "../view-as/ViewAsButton";

/** Who "Can approve plans" can be turned on for: they carry two-factor. portal.set_plan_approver checks again. */
const APPROVER_ROLES: ReadonlySet<string> = new Set(["leadership", "admin", "super_admin"]);

const BACK =
  "inline-flex min-h-11 items-center text-sm text-navy underline underline-offset-4 hover:text-burgundy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/** One person's admin page: who they are, their profile picture (any status, yourself included) and, for anyone else past the queue, the two-step reset and offboarding. */
export function PersonScreen({
  data,
  preview = false,
  canViewAs = false,
}: {
  data: PersonPageData;
  preview?: boolean;
  /** The signed-in admin is a Super Admin: an approved person's page offers View as. */
  canViewAs?: boolean;
}) {
  const back = (
    <Link href="/portal/admin/people" className={BACK}>
      Back to People
    </Link>
  );
  const { person } = data;
  if (!person) return <><Empty>We couldn’t find that person.</Empty>{back}</>;

  return (
    <>
      <p className="mb-6 text-sm text-darktext">
        Status: <strong className="text-navy">{STATUS_LABELS[person.status]}</strong>
        {data.isSelf ? <span className="text-subtext">. This is you; you can also change your picture in My account.</span> : null}
      </p>
      <section aria-labelledby="person-picture" className="mb-6 rounded-lg bg-white p-6 shadow-sm">
        <h2 id="person-picture" className="mb-4 font-[family-name:var(--font-display)] text-xl text-navy">
          Profile picture
        </h2>
        <AvatarEditor
          mode="admin"
          profileId={person.id}
          name={person.fullName}
          consent={!data.isSelf}
          current={person.avatarUrl}
          hasPicture={person.hasPicture}
          preview={preview}
        />
      </section>
      <section aria-labelledby="person-about" className="mb-6 rounded-lg bg-white p-6 shadow-sm">
        <h2 id="person-about" className="mb-4 font-[family-name:var(--font-display)] text-xl text-navy">
          About them
        </h2>
        <p className="text-sm text-darktext">
          Birthday: <strong className="text-navy">{person.birthday}</strong>
        </p>
        <PreferredNameLine key={person.preferredName ?? ""} profileId={person.id} initial={person.preferredName} preview={preview} />
      </section>
      {data.isSelf || person.status === "pending" ? null : (
        <section aria-labelledby="person-account" className="mb-6 rounded-lg bg-white p-6 shadow-sm">
          <h2 id="person-account" className="mb-4 font-[family-name:var(--font-display)] text-xl text-navy">
            Account
          </h2>
          {canViewAs && person.status === "approved" && !preview ? (
            <div className="mb-4">
              <p className="mb-2 text-sm text-darktext">See the portal as they do, read-only, for up to 30 minutes.</p>
              <ViewAsButton personId={person.id} name={person.fullName} />
            </div>
          ) : null}
          <PersonAccountActions person={person} preview={preview} />
        </section>
      )}
      {/* Still shown when the flag outlived the role, so it can be turned off. */}
      {APPROVER_ROLES.has(person.churchRole) || person.approvesPlans ? (
        <section aria-labelledby="person-plans" className="mb-6 rounded-lg bg-white p-6 shadow-sm">
          <h2 id="person-plans" className="mb-4 font-[family-name:var(--font-display)] text-xl text-navy">
            2027 plans
          </h2>
          <PlanSwitch kind="approver" targetId={person.id} initial={person.approvesPlans} preview={preview} />
        </section>
      ) : null}
      {back}
    </>
  );
}
