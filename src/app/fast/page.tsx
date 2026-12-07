import type { Metadata } from "next";
import Image from "next/image";
import { Instrument_Serif } from "next/font/google";
import FadeIn from "@/components/FadeIn";
import {
  DAY_FACTS,
  GUIDE_PAGES,
  GUIDE_PDF,
  GUIDE_PDF_SIZE,
  HEALTH_NOTE,
  LAYING_DOWN,
  PRINT_NOTE,
  SCRIPTURE,
  WEEK,
  WEEK_STRIP,
} from "./fast-content";

// The campaign's accent face (social set and printed guide): italic accent words and date numerals only.
const accentSerif = Instrument_Serif({ weight: "400", style: "italic", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "2027 Consecration Fast | Kingsway Community Life Centre",
  description:
    "Seven days of fasting and prayer, Monday 4 to Sunday 10 January 2027. Get the guide with 14 juice and soup recipes, the meal plan and a shopping list.",
};

function Accent({ children, tone = "burgundy" }: { children: string; tone?: "burgundy" | "gold" }) {
  return (
    <em className={`${accentSerif.className} font-normal ${tone === "gold" ? "text-gold" : "text-burgundy"}`}>
      {children}
    </em>
  );
}

/** House heading: bold words, one italic accent word, a full stop. */
function SectionHeading({ eyebrow, lead, accent }: { eyebrow: string; lead: string; accent: string }) {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-widest text-burgundy">{eyebrow}</p>
      <h2 className="mt-2 font-display text-4xl font-bold tracking-tight text-navy md:text-5xl">
        {lead} <Accent>{accent}</Accent>.
      </h2>
    </>
  );
}

function GuideLink() {
  return (
    <a
      href={GUIDE_PDF}
      target="_blank"
      rel="noopener"
      className="inline-block w-full rounded-lg bg-gold px-8 py-3.5 text-center text-sm font-semibold text-navy transition-colors hover:bg-gold-dark sm:w-auto"
    >
      Get the guide (PDF, {GUIDE_PDF_SIZE})
    </a>
  );
}

/** One day of the fast, 4 am to midnight: solid 6 am to 6 pm, dotted liquid evening, prayer dots at 6, 12 and 6. */
function DayBar() {
  const at = (hour: number) => `${((hour - 4) / 20) * 100}%`;
  const ticks: ReadonlyArray<readonly [number, string]> = [
    [6, "6 am"],
    [12, "Noon"],
    [18, "6 pm"],
  ];
  return (
    <div className="mt-12" aria-hidden="true">
      <div className="relative h-5 text-[11px] font-semibold uppercase tracking-widest">
        <span className="absolute -translate-x-1/2 whitespace-nowrap text-gold" style={{ left: at(12) }}>
          Complete fast · no food or drink
        </span>
        <span className="absolute right-0 hidden whitespace-nowrap text-white/70 sm:inline">Liquid fast</span>
      </div>
      <div className="relative mt-2 h-8">
        <div className="absolute top-[15px] h-px bg-white/25" style={{ left: 0, width: at(6) }} />
        <div className="absolute top-3 h-2 rounded-full bg-gold" style={{ left: at(6), width: `${(12 / 20) * 100}%` }} />
        <div className="absolute top-[14px] border-t-[3px] border-dotted border-white/70" style={{ left: at(18), right: 0 }} />
        {[6, 12, 18].map((h) => (
          <span
            key={h}
            className="absolute top-1.5 h-5 w-5 -translate-x-1/2 rounded-full border-[3px] border-gold bg-navy"
            style={{ left: at(h) }}
          />
        ))}
      </div>
      <div className="relative mt-1 h-9 text-[11px] font-semibold uppercase tracking-widest text-white/70 sm:h-5">
        {ticks.map(([h, label]) => (
          <span key={label} className="absolute -translate-x-1/2" style={{ left: at(h) }}>
            {label}
          </span>
        ))}
        <span className="absolute right-0 text-right">
          Midnight
          <span className="mt-1 block text-gold/90 sm:hidden">Liquid fast</span>
        </span>
      </div>
    </div>
  );
}

function WeekStrip() {
  return (
    <ol className="mt-8 grid grid-cols-7 gap-1.5" aria-label="Monday 4 to Sunday 10 January 2027">
      {WEEK_STRIP.map(([weekday, date]) => (
        <li key={date} className="border-t-2 border-gold/40 pt-2 text-center">
          <span className="block text-[10px] font-semibold uppercase tracking-widest text-white/70">{weekday}</span>
          <span className={`${accentSerif.className} block text-3xl text-gold md:text-4xl`}>{date}</span>
        </li>
      ))}
    </ol>
  );
}

export default function FastPage() {
  return (
    <>
      {/* Hero: rendered visible on the server, no fade, so a QR scan shows the headline at once. */}
      <section className="relative overflow-hidden bg-navy pb-16 pt-32 lg:pb-24 lg:pt-40">
        <Image src="/fast/church-wide.jpg" alt="" fill priority sizes="100vw" className="object-cover opacity-25" />
        <div className="absolute inset-0 bg-gradient-to-b from-navy/60 via-navy/80 to-navy" />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">
            2027 Consecration Fast · Habakkuk 2:2
          </p>
          <h1 className="mt-3 font-display text-5xl font-bold tracking-tight text-white md:text-7xl">
            Make it <Accent tone="gold">plain</Accent>.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-white/80">
            Seven days of fasting and prayer, as a whole church. Monday&nbsp;4 to Sunday&nbsp;10&nbsp;January&nbsp;2027.
          </p>
          <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center">
            <GuideLink />
            <p className="text-sm text-white/70">
              {GUIDE_PAGES} pages: 7 juices, 7 soups, the meal plan and a shopping list.
            </p>
          </div>

          <DayBar />
          <WeekStrip />
          <dl className="mt-10 grid gap-6 md:grid-cols-3">
            {DAY_FACTS.map((f) => (
              <div key={f.label} className="border-l-2 border-gold pl-4">
                <dt className="font-display text-2xl font-bold text-white">{f.time}</dt>
                <dd className="mt-1 text-sm font-semibold uppercase tracking-widest text-gold">{f.label}</dd>
                <dd className="mt-1 text-sm text-white/75">{f.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Meal plan */}
      <section className="bg-white py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <FadeIn>
            <SectionHeading eyebrow="Plan your week" lead="Daily consecration" accent="meal guide" />
            <p className="mt-6 max-w-2xl text-lg text-subtext">
              One juice and one soup for each day of the fast. Every recipe is in the guide, with ingredients and
              step-by-step method.
            </p>
          </FadeIn>
          <ol className="mt-12 divide-y divide-navy/10 border-y border-navy/10">
            {WEEK.map((d, i) => (
              <li key={d.date}>
                <FadeIn
                  delay={i * 0.03}
                  className="grid grid-cols-[4.5rem_1fr] items-center gap-4 py-5 md:grid-cols-[6rem_1fr_1fr] md:gap-8"
                >
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-subtext">{d.weekday}</p>
                    <p className={`${accentSerif.className} text-4xl text-burgundy`}>{d.date}</p>
                    <p className="text-xs text-subtext">Day {i + 1}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <Image
                      src={`/fast/juice-${d.img}.jpg`}
                      alt=""
                      width={64}
                      height={64}
                      className="h-14 w-14 shrink-0 rounded-lg object-cover md:h-16 md:w-16"
                    />
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-widest text-subtext">Morning juice</p>
                      <p className="font-semibold text-navy">{d.juice}</p>
                    </div>
                  </div>
                  <div className="col-start-2 flex items-center gap-4 md:col-start-auto">
                    <Image
                      src={`/fast/soup-${d.img}.jpg`}
                      alt=""
                      width={64}
                      height={64}
                      className="h-14 w-14 shrink-0 rounded-lg object-cover md:h-16 md:w-16"
                    />
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-widest text-subtext">Evening soup</p>
                      <p className="font-semibold text-navy">{d.soup}</p>
                    </div>
                  </div>
                </FadeIn>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Laying down */}
      <section className="bg-offwhite py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <FadeIn>
            <SectionHeading eyebrow="Foods to avoid" lead="What we’re" accent="laying down" />
          </FadeIn>
          <div className="mt-12 grid gap-x-10 gap-y-8 md:grid-cols-2 lg:grid-cols-4">
            {LAYING_DOWN.map((item, i) => (
              <FadeIn key={item.title} delay={i * 0.04}>
                <h3 className="font-display text-xl font-bold text-navy">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-subtext">{item.body}</p>
              </FadeIn>
            ))}
          </div>
          <FadeIn delay={0.1}>
            <p className="mt-14 border-l-4 border-burgundy bg-white p-6 text-sm text-darktext">
              <span className="font-semibold text-burgundy">Please note: </span>
              {HEALTH_NOTE}
            </p>
          </FadeIn>
        </div>
      </section>

      {/* Closing */}
      <section className="bg-navy py-20 lg:py-28">
        <div className="mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-8">
          <FadeIn>
            <blockquote className={`${accentSerif.className} text-3xl leading-snug text-white md:text-4xl`}>
              &ldquo;{SCRIPTURE.text}&rdquo;
            </blockquote>
            <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-gold">{SCRIPTURE.ref}</p>
            <div className="mt-10">
              <GuideLink />
            </div>
            <p className="mt-6 text-sm text-white/70">
              Keep it on your phone for the week, or print it. {PRINT_NOTE}
            </p>
          </FadeIn>
        </div>
      </section>
    </>
  );
}
