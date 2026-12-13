import { AuthCard } from "@/components/portal/AuthCard";
import { ResetForm } from "@/components/portal/auth/ResetForm";
import { TextLink } from "@/components/portal/auth/fields";

export default function ResetPage() {
  return (
    <AuthCard
      title="Choose a new password"
      footer={
        <>
          Link expired? <TextLink href="/portal/forgot">Request a new one</TextLink>
        </>
      }
    >
      <ResetForm />
    </AuthCard>
  );
}
