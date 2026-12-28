import { AdminFrame, Empty } from "@/components/portal/admin/AdminFrame";
import { formatStamp } from "@/components/portal/admin/format";
import { AUDIT_LIMIT, loadAudit } from "@/lib/portal/admin/load";

export const dynamic = "force-dynamic";

const ACTION_LABELS: Record<string, string> = {
  "profile.status": "Status changed",
  "profile.church_role": "Church role changed",
  "profile.mfa_required_from": "Two-step date changed",
  "profile.details": "Birthday or name updated",
  "profile.preferred_name_cleared": "Preferred name cleared",
  "ministry_member.added": "Added to ministry",
  "ministry_member.removed": "Removed from ministry",
  "ministry_member.role": "Ministry role changed",
  "auth.ban": "Sign-in blocked",
  "auth.unban": "Sign-in block lifted",
  "auth.mfa_reset": "Two-step sign-in reset",
  "email.approved": "Approval email",
  "email.declined": "Decline email",
  "digest.manual_send": "Digest sent by hand",
  "folder.sensitive": "Sensitive folder switched",
  "mfa.factor_added": "Authenticator added",
  "mfa.factor_removed": "Authenticator removed",
  "mfa.factor_unledgered": "Unrecorded authenticator found",
  "mfa.alert_failed": "Authenticator alert failed",
  "mfa.alert_undelivered": "Authenticator alert not delivered",
  "view_as.start": "View as started",
  "view_as.end": "View as ended",
};

export default async function AuditPage() {
  const load = await loadAudit();
  return (
    <AdminFrame title="Audit log" current="/portal/admin/audit" load={load}>
      {load.kind === "ok" ? (
        load.data.length === 0 ? (
          <Empty>Nothing recorded yet.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-lg bg-white p-4 shadow-sm">
            <p className="mb-3 text-sm text-subtext">The latest {AUDIT_LIMIT} entries, newest first. Times are Toronto time.</p>
            <table className="w-full min-w-[800px] text-left text-sm">
              <caption className="sr-only">Audit log entries</caption>
              <thead className="text-xs uppercase tracking-wide text-burgundy">
                <tr>
                  <th scope="col" className="pb-2 pr-4">When</th>
                  <th scope="col" className="pb-2 pr-4">Who</th>
                  <th scope="col" className="pb-2 pr-4">What</th>
                  <th scope="col" className="pb-2 pr-4">About</th>
                  <th scope="col" className="pb-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {load.data.map((e) => (
                  <tr key={e.id} className="border-t border-silver align-top">
                    <td className="py-2 pr-4 whitespace-nowrap">{formatStamp(e.createdAt)}</td>
                    <td className="py-2 pr-4">{e.actor}</td>
                    <td className="py-2 pr-4">{ACTION_LABELS[e.action] ?? e.action}</td>
                    <td className="py-2 pr-4">{e.target}</td>
                    <td className="py-2 font-mono text-xs text-subtext">{JSON.stringify(e.detail)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}
    </AdminFrame>
  );
}
