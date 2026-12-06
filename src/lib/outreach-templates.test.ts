import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALL_TEMPLATES,
  INTERVIEW_FOLLOW_UPS,
  LINKEDIN_INTERVIEW_NOTE,
  LINKEDIN_PITCH_NOTE,
  PITCH_FOLLOW_UPS,
  buildFollowUpBody,
  buildInterviewEmail,
  buildLinkedinText,
  buildLoomEmail,
  replySubject,
} from "./outreach-templates";

const base = { firstName: "Dana", firm: "Smith Law", loomUrl: "https://www.loom.com/share/abc", callTime: "Tuesday at 3 pm", runsMetaAds: true };

test("fills every field and picks the Meta ads opener", () => {
  const mail = buildLoomEmail(base);
  assert.equal(mail.subject, "Quick video for Smith Law");
  assert.match(mail.body, /Hi Dana,/);
  assert.match(mail.body, /running Meta ads/);
  assert.match(mail.body, /loom\.com\/share\/abc/);
  assert.match(mail.body, /Let me know if Tuesday at 3 pm works/);
  assert.ok(!/\{\w+\}/.test(mail.body));
});

test("uses the other opener without Meta ads", () => {
  const mail = buildLoomEmail({ ...base, runsMetaAds: false });
  assert.ok(!/Meta ads/.test(mail.body));
});

test("interview email needs no Loom link and fills name and firm", () => {
  const mail = buildInterviewEmail({ firstName: "Dana", firm: "Smith Law" });
  assert.match(mail.subject, /Smith Law/);
  assert.match(mail.body, /Hi Dana,/);
  assert.ok(!/\{\w+\}/.test(mail.subject + mail.body));
  assert.ok(!/loom/i.test(mail.body));
});

test("four follow ups per tag, filled, clamped to the range", () => {
  assert.equal(PITCH_FOLLOW_UPS.length, 4);
  assert.equal(INTERVIEW_FOLLOW_UPS.length, 4);
  for (const type of ["pitch", "interview"] as const) {
    for (let n = 1; n <= 4; n++) {
      const body = buildFollowUpBody(type, n, { firstName: "Dana", firm: "Smith Law" });
      assert.ok(!/\{\w+\}/.test(body), body);
    }
  }
  assert.equal(buildFollowUpBody("pitch", 9, { firstName: "A", firm: "B" }), buildFollowUpBody("pitch", 4, { firstName: "A", firm: "B" }));
  assert.equal(replySubject("Quick video"), "Re: Quick video");
  assert.equal(replySubject("RE: Quick video"), "RE: Quick video");
});

test("LinkedIn copy picks note or message by tag", () => {
  const input = { firstName: "Dana", firm: "Smith Law", loomUrl: "https://www.loom.com/share/abc" };
  assert.match(buildLinkedinText("interview", "note", input), /Dana[\s\S]*Smith Law/);
  assert.match(buildLinkedinText("pitch", "message", input), /loom\.com/);
  assert.ok(!/loom\.com/.test(buildLinkedinText("interview", "message", input)));
  assert.ok(!/loom\.com/.test(buildLinkedinText("pitch", "note", input)));
  assert.ok(LINKEDIN_PITCH_NOTE.length < 170 && LINKEDIN_INTERVIEW_NOTE.length < 170);
});

test("template copy has no dashes or banned phrases", () => {
  assert.ok(ALL_TEMPLATES.length >= 18);
  for (const text of ALL_TEMPLATES) {
    assert.ok(!/[-\u2013\u2014]/.test(text), text);
    assert.ok(!/bumping this up|circling back|bringing this up|just checking in|touching base|following up|\bleads?\b/i.test(text), text);
    for (const [, key] of text.matchAll(/\{(\w+)\}/g)) assert.ok(["firstName", "firm", "loomUrl", "callTime", "opener"].includes(key), key);
  }
});
