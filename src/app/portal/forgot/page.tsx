import { AuthCard } from "@/components/portal/AuthCard";
import { ForgotForm } from "@/components/portal/auth/ForgotForm";
import { TextLink } from "@/components/portal/auth/fields";

export default function ForgotPage() {
  return (
    <AuthCard
      title="Reset your password"
      intro="Enter the email you use for the staff portal and we'll send you a link."
      footer={<TextLink href="/portal/sign-in">Back to sign in</TextLink>}
    >
      <ForgotForm />
    </AuthCard>
  );
}
