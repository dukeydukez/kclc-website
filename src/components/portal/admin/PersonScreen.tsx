import Link from "next/link";
import type { PersonPageData } from "@/lib/portal/admin/person-load";
import { AvatarEditor } from "../account/AvatarEditor";
import { Empty } from "./AdminFrame";
import { STATUS_LABELS } from "./format";

const BACK =
  "inline-flex min-h-11 items-center text-sm text-navy underline underline-offset-4 hover:text-burgundy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

/** One person's admin page: who they are, and their profile picture (any status, yourself included). */
export function PersonScreen({ data, preview = false }: { data: PersonPageData; preview?: boolean }) {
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
          current={person.avatarUrl}
          hasPicture={person.hasPicture}
          preview={preview}
        />
      </section>
      {back}
    </>
  );
}
