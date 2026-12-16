import Image from "next/image";
import Link from "next/link";
import { SocialIcon, socialLinks } from "@/lib/social";
import SubscribeForm from "./SubscribeForm";

const quickLinks = [
  { label: "About", href: "/about" },
  { label: "Visit", href: "/visit" },
  { label: "Events", href: "/events" },
  { label: "Watch", href: "/watch" },
  { label: "Give", href: "/give" },
  { label: "Connect", href: "/connect" },
  { label: "Rent Our Space", href: "/rent" },
  { label: "Submit an Announcement", href: "/announcements" },
  // A full page load, not a client-side navigation: the portal sends its own
  // nonce-based CSP, which only applies to a document it served itself.
  { label: "Staff Portal", href: "/portal", fullPageLoad: true },
];

const QUICK_LINK_CLASS =
  "text-sm text-white/70 transition-colors hover:text-gold rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold";

export default function Footer() {
  return (
    <footer className="bg-navy text-white">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        {/* Stay Connected */}
        <div className="mb-12 border-b border-white/10 pb-12">
          <div className="mx-auto max-w-md text-center">
            <h2 className="text-sm font-semibold uppercase tracking-widest text-gold">
              Stay Connected
            </h2>
            <p className="mt-2 text-balance text-sm text-white/60">
              Get updates on events, services, and everything happening at Kingsway.
            </p>
            <div className="mt-4">
              <SubscribeForm />
            </div>
          </div>
        </div>

        {/* Logo + Tagline */}
        <div className="mb-12">
          <Image
            src="/logo-shield.png"
            alt="Kingsway Community Life Centre"
            width={200}
            height={60}
            className="mb-4 h-14 w-auto"
          />
          <p className="font-display text-lg italic text-gold">
            &ldquo;Loving You Back to Life &amp; Destiny&rdquo;
          </p>
        </div>

        {/* 4-Column Grid */}
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {/* About */}
          <div>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-widest text-gold">
              About KCLC
            </h2>
            <p className="text-sm leading-relaxed text-white/70">
              Kingsway Community Life Centre is a vibrant, Spirit-filled church
              in North York. Under the leadership of Pastor Richard J. Brown, we
              are a community committed to restoration, purpose, and the love of
              God.
            </p>
          </div>

          {/* Quick Links */}
          <div>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-widest text-gold">
              Quick Links
            </h2>
            <ul className="space-y-3">
              {quickLinks.map((link) => (
                <li key={link.href}>
                  {"fullPageLoad" in link ? (
                    <a href={link.href} className={QUICK_LINK_CLASS}>
                      {link.label}
                    </a>
                  ) : (
                    <Link href={link.href} className={QUICK_LINK_CLASS}>
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Service Times */}
          <div>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-widest text-gold">
              Service Times
            </h2>
            <div className="space-y-3 text-sm text-white/70">
              <div>
                <p className="font-semibold text-white">Sunday Worship</p>
                <p>Opening Prayer: 9:45 AM</p>
                <p>Worship Service: 10:00 AM &ndash; 12:00 PM</p>
              </div>
              <div className="pt-2">
                <p className="font-semibold text-white">Location</p>
                <p>73 Alness Street, Unit 3</p>
                <p>North York, ON</p>
              </div>
            </div>
          </div>

          {/* Connect */}
          <div>
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-widest text-gold">
              Connect
            </h2>
            <div className="space-y-3 text-sm text-white/70">
              <p>
                <a
                  href="tel:+14165100700"
                  className="transition-colors hover:text-gold rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                >
                  (416) 510-0700
                </a>
              </p>
              <p>
                <a
                  href="mailto:admin@kclcministries.org"
                  className="transition-colors hover:text-gold rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                >
                  admin@kclcministries.org
                </a>
              </p>
              {/* Social Icons */}
              <div className="-ml-3 flex pt-1">
                {socialLinks.map((social) => (
                  <a
                    key={social.id}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    className="inline-flex h-11 w-11 items-center justify-center text-white/60 transition-colors hover:text-gold rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                  >
                    <SocialIcon id={social.id} className="h-5 w-5" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 border-t border-white/10 pt-8 text-center text-xs text-white/60">
          <p>
            &copy; {new Date().getFullYear()} Kingsway Community Life Centre.
            All rights reserved.
          </p>
          <p className="mt-2">
            <Link
              href="/privacy"
              className="text-gold/80 transition-colors hover:text-gold rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              Privacy
            </Link>
            <span aria-hidden="true"> &middot; </span>
            Designed by{" "}
            <a
              href="https://corexcreative.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gold/80 transition-colors hover:text-gold rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              Corex Creative
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
