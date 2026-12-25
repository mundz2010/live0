import { ResetPassword } from "@/components/reset-password";

type PageProps = { searchParams: Promise<{ token?: string }> };

export default async function ResetPasswordPage({ searchParams }: PageProps) {
  const params = await searchParams;
  return <ResetPassword token={params.token} />;
}
