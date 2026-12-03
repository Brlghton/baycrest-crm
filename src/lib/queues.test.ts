import assert from "node:assert/strict";
import test from "node:test";
import { isEmailQueue, isLinkedinQueue, isOriginalProspect, metaAdsHref, metaAdsLabel, needsLoomNow } from "./queues";

const ads = "https://www.facebook.com/ads/library/?id=1";

test("original prospects are untagged rows", () => {
  assert.equal(isOriginalProspect({ listTag: null }), true);
  assert.equal(isOriginalProspect({ listTag: undefined }), true);
  assert.equal(isOriginalProspect({ listTag: "Email list" }), false);
  assert.equal(isOriginalProspect({ listTag: "LinkedIn list" }), false);
});

test("Email Queue includes Email-list and original people with a usable email and no step or reply", () => {
  assert.equal(isEmailQueue({ listTag: "Email list", step: null, outcome: null, email: "a@firm.com" }), true);
  assert.equal(isEmailQueue({ listTag: null, step: null, outcome: null, email: "a@firm.com" }), true);
  assert.equal(isEmailQueue({ listTag: null, step: "loom_sent", outcome: null, email: "a@firm.com" }), false);
  assert.equal(isEmailQueue({ listTag: null, step: null, outcome: "neutral_reply", email: "a@firm.com" }), false);
  assert.equal(isEmailQueue({ listTag: null, step: null, outcome: null, email: null }), false);
  assert.equal(isEmailQueue({ listTag: "LinkedIn list", step: null, outcome: null, email: "a@firm.com" }), false);
});

test("LinkedIn Queue stays LinkedIn-list only, so originals never appear there", () => {
  const base = { linkedinStatus: "not_connected", step: null, outcome: null, linkedinUrl: "https://www.linkedin.com/in/x", notes: "" };
  assert.equal(isLinkedinQueue({ ...base, listTag: "LinkedIn list" }), true);
  assert.equal(isLinkedinQueue({ ...base, listTag: null }), false);
  assert.equal(isLinkedinQueue({ ...base, listTag: "Email list" }), false);
});

test("Connected: send Loom now is only for the LinkedIn list", () => {
  const base = { linkedinStatus: "connected", step: null, outcome: null };
  assert.equal(needsLoomNow({ ...base, listTag: "LinkedIn list" }), true);
  assert.equal(needsLoomNow({ ...base, listTag: null }), false);
  assert.equal(needsLoomNow({ ...base, listTag: "Email list" }), false);
  assert.equal(needsLoomNow({ ...base, listTag: "LinkedIn list", step: "loom_sent" }), false);
});

test("Meta ads column uses either link field and can show Yes without a URL", () => {
  assert.equal(metaAdsHref({ metaAdsUrl: ads, metaAds: null }), ads);
  assert.equal(metaAdsHref({ metaAdsUrl: null, metaAds: ads }), ads);
  assert.equal(metaAdsLabel({ metaAdsUrl: ads, metaAds: null }), "View ads");
  assert.equal(metaAdsLabel({ metaAdsUrl: null, metaAds: ads }), "View ads");
  assert.equal(metaAdsLabel({ metaAdsUrl: null, metaAds: "Yes" }), "Yes");
  assert.equal(metaAdsLabel({ metaAdsUrl: null, metaAds: null }), "");
});
