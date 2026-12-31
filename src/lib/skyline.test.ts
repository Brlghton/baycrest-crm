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

test("preserves the campaign alert and separates phone sources", () => {
  const details = {
    Title: "Managing Partner", City: "Atlanta", State: "GA", Website: "example.com",
    "Practice Areas": "Personal injury", Attorneys: 13, "About the Firm": "Injury firm",
    Wants: "Asked About Cost", Campaign: "Test", "Sender Account": "sender@example.com",
    "Next Step": "First contact", "Reply Time": "2026-12-23T11:50:00-05:00",
    "Email Step": 1, Subject: "A plan", "Initial Email": "Hi Alex,\nWant a plan?",
    "Phone Source": "Signature", "Firm Phone": "4045550101", "Firm Phone Source": "List",
  };
  const lead = parseReply({...example, ...details, Phone: "4045550102"});
  assert.equal(lead?.phone, "4045550102");
  for (const [k,v] of Object.entries(details)) assert.equal(lead?.formAnswers["Skyline · " + k], String(v));
  assert.equal(parseReply({...example, ...details})?.phone, details["Firm Phone"]);
});
