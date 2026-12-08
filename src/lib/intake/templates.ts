export const DEFAULT_BOOKING_LINK = "https://calendly.com/brighton-baycrestgrowth/strategy-call";

export function bookingLink() {
  return process.env.INTAKE_BOOKING_URL || DEFAULT_BOOKING_LINK;
}

type Who = { name: string | null; firm: string | null };

export function firstName(name: string | null | undefined) {
  const token = (name ?? "").trim().split(/\s+/)[0] ?? "";
  if (!/^[A-Za-z][A-Za-z'.]{0,29}$/.test(token)) return null;
  return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
}

function firmName(firm: string | null | undefined) {
  const text = (firm ?? "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 60) return "your firm";
  return text;
}

/** Copy rules: say consultations, no dashes, plain and short, signed as Brighton from Baycrest. */
export function firstText(who: Who, link = bookingLink()) {
  const hi = firstName(who.name) ?? "there";
  return `Hi ${hi}, it's Brighton from Baycrest. Thanks for your interest in booked PI consultations for ${firmName(who.firm)}. Quick question: are you running ads now, and how many consultations a month do you want? Or grab a time here: ${link} Reply STOP to opt out.`;
}

export function followUpText(who: Who, link = bookingLink()) {
  const hi = firstName(who.name) ?? "there";
  return `Hi ${hi}, Brighton from Baycrest following up. If more booked PI consultations for ${firmName(who.firm)} are still a priority, here is my calendar for a quick call: ${link} If now is not the right time, no worries. Reply STOP to opt out.`;
}

export function generalReply(who: Who, link = bookingLink()) {
  const name = firstName(who.name);
  return `Thanks${name ? ` ${name}` : ""}, appreciate it. The fastest way to get you real answers is a quick call with me. Pick any time that works: ${link} I'll also follow up personally. Brighton, Baycrest. Reply STOP to opt out.`;
}

export function pricingReply(_who: Who, link = bookingLink()) {
  return `Good question. It's $6,000 USD upfront for 10 qualified leads: form submissions meeting your criteria. Doesn't fit? Replaced free if flagged within 5 business days with a reason. $200 refunded per lead not delivered. ${link} Brighton, Baycrest. Reply STOP to opt out.`;
}

export function bookedReply(who: Who) {
  const name = firstName(who.name);
  return `Perfect, thanks${name ? ` ${name}` : ""}. Talk soon. Brighton, Baycrest. Reply STOP to opt out.`;
}

function clipQuote(body: string, max = 320) {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 3)}...` : flat;
}

function whoLine(who: Who & { phone: string | null }) {
  return [who.name || "Unknown name", who.firm || "no firm", who.phone || "no phone"].join(", ");
}

export function sentAlert(label: string, who: Who & { phone: string | null }, body: string) {
  return `Baycrest auto text (${label}) to ${whoLine(who)}: "${clipQuote(body)}"`;
}

export function inboundAlert(who: (Who & { phone: string | null }) | null, from: string, body: string, action: string) {
  const line = who ? whoLine(who) : `unknown number ${from}`;
  return `Baycrest reply from ${line}: "${clipQuote(body)}" ${action}`;
}
