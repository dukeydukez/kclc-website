import Link from "next/link";
import {
  BAN_RETRY,
  BAN_UNKNOWN,
  BY_HAND,
  type ChecklistNames,
  type OffboardSummary,
  checklistItems,
} from "@/lib/portal/admin/offboard-checklist";

type Props = { name: string; summary: OffboardSummary; names: ChecklistNames; banned?: boolean | null };

const HEADING = "mb-2 text-xs font-semibold uppercase tracking-eyebrow text-burgundy";
const BY_HAND_TEXT = new Set<string>(BY_HAND);

/** What offboarding did and what's left, read back from the profile.offboard audit row. */
export function OffboardChecklist({ name, summary, names, banned }: Props) {
  const { done, toDo } = checklistItems(summary, names, { banned });
  const retry = toDo.filter((t) => t.text === BAN_RETRY || t.text === BAN_UNKNOWN);
  const byHand = toDo.filter((t) => BY_HAND_TEXT.has(t.text));
  const handOver = toDo.filter((t) => t.href);

  return (
    <div className="space-y-6">
      {retry.map((t) => (
        <p key={t.text} role="alert" className="rounded border border-burgundy/30 bg-burgundy/5 px-3 py-2 text-sm text-burgundy">
          {t.text}
        </p>
      ))}

      <section>
        <h3 className={HEADING}>Done for {name}</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm text-darktext">
          {done.map((d) => (
            <li key={d}>{d}</li>
          ))}
          <li>Their past posts and files stay.</li>
        </ul>
      </section>

      <section>
        <h3 className={HEADING}>Hand over</h3>
        {handOver.length === 0 ? (
          <p className="text-sm text-subtext">Nothing left to hand over.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {handOver.map((t) => (
              <li key={t.href}>
                <Link
                  href={t.href ?? ""}
                  className="inline-flex min-h-11 items-center text-navy underline underline-offset-4 hover:text-burgundy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
                >
                  {t.text}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className={HEADING}>Still to do by hand</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm text-darktext">
          {byHand.map((t) => (
            <li key={t.text}>{t.text}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
