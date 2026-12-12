import assert from "node:assert/strict";
import test from "node:test";
import {
  appendNotes,
  bookingFacts,
  bookingNote,
  formatStartEastern,
  mergeBookingAnswers,
  normalizeEmail,
  normalizePhoneDigits,
  parseBookingPayload,
} from "./booked";

test("normalizes email case and whitespace", () => {
  assert.equal(normalizeEmail("  Ada@Firm.Example "), "ada@firm.example");
  assert.equal(normalizeEmail(""), null);
  assert.equal(normalizeEmail(null), null);
});

test("normalizes phone digits and strips a leading country 1", () => {
  assert.equal(normalizePhoneDigits("(825) 945-1201"), "8259451201");
  assert.equal(normalizePhoneDigits("+1 825-945-1201"), "8259451201");
  assert.equal(normalizePhoneDigits("18259451201"), "8259451201");
  assert.equal(normalizePhoneDigits("n/a"), null);
});

test("parses a Calendly-style booking payload", () => {
  const payload = parseBookingPayload({
    name: "Ada Lovelace",
    email: "ada@firm.example",
    phone: "+1 514-555-0100",
    firm: "Lovelace Injury",
    start_time: "2026-11-21T16:00:00.000Z",
    event_name: "Strategy Call",
    calendly_invitee_uri: "https://api.calendly.com/scheduled_events/abc/invitees/xyz",
  });
  assert.ok(payload);
  assert.equal(payload.name, "Ada Lovelace");
  assert.equal(payload.firm, "Lovelace Injury");
  assert.equal(payload.eventName, "Strategy Call");
  assert.equal(payload.startRaw, "2026-11-21T16:00:00.000Z");
});

test("reads start time and event name from a nested event object", () => {
  const payload = parseBookingPayload({
    email: "ada@firm.example",
    event: { start_time: "2026-11-21T16:00:00.000Z", name: "Strategy Call" },
  });
  assert.ok(payload);
  assert.equal(payload.startRaw, "2026-11-21T16:00:00.000Z");
  assert.equal(payload.eventName, "Strategy Call");
});

test("rejects a non-object payload", () => {
  assert.equal(parseBookingPayload(null), null);
  assert.equal(parseBookingPayload("nope"), null);
});

test("formats start time in Eastern", () => {
  // 4:00 PM UTC on Nov 21 2026 is 11:00 AM Eastern (EST, UTC-5)
  assert.equal(
    formatStartEastern("2026-11-21T16:00:00.000Z"),
    "Sat, Nov 21, 2026, 11:00 AM Eastern",
  );
});

test("builds and appends a booking note", () => {
  const payload = parseBookingPayload({
    email: "ada@firm.example",
    start_time: "2026-11-21T16:00:00.000Z",
    event_name: "Strategy Call",
    calendly_invitee_uri: "https://calendly.com/invitee/xyz",
  });
  assert.ok(payload);
  const note = bookingNote(payload, formatStartEastern(payload.startRaw));
  assert.match(note, /^Booked intro call/);
  assert.doesNotMatch(note, /consultation/i);
  assert.match(note, /11:00 AM Eastern/);
  assert.match(note, /Event: Strategy Call/);
  assert.match(note, /Calendly: https:\/\/calendly.com\/invitee\/xyz/);
  assert.equal(appendNotes("Called her", note).startsWith("Called her\n\nBooked intro call"), true);
  assert.equal(appendNotes("", note), note);
});

test("merges booking fields into form answers without dropping existing ones", () => {
  const payload = parseBookingPayload({
    email: "ada@firm.example",
    start_time: "2026-11-21T16:00:00.000Z",
    event_name: "Strategy Call",
    calendly_invitee_uri: "https://calendly.com/invitee/xyz",
  });
  assert.ok(payload);
  const merged = mergeBookingAnswers({ Role: "Owner" }, payload, formatStartEastern(payload.startRaw));
  assert.equal(merged.Role, "Owner");
  assert.equal(merged.booked, true);
  assert.equal(merged.booked_event, "Strategy Call");
  assert.equal(merged.booked_start_iso, "2026-11-21T16:00:00.000Z");
  assert.equal(merged.calendly_invitee_uri, "https://calendly.com/invitee/xyz");
});

test("booking facts for the contracts list come from the row and form answers", () => {
  const facts = bookingFacts({
    phone: " 514-555-0100 ",
    status: "booked",
    formAnswers: {
      booked: true,
      booked_start: "Sat, Nov 21, 2026, 11:00 AM Eastern",
      booked_start_iso: "2026-11-21T16:00:00.000Z",
      booked_event: "Intro Call",
    },
  });
  assert.equal(facts.booked, true);
  assert.equal(facts.phone, "514-555-0100");
  assert.equal(facts.bookedStart, "Sat, Nov 21, 2026, 11:00 AM Eastern");
  assert.equal(facts.bookedEvent, "Intro Call");

  assert.deepEqual(bookingFacts({ phone: "514-555-0100", status: "new", formAnswers: {} }), {
    phone: "",
    bookedStart: "",
    bookedEvent: "",
    booked: false,
  });
  assert.equal(
    bookingFacts({
      phone: "514-555-0100",
      status: "contacted",
      formAnswers: { booked_event: "Intro Call" },
    }).phone,
    "514-555-0100",
  );
});
