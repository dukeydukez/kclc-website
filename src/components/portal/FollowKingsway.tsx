import { useId } from "react";
import { SocialIcon, socialLinks } from "@/lib/social";

const TONES = {
  onNavy: {
    heading: "text-white/70",
    link: "text-white/70 hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold",
  },
  light: {
    heading: "text-subtext",
    link: "text-navy hover:text-burgundy focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-navy",
  },
} as const;

/** Kingsway's public social accounts, as icon links. `onNavy` is the sidebar; `light` is the More sheet. */
export function FollowKingsway({ tone }: { tone: keyof typeof TONES }) {
  const t = TONES[tone];
  const headingId = useId();
  return (
    <div>
      <p id={headingId} className={`text-tab font-semibold uppercase tracking-eyebrow ${t.heading}`}>Follow Kingsway</p>
      {/* role="list": Safari drops list semantics from a list-style:none list. */}
      <ul role="list" aria-labelledby={headingId} className="-ml-3 mt-1 flex">
        {socialLinks.map(({ id, label, href }) => (
          <li key={id}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Kingsway on ${label} (opens in a new tab)`}
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded ${t.link}`}
            >
              <SocialIcon id={id} className="h-5 w-5" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
