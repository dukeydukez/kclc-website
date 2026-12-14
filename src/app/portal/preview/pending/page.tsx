import { notFound } from "next/navigation";
import PendingPage from "../../pending/page";

// Dev-only fixture screen for screenshots and design review. Production 404s.
export const dynamic = "force-dynamic";

export default function PendingPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PendingPage />;
}
