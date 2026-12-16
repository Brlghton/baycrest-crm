import type { GmailMessageMeta } from "./gmail";

const OWN_ADDRESS = "brighton@baycrestgrowth.com";

/** Out of office and other automatic answers do not count as a reply. */
export function isAutomatic(m: Pick<GmailMessageMeta, "headers">) {
  const auto = (m.headers["auto-submitted"] ?? "").trim().toLowerCase();
  if (auto && auto !== "no") return true;
  if (/mailer-daemon|postmaster@/i.test(m.headers.from ?? "")) return true;
  return /out of (the )?office|automatic reply|auto.?reply|away from (the )?office|undeliverable|delivery status/i.test(m.headers.subject ?? "");
}

function senderAddress(from: string) {
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim().toLowerCase();
}

function isMine(m: GmailMessageMeta) {
  return m.labelIds.includes("SENT") || senderAddress(m.headers.from ?? "") === OWN_ADDRESS;
}

/** A message in a tracked thread that came from someone else (not a draft or a sent message). */
export function isReplyFromThem(m: GmailMessageMeta, after: number) {
  if (m.labelIds.includes("DRAFT") || isMine(m)) return false;
  return m.internalDate >= after && !isAutomatic(m);
}

/** The latest real message from them and the latest one Brighton sent, since the first email. */
export function summarizeThread(messages: GmailMessageMeta[], after: number) {
  const newest = (list: GmailMessageMeta[]) => list.reduce<GmailMessageMeta | null>((a, b) => (!a || b.internalDate > a.internalDate ? b : a), null);
  return {
    theirs: newest(messages.filter((m) => isReplyFromThem(m, after))),
    mine: newest(messages.filter((m) => !m.labelIds.includes("DRAFT") && isMine(m) && m.internalDate >= after)),
  };
}

type ReplyPerson = {
  emailFlow: string | null;
  emailTheirLastAt: Date | string | null;
  emailMyLastAt: Date | string | null;
};

/** "new" means they wrote last. "responded" means Brighton has answered. */
export function replyState(p: ReplyPerson): "new" | "responded" | null {
  if (!p.emailTheirLastAt || (p.emailFlow !== "replied" && p.emailFlow !== "booked")) return null;
  const theirs = new Date(p.emailTheirLastAt).getTime();
  const mine = p.emailMyLastAt ? new Date(p.emailMyLastAt).getTime() : 0;
  return mine > theirs ? "responded" : "new";
}
