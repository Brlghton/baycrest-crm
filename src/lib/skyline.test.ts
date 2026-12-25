import { test } from "node:test";
import assert from "node:assert/strict";
import { parseReply } from "./skyline";

const example = {
  event: "positive_reply", event_id: "msg-1", Email: "Alex@EXAMPLE.com",
  "First Name": "Alex", "Last Name": "River", "Company Name": "Example LLP",
  "Full Reply": "Yes, send it.", "Action Plan Link": "https://example.com/plan",
  Status: "Interested", "In Database?": false,
};

test("maps sheet headers, keeps metadata separate and skips SMS", () => {
  const lead = parseReply(example);
  assert.ok(lead);
  assert.equal(lead.email, "alex@example.com");
  assert.equal(lead.name, "Alex River");
  assert.equal(lead.firm, "Example LLP");
  assert.equal(lead.caseDetails, example["Full Reply"]);
  assert.equal(lead.formAnswers["Skyline · In Database?"], "false");
  assert.equal(lead.formAnswers["Skyline · Action Plan Link"], example["Action Plan Link"]);
  assert.equal(lead.smsState, "skipped");
  assert.ok(!("status" in lead));
});

test("retries reuse the row, distinct messages do not", () => {
  const id = parseReply(example)?.id;
  assert.equal(parseReply({...example, Notes: "retry"})?.id, id);
  assert.notEqual(parseReply({...example, event_id: "msg-2"})?.id, id);
});

test("rejects unrelated or incomplete events", () => {
  for (const change of [{event: "negative_reply"}, {event_id: ""}, {Email: "bad"}, {"Full Reply": ""}])
    assert.equal(parseReply({...example, ...change}), null);
});
