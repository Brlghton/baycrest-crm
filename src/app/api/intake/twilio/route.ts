import { handleInbound } from "@/lib/intake/engine";
import { validTwilioSignature, twilioConfig } from "@/lib/intake/twilio";

export const dynamic = "force-dynamic";

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

function twiml(status = 200) {
  return new Response(EMPTY_TWIML, { status, headers: { "Content-Type": "text/xml" } });
}

/** Health check only. No data. */
export async function GET() {
  return Response.json({ ok: true, route: "twilio inbound sms", method: "POST" });
}

/** Twilio Messaging webhook ("A message comes in", HTTP POST). */
export async function POST(request: Request) {
  const { authToken } = twilioConfig();
  if (!authToken) return new Response("Twilio is not configured", { status: 503 });

  const raw = await request.text();
  if (raw.length > 100_000) return new Response("Too large", { status: 413 });
  const params: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(raw)) params[key] = value;

  const signature = request.headers.get("x-twilio-signature") ?? "";
  const reqUrl = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? reqUrl.host;
  const candidates = new Set<string>([
    `https://${host}${reqUrl.pathname}${reqUrl.search}`,
    request.url,
  ]);
  if (process.env.INTAKE_PUBLIC_URL) {
    candidates.add(`${process.env.INTAKE_PUBLIC_URL.replace(/\/$/, "")}/api/intake/twilio`);
  }
  if (!validTwilioSignature(authToken, signature, [...candidates], params)) {
    return new Response("Invalid signature", { status: 403 });
  }

  if (!params.From || params.Body == null) return twiml();
  try {
    await handleInbound({ from: params.From, to: params.To ?? "", body: params.Body ?? "", sid: params.MessageSid ?? params.SmsSid ?? "" });
  } catch (error) {
    console.error("inbound sms failed", error);
  }
  return twiml();
}
