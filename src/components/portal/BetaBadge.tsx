import { PORTAL_IS_BETA } from "@/lib/portal/beta";

type Props = {
  /** navy: on the navy sidebar and header. light: on white or off-white. */
  tone: "navy" | "light";
  /** Overrides the flag (tests and previews). */
  show?: boolean;
};

const TONES = {
  navy: "border-gold/70 text-gold",
  light: "border-burgundy/60 text-burgundy",
} as const;

/** A small "Beta" tag shown beside "Staff Portal" until v1 launches. */
export function BetaBadge({ tone, show = PORTAL_IS_BETA }: Props) {
  if (!show) return null;
  // The leading space keeps "Staff Portal Beta" as separate words for screen readers.
  return (
    <>
      {" "}
      <span
        className={`ml-0.5 inline-block rounded-sm border px-1 align-middle text-[0.5625rem] font-semibold uppercase leading-[0.875rem] tracking-label ${TONES[tone]}`}
      >
        Beta
      </span>
    </>
  );
}
