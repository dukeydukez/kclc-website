import { AuthCard } from "@/components/portal/AuthCard";
import { SignInForm } from "@/components/portal/auth/SignInForm";
import { Notice, TextLink } from "@/components/portal/auth/fields";
import { safePortalNext } from "@/lib/portal/access";

export type SignInParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function noticeFor(params: SignInParams): string | null {
  if (first(params.blocked) === "1") {
    return "Your account isn’t active. If you think this is a mistake, please speak with the church office.";
  }
  if (first(params.idle) === "1") return "You were signed out after a period of inactivity. Sign in again to continue.";
  if (first(params.error) === "1") {
    return "We couldn’t complete that request. The link may have expired. Please sign in or request a new link.";
  }
  return null;
}

/** The sign-in page body, shared by the live page and the dev preview. */
export function SignInCard({ params, themeDate }: { params: SignInParams; themeDate?: Date }) {
  const notice = noticeFor(params);
  return (
    <AuthCard
      title="Sign in"
      themeDate={themeDate}
      footer={
        <>
          New here? <TextLink href="/portal/sign-up">Request access</TextLink>
        </>
      }
    >
      {notice ? <Notice>{notice}</Notice> : null}
      <SignInForm next={safePortalNext(first(params.next))} />
    </AuthCard>
  );
}
