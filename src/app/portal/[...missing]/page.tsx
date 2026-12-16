import { notFound } from "next/navigation";

// Any /portal path with no page of its own lands here, so its 404 renders inside
// the portal segment (dynamic layout and ../not-found.tsx, with the request's
// CSP nonce) instead of the static site-wide not-found page.
export default function MissingPortalPage(): never {
  notFound();
}
