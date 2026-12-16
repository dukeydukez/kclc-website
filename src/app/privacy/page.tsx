import type { Metadata } from "next";
import type { ReactNode } from "react";
import PageHero from "@/components/PageHero";

export const metadata: Metadata = {
  title: "Privacy | Kingsway Community Life Centre",
  description:
    "What personal information the Kingsway Community Life Centre website collects, why, who we share it with, how long we keep it, and how to reach us about it.",
};

const LAST_UPDATED = "December 16, 2026";
const OFFICE_EMAIL = "admin@kclcministries.org";

const LINK =
  "font-semibold text-navy underline underline-offset-4 hover:text-burgundy rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";

const collected = [
  {
    title: "Messages and service requests",
    text: "When you send us a message or request a service on the Connect page, we collect your name, your email address and what you write. A service request also includes the services you chose and, if you attach one, your completed form (for example, a wedding application). We use this to reply to you and to arrange what you asked for. Some requests, like counselling or grief support, are personal, so only the church office and the pastors who handle them see them.",
  },
  {
    title: "Newsletter",
    text: "If you sign up for updates, we collect your email address and send you news about services and events. The message and service request forms add you to the newsletter only if you tick the box that asks for it, and we note when you ticked it. New subscribers get an email to confirm before they're added. We never re-add someone who has unsubscribed. You can unsubscribe from any newsletter email, or ask us to take you off at any time.",
  },
  {
    title: "Announcement requests",
    text: "Ministry leads who submit an announcement give us their name, email, ministry, and optionally a phone number, plus the announcement details and any design, reference or audio files they upload. We use this to prepare the announcement and to send you a confirmation.",
  },
  {
    title: "The staff portal",
    text: "The staff portal is only for approved staff and ministry leaders. Volunteers don't get accounts. If you have one, we keep your name, email, optional phone number, role, ministries, optional profile picture, your settings, and what you post or upload there. We also keep your birthday (month and day, and the year only if you choose to give it) and the name you like to be called, if you share them. We use it to run the portal, to show you the right ministries, and to send portal emails you've chosen to receive. If you turn on alerts, we keep a push address for each device you choose, so we can send the alerts you asked for. Alerts never show what was written, only what kind of thing happened. If you open a sensitive folder in the staff portal, we record your name, what you opened and when. Super admins can see that record, and we delete it after 24 months.",
  },
  {
    title: "Security checks",
    text: "To stop spam and abuse, some forms run a security check, and we briefly use your IP address to limit how often a form can be sent. The portal keeps short-lived logs of emails and uploads for the same reason.",
  },
  {
    title: "Site statistics",
    text: "We count page visits with Vercel Web Analytics, which doesn't use cookies and doesn't identify you. We use it to see which pages people find helpful.",
  },
];

const services = [
  { name: "Vercel", role: "hosts this website, stores announcement uploads, and runs our site statistics." },
  { name: "Resend", role: "delivers the emails this site sends, including form submissions and confirmations." },
  { name: "Google", role: "runs our church email, where your messages and requests arrive. The Visit page shows a Google Map, and Google may collect information when it loads." },
  { name: "beehiiv", role: "holds our newsletter list and sends the newsletter." },
  { name: "Supabase", role: "hosts the staff portal's accounts, data and files." },
  { name: "Apple, Google, Mozilla and Microsoft push services", role: "deliver portal alerts to your device. They see an encrypted message they can\u2019t read." },
  { name: "Cloudflare Turnstile", role: "runs the security check on announcement uploads and staff portal sign-up." },
  { name: "YouTube", role: "plays our videos and live stream. When a video loads, YouTube may set cookies and collect information under its own policy." },
  { name: "Planning Center (Church Center)", role: "handles online giving. Your gift and payment details go straight to them. This site never sees your card or bank details." },
];

const retention = [
  "Announcement uploads are deleted automatically 120 days after they're uploaded.",
  "The portal's email and upload logs are cleared after one or two days. Sign-in and form rate-limit records are kept for one day.",
  "Messages and service requests stay in the church email inbox for as long as we need them to follow up, and then we delete them.",
  "Newsletter addresses stay on the list until you unsubscribe or ask us to remove you.",
  "Portal accounts stay open while you serve with us. When someone steps down we suspend the account. Suspended or declined portal accounts are deleted 24 months after their last activity (the later of the last sign-in or the account being suspended or declined). What they posted stays, without their name, until it's removed under the rules below.",
  "Portal forum threads, events, Word This Week drafts and plan comments with no activity for 24 months are deleted. Pinned forum threads stay until they're unpinned, and repeating events with no end date stay while they run. For ministry plans, older saved versions go after 24 months and the latest is kept.",
  "Portal activity records (who changed what, kept for security) are deleted after 24 months.",
  "You can remove your birthday or preferred name at any time on My account, and we clear them when an account is suspended.",
  "Alert settings for a device are deleted when you turn them off, sign out on that device, or your account is suspended.",
  "Portal announcements and the shared file library are kept for the church's history.",
  "You can ask us to delete your details at any time, and we'll tell you what we can remove.",
];

const rights = [
  "Ask what personal information we hold about you, and get a copy.",
  "Ask us to correct anything that's wrong.",
  "Withdraw your consent, for example by unsubscribing from the newsletter or asking us to delete a request. We'll tell you if that stops us from helping with something.",
  "Make a complaint to the Office of the Privacy Commissioner of Canada if you're not happy with how we've handled your information.",
];

function Section({ title, children, tinted = false }: { title: string; children: ReactNode; tinted?: boolean }) {
  return (
    <section className={`${tinted ? "bg-offwhite" : "bg-white"} py-16 lg:py-20`}>
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <h2 className="font-display text-3xl font-bold text-navy md:text-4xl">{title}</h2>
        <div className="mt-2 h-1 w-16 bg-gold" />
        <div className="mt-8 text-lg leading-relaxed text-subtext">{children}</div>
      </div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <>
      <PageHero
        title="Privacy"
        subtitle="What we collect, why we collect it, and how to reach us about it."
        image="/community.jpg"
        imageAlt="A speaker at a Kingsway gathering"
      />

      <Section title="Our promise">
        <p>
          Kingsway Community Life Centre takes care of the personal information you share with us. We collect only
          what we need to answer you, serve you and run our ministries, and we never sell it. This page covers this
          website and the staff portal, and follows Canada&rsquo;s privacy law (PIPEDA).
        </p>
      </Section>

      <Section title="What we collect and why" tinted>
        <div className="space-y-8">
          {collected.map((item) => (
            <div key={item.title}>
              <h3 className="font-display text-xl font-bold text-navy">{item.title}</h3>
              <p className="mt-2">{item.text}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Who we share it with">
        <p>
          We don&rsquo;t sell or rent your information. We share it only with the services that run this site for us,
          and only what each one needs:
        </p>
        <ul className="mt-6 list-disc space-y-3 pl-6">
          {services.map((s) => (
            <li key={s.name}>
              <strong className="text-navy">{s.name}</strong> {s.role}
            </li>
          ))}
        </ul>
        <p className="mt-6">
          Some of these services store information outside Canada, including in the United States, where it&rsquo;s
          covered by local law.
        </p>
      </Section>

      <Section title="How long we keep it" tinted>
        <ul className="list-disc space-y-3 pl-6">
          {retention.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Section>

      <Section title="Your choices and rights">
        <p>You can:</p>
        <ul className="mt-4 list-disc space-y-3 pl-6">
          {rights.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="mt-6">
          To do any of these, email us at the address below. For a complaint, visit the Office of the Privacy
          Commissioner of Canada at{" "}
          <a href="https://www.priv.gc.ca" target="_blank" rel="noopener noreferrer" className={LINK}>
            priv.gc.ca
          </a>
          .
        </p>
      </Section>

      <Section title="Contact us" tinted>
        <p>
          Our privacy officer is the Church Administrator, reachable at {OFFICE_EMAIL}. Questions about privacy go to
          the church office:
        </p>
        <address className="mt-4 not-italic text-darktext">
          Kingsway Community Life Centre
          <br />
          73 Alness Street, Unit 3, North York, ON
          <br />
          <a href={`mailto:${OFFICE_EMAIL}`} className={LINK}>
            {OFFICE_EMAIL}
          </a>
        </address>
        <p className="mt-8 text-base">Last updated: {LAST_UPDATED}</p>
      </Section>
    </>
  );
}
