import test from "node:test";
import assert from "node:assert/strict";
import { formatProspectTime, lucasMessage, prospectTimeZone, slackThreadTs } from "./lucas-message";
import { postToLucas, slackConfig } from "./lucas-slack";

// Tue, Jan 6, 2027, 2:00 PM ET = 19:00 UTC
const t = Date.UTC(2027, 0, 6, 19, 0);
const base = { name: "Casey Example", firm: "Bader Law", email: "casey@example.com", time: t, zone: "America/New_York" };

test("times use the prospect's zone with a short label", () => {
  assert.equal(formatProspectTime(t, "America/New_York"), "Wed, Jan 6, 2:00 PM ET");
  assert.equal(formatProspectTime(t, "America/Chicago"), "Wed, Jan 6, 1:00 PM CT");
  assert.equal(formatProspectTime(t, "America/Los_Angeles"), "Wed, Jan 6, 11:00 AM PT");
  assert.equal(formatProspectTime(Date.UTC(2027, 6, 6, 18, 0), "America/Denver"), "Tue, Jul 6, 12:00 PM MT");
});

test("state maps to a time zone, unknown falls back to Eastern", () => {
  assert.equal(prospectTimeZone("GA"), "America/New_York");
  assert.equal(prospectTimeZone("Texas"), "America/Chicago");
  assert.equal(prospectTimeZone("az"), "America/Phoenix");
  assert.equal(prospectTimeZone(""), "America/New_York");
  assert.equal(prospectTimeZone(null), "America/New_York");
});

test("exact Notify Lucas messages", () => {
  assert.equal(lucasMessage({ ...base, result: "booked" }), "Closing call booked: Casey Example, Bader Law (casey@example.com) for Wed, Jan 6, 2:00 PM ET.");
  assert.equal(lucasMessage({ ...base, result: "declined" }), "Said no: Casey Example, Bader Law (casey@example.com).");
  assert.equal(lucasMessage({ ...base, result: "missed" }), "No answer: Casey Example, Bader Law (casey@example.com). Called Wed, Jan 6, 2:00 PM ET.");
  assert.equal(
    lucasMessage({ ...base, result: "reception", receptionist: "Maria", notes: "He's in court until Thursday" }),
    "Gatekeeper: Casey Example, Bader Law (casey@example.com). Called Wed, Jan 6, 2:00 PM ET, spoke with Maria. He's in court until Thursday.",
  );
  assert.equal(
    lucasMessage({ ...base, result: "reception", receptionist: "", notes: "Asked for an email." }),
    "Gatekeeper: Casey Example, Bader Law (casey@example.com). Called Wed, Jan 6, 2:00 PM ET. Asked for an email.",
  );
  assert.equal(
    lucasMessage({ ...base, result: "reception", receptionist: "Maria" }),
    "Gatekeeper: Casey Example, Bader Law (casey@example.com). Called Wed, Jan 6, 2:00 PM ET, spoke with Maria.",
  );
  assert.equal(lucasMessage({ ...base, result: "reception" }), "Gatekeeper: Casey Example, Bader Law (casey@example.com). Called Wed, Jan 6, 2:00 PM ET.");
  assert.equal(
    lucasMessage({ ...base, result: "undecided", recap: "Wants to talk to his partner" }),
    "No decision: Casey Example, Bader Law (casey@example.com). Spoke Wed, Jan 6, 2:00 PM ET. Recap: Wants to talk to his partner.",
  );
  assert.equal(lucasMessage({ ...base, result: "undecided", recap: "  " }), "No decision: Casey Example, Bader Law (casey@example.com). Spoke Wed, Jan 6, 2:00 PM ET.");
  assert.equal(lucasMessage({ ...base, result: "wrong" }), null);
});

test("missing name or firm still reads cleanly", () => {
  assert.equal(lucasMessage({ ...base, name: null, result: "declined" }), "Said no: Bader Law (casey@example.com).");
  assert.equal(lucasMessage({ ...base, firm: null, result: "declined" }), "Said no: Casey Example (casey@example.com).");
  assert.equal(lucasMessage({ ...base, name: "Bader Law", result: "declined" }), "Said no: Bader Law (casey@example.com).");
});

test("thread timestamp from Slack permalinks", () => {
  assert.equal(slackThreadTs("https://baycrest-corp.slack.com/archives/C0CRY68H1K6/p1798044610953399"), "1798044610.953399");
  assert.equal(
    slackThreadTs("https://baycrest-corp.slack.com/archives/C0CRY68H1K6/p1798069824096419?thread_ts=1798064448.945809&cid=C0CRY68H1K6"),
    "1798064448.945809",
  );
  assert.equal(slackThreadTs(""), null);
  assert.equal(slackThreadTs("not a link"), null);
});

test("Slack config prefers the bot token, then webhook, else off", () => {
  assert.deepEqual(slackConfig({ SLACK_BOT_TOKEN: "x", SLACK_LUCAS_WEBHOOK_URL: "https://hooks.example/x" }), {
    mode: "bot", token: "x", channel: "C0CRY68H1K6",
  });
  assert.deepEqual(slackConfig({ SLACK_LUCAS_WEBHOOK_URL: "https://hooks.example/x" }), { mode: "webhook", url: "https://hooks.example/x" });
  assert.deepEqual(slackConfig({}), { mode: "off" });
});

test("bot posts thread replies, webhook posts plain text, failures are reported", async () => {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
    if (String(url).includes("chat.postMessage")) return new Response(JSON.stringify({ ok: true, ts: "1.2", channel: "C0CRY68H1K6" }));
    return new Response("ok");
  }) as unknown as typeof fetch;
  const bot = await postToLucas({ mode: "bot", token: "x", channel: "C0CRY68H1K6" }, "hello", "1798044610.953399", fake);
  assert.equal(bot.ok, true);
  assert.equal(calls[0].body.thread_ts, "1798044610.953399");
  const hook = await postToLucas({ mode: "webhook", url: "https://hooks.example/x" }, "hello", "1798044610.953399", fake);
  assert.equal(hook.ok, true);
  assert.equal(calls[1].body.thread_ts, undefined);
  const bad = (async () => new Response(JSON.stringify({ ok: false, error: "not_in_channel" }))) as unknown as typeof fetch;
  const failed = await postToLucas({ mode: "bot", token: "x", channel: "C0CRY68H1K6" }, "hello", null, bad);
  assert.deepEqual(failed, { ok: false, error: "not_in_channel" });
  assert.deepEqual(await postToLucas({ mode: "off" }, "hello", null, fake), { ok: false, error: "Slack isn't connected" });
});
