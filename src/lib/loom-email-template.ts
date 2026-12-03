/**
 * Loom email template. Brighton edits the copy in this file only.
 * Placeholders: {firstName} {firm} {loomUrl} {callTime} {opener}
 * Copy rules: plain and concrete, no filler, no dashes, say consultations (not leads).
 */

export type LoomEmailInput = {
  firstName: string;
  firm: string;
  loomUrl: string;
  callTime: string;
  runsMetaAds: boolean;
};

/** Opening line for people who run Meta ads. */
export const OPENER_META_ADS = "I saw that {firm} is running Meta ads, so I recorded a short video on how those ads can bring in more consultations.";

/** Opening line for everyone else. */
export const OPENER_OTHER = "I came across {firm} online and recorded a short video on how a few changes could bring in more consultations.";

export const SUBJECT = "Quick video for {firm}";

export const BODY = `Hi {firstName},

{opener}

Here is the video: {loomUrl}

Let me know if {callTime} works for a quick call.

Brighton
Baycrest Growth`;

function fill(text: string, values: Record<string, string>) {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? values[key] : whole));
}

export function buildLoomEmail(input: LoomEmailInput) {
  const firm = input.firm.trim() || "your firm";
  const values = {
    firstName: input.firstName.trim() || "there",
    firm,
    loomUrl: input.loomUrl.trim(),
    callTime: input.callTime.trim(),
  };
  const opener = fill(input.runsMetaAds ? OPENER_META_ADS : OPENER_OTHER, values);
  return {
    subject: fill(SUBJECT, values),
    body: fill(BODY, { ...values, opener }),
  };
}
