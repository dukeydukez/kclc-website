import { MarkSeen } from "@/components/portal/seen/MarkSeen";
import { ChangesScreen } from "@/components/portal/changes/ChangesScreen";
import { CHANGES } from "@/lib/portal/changes/entries";

export const dynamic = "force-dynamic";

// Loads no data. Access is decided in src/proxy.ts (signed-out go to sign-in,
// unapproved to pending); MarkSeen's server action checks the caller again.
export default function ChangesPage() {
  return (
    <>
      <MarkSeen section="changes" />
      <ChangesScreen entries={CHANGES} />
    </>
  );
}
