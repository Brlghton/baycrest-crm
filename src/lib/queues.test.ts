import assert from "node:assert/strict";
import test from "node:test";
import { batchNeed, isEmailQueue, isLinkedinQueue, isOriginalProspect, metaAdsHref, metaAdsLabel, needsLoomNow, pickBatch, sortEmailQueue } from "./queues";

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

test("Email Queue sorts Meta ads first, then originals, then name", () => {
  const rows = [
    { name: "Zoe List", listTag: "Email list", metaAdsUrl: null, metaAds: null },
    { name: "Amy List Ads", listTag: "Email list", metaAdsUrl: ads, metaAds: null },
    { name: "Zoe Original", listTag: null, metaAdsUrl: null, metaAds: null },
    { name: "Amy Original Ads", listTag: null, metaAds: "Yes", metaAdsUrl: null },
    { name: "Bob List Ads", listTag: "Email list", metaAdsUrl: null, metaAds: ads },
    { name: "Amy Original", listTag: null, metaAdsUrl: "", metaAds: "" },
  ];
  assert.deepEqual(
    sortEmailQueue(rows).map((p) => p.name),
    ["Amy Original Ads", "Amy List Ads", "Bob List Ads", "Amy Original", "Zoe Original", "Zoe List"],
  );
});

test("pickBatch alternates tags down the queue so both get firms with ads", () => {
  const pool = Array.from({ length: 10 }, (_, i) => ({ id: i, loomUrl: null as string | null }));
  const { pitch, interview } = pickBatch(pool, { pitch: 2, interview: 5 });
  assert.deepEqual(pitch.map((p) => p.id), [0, 2]);
  assert.deepEqual(interview.map((p) => p.id), [1, 3, 4, 5, 6]);
});

test("pickBatch keeps people with a Loom link on pitch and respects zero sizes", () => {
  const pool = [{ id: 0, loomUrl: null }, { id: 1, loomUrl: "https://loom.com/x" }, { id: 2, loomUrl: null }];
  const res = pickBatch(pool, { pitch: 1, interview: 5 });
  assert.deepEqual(res.pitch.map((p) => p.id), [1]);
  assert.deepEqual(res.interview.map((p) => p.id), [0, 2]);
  assert.equal(pickBatch(pool, { pitch: 0, interview: 0 }).interview.length, 0);
});

test("batchNeed counts people already tagged and waiting", () => {
  const queue = [{ outreachType: "pitch" }, { outreachType: "interview" }, { outreachType: null }];
  assert.deepEqual(batchNeed(queue, { pitch: 10, interview: 30 }), { pitch: 9, interview: 29 });
  assert.deepEqual(batchNeed([{ outreachType: "pitch" }, { outreachType: "pitch" }], { pitch: 1, interview: 0 }), { pitch: 0, interview: 0 });
});
