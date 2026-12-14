"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import ServiceCountdown from "./ServiceCountdown";

const navLinks = [
  { label: "About", href: "/about" },
  { label: "Visit", href: "/visit" },
  { label: "Events", href: "/events" },
  { label: "Watch", href: "/watch" },
  { label: "Give", href: "/give" },
  { label: "Connect", href: "/connect" },
];

export default function Navigation() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const pathname = usePathname();
  // Pages with a short header (no full-screen hero) need a solid bar almost at once,
  // or content slides under the transparent logo.
  const shortHeader = pathname === "/announcements";

  useEffect(() => {
    // A page with no dark hero (the 404) marks itself. globals.css paints the bar
    // solid from the first paint; this keeps the countdown and state in step.
    const solid = document.querySelector("[data-solid-nav]") !== null;
    const handleScroll = () => {
      const threshold = shortHeader ? 24 : window.innerHeight * 0.85;
      setIsScrolled(solid || window.scrollY > threshold);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [shortHeader, pathname]);

  useEffect(() => {
    if (isMobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isMobileOpen]);

  return (
    <nav className="fixed top-0 left-0 right-0 z-50">
      {/*
        The glass fill, faded as one opacity layer rather than by transitioning
        background, blur and shadow. globals.css shows it from the first paint on
        a page marked data-solid-nav (the 404).
      */}
      <div
        aria-hidden="true"
        data-nav-fill=""
        className={`absolute inset-0 -z-10 bg-[rgb(19_21_55/0.88)] shadow-[0_4px_20px_rgb(0_0_0/0.3)] backdrop-blur-md transition-opacity duration-500 ease-standard ${
          isScrolled ? "opacity-100" : "opacity-0"
        }`}
      />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-20 items-center justify-between">
          {/* Logo */}
          <Link href="/" className="relative z-10 flex-shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold">
            <Image
              src="/logo-shield.png"
              alt="Kingsway Community Life Centre"
              width={200}
              height={60}
              className="h-14 w-auto sm:h-16"
              priority
            />
          </Link>

          {/* Desktop Links */}
          <div className="hidden items-center gap-8 lg:flex">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold text-sm font-medium tracking-wide text-white/80 transition-colors hover:text-gold"
              >
                {link.label}
              </Link>
            ))}
            <a
              href="https://kclcministries.churchcenter.com/giving?open-in-church-center-modal=true"
              className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold rounded-full bg-gold px-6 py-2.5 text-sm font-semibold text-navy transition-colors hover:bg-gold-dark hover:shadow-lg"
            >
              Give Now
            </a>
          </div>

          {/* Mobile Hamburger */}
          <button
            onClick={() => setIsMobileOpen(!isMobileOpen)}
            className="relative z-10 flex h-11 w-11 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold lg:hidden"
            aria-label={isMobileOpen ? "Close menu" : "Open menu"}
          >
            <div className="flex w-6 flex-col gap-1.5">
              <span
                className={`h-0.5 w-full bg-white transition-[opacity,transform] duration-300 ${
                  isMobileOpen ? "translate-y-2 rotate-45" : ""
                }`}
              />
              <span
                className={`h-0.5 w-full bg-white transition-[opacity,transform] duration-300 ${
                  isMobileOpen ? "opacity-0" : ""
                }`}
              />
              <span
                className={`h-0.5 w-full bg-white transition-[opacity,transform] duration-300 ${
                  isMobileOpen ? "-translate-y-2 -rotate-45" : ""
                }`}
              />
            </div>
          </button>
        </div>
      </div>

      {/*
        Service countdown bar, revealed with the glass nav: positioned under it, so
        nothing reflows, and moved and faded only by transform and opacity. Inert
        while hidden, so its links (Sunday's "Watch Now") can't take focus unseen.
        It carries its own blur and the shadow (globals.css drops the fill's shadow
        while a countdown renders), so no seam shows between the two.
      */}
      <div
        data-countdown-bar=""
        inert={!isScrolled}
        className={`absolute left-0 right-0 top-full -z-20 backdrop-blur-md transition-[opacity,transform] duration-300 ease-standard [&:has(>*)]:shadow-[0_4px_20px_rgb(0_0_0/0.3)] ${
          isScrolled ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0"
        }`}
      >
        <ServiceCountdown />
      </div>

      {/* Mobile Menu */}
      <AnimatePresence>
        {isMobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="fixed inset-0 top-0 z-40 flex flex-col items-center justify-center bg-navy lg:hidden"
          >
            <div className="flex flex-col items-center gap-8">
              {navLinks.map((link, i) => (
                <motion.div
                  key={link.href}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05 + 0.1 }}
                >
                  <Link
                    href={link.href}
                    onClick={() => setIsMobileOpen(false)}
                    className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold font-display text-2xl text-white transition-colors hover:text-gold"
                  >
                    {link.label}
                  </Link>
                </motion.div>
              ))}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35 }}
              >
                <a
                  href="https://kclcministries.churchcenter.com/giving?open-in-church-center-modal=true"
                  onClick={() => setIsMobileOpen(false)}
                  className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold mt-4 inline-block rounded-full bg-gold px-8 py-3 text-lg font-semibold text-navy transition-colors hover:bg-gold-dark"
                >
                  Give Now
                </a>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}
