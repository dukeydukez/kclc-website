import { SignInCard, type SignInParams } from "@/components/portal/auth/SignInCard";

type SearchParams = Promise<SignInParams>;

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  return <SignInCard params={await searchParams} />;
}
