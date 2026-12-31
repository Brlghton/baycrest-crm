import { createHash, createHmac } from "node:crypto";

export function skylineKey() {
  const root = process.env.INQUIRY_WEBHOOK_SECRET;
  return process.env.SKYLINE_WEBHOOK_SECRET ||
    (root ? createHmac("sha256", root).update("skyline-positive-replies-v1").digest("hex") : "");
}

export function parseReply(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const data = input as Record<string, unknown>;
  if (data.event !== "positive_reply") return null;
  const fields = new Map<string, string>();
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const answers: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value == null || value === "" || key === "event") continue;
    if (typeof value === "object" || String(value).includes("\0")) return null;
    const v = String(value).trim();
    if (!v) continue;
    fields.set(normalize(key), v);
    if (!["eventid","messageid","email","phone","companyname","firstname","lastname","fullreply"].includes(normalize(key)))
      answers["Skyline · " + key] = v;
  }
  const get = (...keys: string[]) => keys.map(k => fields.get(k)).find(Boolean) || "";
  const email = get("email","leademail").toLowerCase();
  const reply = get("fullreply","reply","lastresponse");
  const eventId = get("eventid","messageid");
  if (!eventId || !reply || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const hex = createHash("sha256").update(JSON.stringify(["skyline", email, eventId])).digest("hex");
  const id = [hex.slice(0,8),hex.slice(8,12),"8"+hex.slice(13,16),"a"+hex.slice(17,20),hex.slice(20,32)].join("-");
  return {
    id, email, name: [get("firstname"), get("lastname")].filter(Boolean).join(" ") || get("name","fullname") || null,
    phone: get("directphone","mobile","phone","phonenumber","firmphone") || null, firm: get("companyname","firm","company") || null,
    caseDetails: reply, source: "Skyline", formAnswers: answers, rawPayload: data, smsState: "skipped" as const,
  };
}
