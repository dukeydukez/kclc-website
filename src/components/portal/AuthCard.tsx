import Image from "next/image";
import { BetaBadge } from "./BetaBadge";
import type { ReactNode } from "react";
import { ThemeLine } from "./ThemeLine";

type AuthCardProps = {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Dev preview only: the day the theme line reads as. */
  themeDate?: Date;
};

/** Centred card used by every signed-out portal page. */
export function AuthCard({ title, intro, children, footer, themeDate }: AuthCardProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-offwhite px-4 py-12">
      <div className="w-full max-w-md overflow-hidden rounded-lg bg-white shadow-xl">
        {/* The shield artwork is white, so it sits on a navy band. */}
        <div className="flex flex-col items-center gap-2 bg-navy py-5">
          <Image src="/logo-shield.png" alt="Kingsway Community Life Centre" width={88} height={88} priority />
          <ThemeLine date={themeDate} tone="navy" className="px-4 text-center" />
        </div>
        <div className="h-1.5 bg-gold" aria-hidden="true" />
        <div className="px-6 py-8 sm:px-10">
          <div className="mb-6 flex flex-col items-center text-center">
            <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">
              Staff Portal
              <BetaBadge tone="light" />
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-display)] text-2xl text-navy">{title}</h1>
            {intro ? <div className="mt-2 text-sm text-subtext">{intro}</div> : null}
          </div>
          {children}
          {footer ? <div className="mt-6 border-t border-silver pt-4 text-center text-sm text-subtext">{footer}</div> : null}
        </div>
      </div>
    </main>
  );
}
