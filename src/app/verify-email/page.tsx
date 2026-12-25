import { VerifyEmail } from "@/components/verify-email";

type PageProps = { searchParams: Promise<{ token?: string }> };

export default async function VerifyEmailPage({ searchParams }: PageProps) {
  const params = await searchParams;
  return <VerifyEmail token={params.token} />;
}
