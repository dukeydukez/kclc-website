import { AuthCard } from "@/components/portal/AuthCard";
import { SignUpForm } from "@/components/portal/auth/SignUpForm";
import { TextLink } from "@/components/portal/auth/fields";

export default function SignUpPage() {
  return (
    <AuthCard
      title="Request access"
      intro="For KCLC staff, leaders and ministry volunteers. An administrator approves each account."
      footer={
        <>
          Already have an account? <TextLink href="/portal/sign-in">Sign in</TextLink>
        </>
      }
    >
      <SignUpForm />
    </AuthCard>
  );
}
