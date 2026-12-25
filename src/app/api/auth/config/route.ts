export async function GET() {
  return Response.json({
    googleEnabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    emailDeliveryConfigured: Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM),
  }, { headers: { "Cache-Control": "no-store" } });
}
