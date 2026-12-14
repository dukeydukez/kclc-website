import type { Metadata } from "next";
import Image from "next/image";
import { Instrument_Serif } from "next/font/google";
import FadeIn from "@/components/FadeIn";
import {
  DATES,
  DAY_FACTS,
  GUIDE_PAGES,
  GUIDE_PDF,
  GUIDE_PDF_SIZE,
  HEALTH_NOTE,
  LAYING_DOWN,
  LIQUIDS_IN,
  PRINT_NOTE,
  SCRIPTURE,
  WEEK,
} from "./fast-content";

// The campaign's accent face (social set and printed guide): italic accent words and date numerals only.
const accentSerif = Instrument_Serif({ weight: "400", style: "italic", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "2027 Consecration Fast | Kingsway Community Life Centre",
  description:
    "Seven days of fasting and prayer, Monday, January 4 to Sunday, January 10, 2027. What we can have, what we’re laying down, and the full guide with recipes and a meal plan.",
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

function GuideLink({ label = "Open the fast guide", tone = "dark" }: { label?: string; tone?: "dark" | "light" }) {
  const ring = tone === "light" ? "focus-visible:outline-navy" : "focus-visible:outline-gold";
  return (
    <a
      href={GUIDE_PDF}
      target="_blank"
      rel="noopener"
      className={`focus-visible:outline-2 focus-visible:outline-offset-2 ${ring} inline-block w-full rounded-lg bg-gold px-8 py-3.5 text-center text-sm font-semibold text-navy transition-colors hover:bg-gold-dark sm:w-auto`}
    >
      {label} (PDF, {GUIDE_PDF_SIZE})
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

export default function FastPage() {
  return (
    <>
      {/* Hero: rendered visible on the server, no fade, so a QR scan shows the headline at once. */}
      <section className="relative overflow-hidden bg-navy pb-16 pt-32 lg:pb-24 lg:pt-40">
        <Image src="/fast/church-wide.jpg" alt="" fill priority sizes="100vw" className="object-cover opacity-25" />
        <div className="absolute inset-0 bg-gradient-to-b from-navy/60 via-navy/80 to-navy" />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-gold">
            2027 Consecration Fast
          </p>
          <h1 className="mt-3 font-display text-5xl font-bold tracking-tight text-white md:text-7xl">
            Make it <Accent tone="gold">plain</Accent>.
          </h1>
          <blockquote className="mt-5 max-w-2xl">
            <p className={`${accentSerif.className} text-2xl leading-snug text-white/90 md:text-3xl`}>
              &ldquo;{SCRIPTURE.text}&rdquo;
            </p>
            <footer className="mt-2 text-xs font-semibold uppercase tracking-widest text-gold">{SCRIPTURE.ref}</footer>
          </blockquote>
          <p className="mt-6 max-w-2xl text-lg text-white/80">
            Seven days of fasting and prayer, as a whole church. {DATES}.
          </p>
          <div className="mt-8 max-w-2xl rounded-xl border border-gold/40 bg-white/5 p-5">
            <p className="text-sm text-white/85">
              <span className="font-semibold text-gold">Fasting with us for the first time? </span>
              Start with the guide. It has the scripture, what fasting is, the foods, the meal plan and every recipe.
            </p>
            <div className="mt-4">
              <GuideLink />
            </div>
          </div>

          <DayBar />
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

      {/* The fast in one minute: the explainer film (subtitles are burned in) */}
      <section className="bg-offwhite py-20 lg:py-28">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <FadeIn>
            <SectionHeading eyebrow="Watch" lead="The fast in" accent="one minute" />
          </FadeIn>
          <FadeIn delay={0.1}>
            <div className="mt-10 overflow-hidden rounded-2xl shadow-xl">
              <video
                className="aspect-video w-full bg-navy"
                controls
                playsInline
                preload="metadata"
                poster="/fast/make-it-plain-poster.jpg"
                aria-label="Make It Plain: a one-minute film explaining the 2027 Consecration Fast"
              >
                <source src="/fast/make-it-plain.mp4" type="video/mp4" />
                Your browser can&rsquo;t play this video.{" "}
                <a href="/fast/make-it-plain.mp4">Download it instead.</a>
              </video>
            </div>
            <p className="mt-3 text-xs text-subtext">Subtitles are on the video. Narration: synthetic voice.</p>
          </FadeIn>
        </div>
      </section>

      {/* What we can have, then what we're laying down */}
      <section className="bg-white py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <FadeIn>
            <SectionHeading eyebrow="After 6 pm" lead="What we" accent="can have" />
          </FadeIn>
          <ul className="mt-10 grid gap-x-10 gap-y-3 md:grid-cols-2">
            {LIQUIDS_IN.map((item) => (
              <li key={item} className="flex items-start gap-3 border-b border-navy/10 pb-3 text-darktext">
                <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-burgundy" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
          <FadeIn className="mt-20">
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
            <p className="mt-14 border-l-4 border-burgundy bg-offwhite p-6 text-sm text-darktext">
              <span className="font-semibold text-burgundy">Please note: </span>
              {HEALTH_NOTE}
            </p>
          </FadeIn>
        </div>
      </section>

      {/* Meal plan */}
      <section className="bg-offwhite py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <FadeIn>
            <SectionHeading eyebrow="Suggested meal plan" lead="Daily consecration" accent="meal guide" />
            <p className="mt-6 max-w-2xl text-lg text-subtext">
              A suggested juice and soup for each evening of the fast. The ingredients, method and shopping list are
              in the guide.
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
                      <p className="text-xs font-semibold uppercase tracking-widest text-subtext">Juice</p>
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
                      <p className="text-xs font-semibold uppercase tracking-widest text-subtext">Soup</p>
                      <p className="font-semibold text-navy">{d.soup}</p>
                    </div>
                  </div>
                </FadeIn>
              </li>
            ))}
          </ol>
          <FadeIn className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
            <GuideLink label="Get the recipes and meal plan" tone="light" />
            <p className="text-sm text-subtext">{GUIDE_PAGES} pages, with a shopping list.</p>
          </FadeIn>
        </div>
      </section>

      {/* Closing */}
      <section className="bg-navy py-20 lg:py-28">
        <div className="mx-auto max-w-3xl px-4 text-center sm:px-6 lg:px-8">
          <FadeIn>
            <h2 className="font-display text-4xl font-bold tracking-tight text-white md:text-5xl">
              Everything is in <Accent tone="gold">the guide</Accent>.
            </h2>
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
