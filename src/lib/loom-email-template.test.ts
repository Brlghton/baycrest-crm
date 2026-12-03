import assert from "node:assert/strict";
import { test } from "node:test";
import { BODY, OPENER_META_ADS, OPENER_OTHER, SUBJECT, buildLoomEmail } from "./loom-email-template";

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

test("template copy has no dashes or banned phrases", () => {
  for (const text of [OPENER_META_ADS, OPENER_OTHER, SUBJECT, BODY]) {
    assert.ok(!/[-\u2013\u2014]/.test(text), text);
    assert.ok(!/bumping this up|circling back|bringing this up|\bleads?\b/i.test(text), text);
  }
});
