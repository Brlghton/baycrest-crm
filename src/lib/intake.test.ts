import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyReply } from "./intake/classify";
import { decide, type DecideInput } from "./intake/decide";
import { toUsE164 } from "./intake/phone";
import { twilioSignature } from "./intake/twilio-signature";
import {
  bookedReply,
  bookingLink,
  firstText,
  followUpText,
  generalReply,
  pricingReply,
  sentAlert,
  inboundAlert,
} from "./intake/templates";

const who = { name: "jane doe", firm: "Doe Injury Law", phone: "(212) 555 0100" };
const LINK = "https://calendly.com/brighton-baycrestgrowth/intro-call-15";

test("templates follow the copy rules", () => {
  const previous = process.env.INTAKE_BOOKING_URL;
  try {
    delete process.env.INTAKE_BOOKING_URL;
    assert.equal(bookingLink(), LINK);
    process.env.INTAKE_BOOKING_URL = "https://calendly.com/example/custom";
    assert.equal(bookingLink(), "https://calendly.com/example/custom");
    process.env.INTAKE_BOOKING_URL = "";
    assert.equal(bookingLink(), LINK);
    delete process.env.INTAKE_BOOKING_URL;

    const all = [firstText(who), followUpText(who), generalReply(who), pricingReply(who), bookedReply(who)];
    for (const text of all) {
      const withoutLink = text.replace(LINK, "");
      assert.ok(!/[-\u2013\u2014]/.test(withoutLink), `dash in: ${text}`);
      assert.ok(!/guarantee|setup fee|attend|10 (delivered|guaranteed)/i.test(text), `forbidden promise: ${text}`);
      assert.ok(text.length <= 320, `too long (${text.length}): ${text}`);
    }
    assert.match(firstText(who), /^Hi Jane, it's Brighton from Baycrest\./);
    assert.match(firstText(who), /Doe Injury Law/);
    assert.match(firstText(who), /Reply STOP to opt out\.$/);
    assert.ok(firstText(who).includes(LINK));
    assert.match(firstText({ name: null, firm: null }), /^Hi there, .* for your firm\./);
    for (const text of all) {
      assert.match(text, /Reply STOP to opt out\.$/);
    }
    assert.match(pricingReply(who), /\$7,000 USD upfront for 10 qualified leads/);
    assert.match(pricingReply(who), /you get back a share for each missing lead, minus ad and media costs/);
    assert.ok(sentAlert("first text", who, "x").startsWith("Baycrest auto text (first text) to jane doe, Doe Injury Law"));
    assert.ok(inboundAlert(null, "+12125550100", "hi", "Flagged.").includes("unknown number +12125550100"));
  } finally {
    if (previous === undefined) delete process.env.INTAKE_BOOKING_URL;
    else process.env.INTAKE_BOOKING_URL = previous;
  }
});

test("reply classifier", () => {
  assert.equal(classifyReply("STOP"), "stop");
  assert.equal(classifyReply("Stop."), "stop");
  assert.equal(classifyReply("please remove me from this list"), "stop");
  assert.equal(classifyReply("unsubscribe"), "stop");
  assert.equal(classifyReply("START"), "start");
  assert.equal(classifyReply("help"), "help");
  assert.equal(classifyReply("Not interested, thanks"), "negative");
  assert.equal(classifyReply("wrong number"), "negative");
  assert.equal(classifyReply("Just booked for Tuesday"), "booked");
  assert.equal(classifyReply("No"), "unclear");
  assert.equal(classifyReply("ok"), "unclear");
  assert.equal(classifyReply("How much does it cost?"), "pricing");
  assert.equal(classifyReply("what's the price per consult"), "pricing");
  assert.equal(classifyReply("Yes we run Google ads, want about 20 a month"), "general");
  assert.equal(classifyReply("Sounds good, tell me more"), "general");
});

test("U.S. phone normalization", () => {
  assert.equal(toUsE164("(212) 555-0100"), "+12125550100");
  assert.equal(toUsE164("+1 310 555 0100"), "+13105550100");
  assert.equal(toUsE164("416-555-0100"), null); // Toronto, not U.S.
  assert.equal(toUsE164("800-555-0100"), null); // toll free
  assert.equal(toUsE164("555-0100"), null);
  assert.equal(toUsE164(null), null);
});

const base: DecideInput = {
  smsState: "pending",
  status: "new",
  phone: "212-555-0100",
  createdAt: new Date("2026-11-19T15:00:00Z"),
  smsFirstAt: null,
  smsLastInboundAt: null,
  optedOut: false,
};

test("30 minute rule and follow up logic", () => {
  const at = (iso: string) => new Date(iso);
  assert.equal(decide(base, at("2026-11-19T15:20:00Z")).action, "wait");
  assert.deepEqual(decide(base, at("2026-11-19T15:31:00Z")), { action: "send_first", phone: "+12125550100" });
  assert.equal(decide({ ...base, status: "contacted" }, at("2026-11-19T15:31:00Z")).action, "close");
  assert.equal(decide({ ...base, optedOut: true }, at("2026-11-19T15:31:00Z")).action, "close");
  assert.equal(decide({ ...base, phone: "416 555 0100" }, at("2026-11-19T15:31:00Z")).action, "close");
  // Texts go out around the clock: no quiet hours.
  const evening = { ...base, createdAt: at("2026-11-20T00:45:00Z") }; // 7:45 PM New York
  assert.equal(decide(evening, at("2026-11-20T01:16:00Z")).action, "send_first");
  const night = { ...base, createdAt: at("2026-11-20T07:00:00Z") }; // 2 AM New York
  assert.equal(decide(night, at("2026-11-20T07:31:00Z")).action, "send_first");
  assert.equal(decide(base, at("2026-11-23T15:31:00Z")).action, "close"); // older than 72h

  const sent: DecideInput = { ...base, smsState: "first_sent", smsFirstAt: at("2026-11-19T15:31:00Z") };
  assert.equal(decide(sent, at("2026-11-20T15:00:00Z")).action, "wait");
  assert.equal(decide(sent, at("2026-11-20T15:32:00Z")).action, "send_follow_up");
  assert.equal(decide({ ...sent, smsLastInboundAt: at("2026-11-19T16:00:00Z") }, at("2026-11-20T15:32:00Z")).action, "close");
  assert.equal(decide({ ...sent, status: "booked" }, at("2026-11-20T15:32:00Z")).action, "close");
  assert.equal(decide({ ...sent, smsState: "follow_up_sent" }, at("2026-11-21T15:32:00Z")).action, "none");
});

test("twilio signature matches the documented example", () => {
  // Example from Twilio's security docs.
  const sig = twilioSignature("12345", "https://mycompany.com/myapp.php?foo=1&bar=2", {
    CallSid: "CA1234567890ABCDE",
    Caller: "+12349013030",
    Digits: "1234",
    From: "+12349013030",
    To: "+18005551212",
  });
  assert.equal(sig, "0/KCTR6DLpKmkAf8muzZqo1nDgQ=");
});
