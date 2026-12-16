import assert from "node:assert/strict";
import test from "node:test";
import { liFollowUpsDue,
  DEFAULT_FLOW_TEMPLATES,
  todayBatch,
  NOTE_LIMIT,
  compareOutreachRows,
  countByDay,
  emailPressed,
  flowSnapshot,
  gmailComposeHref,
  liPressed,
  matchesEmailFilter,
  matchesLiFilter,
  mergeTemplate,
  sanitizeTemplates,
  weekMonday,
} from "./flow";

const zone = "America/Toronto";
const today = "2026-12-09";

test("week starts Monday and Sunday stays in that week", () => {
  assert.equal(weekMonday("2026-12-09"), "2026-12-07");
  assert.equal(weekMonday("2026-12-13"), "2026-12-07");
  assert.equal(weekMonday("2026-12-07"), "2026-12-07");
});

test("daily counts use the app time zone and the weekday strip is Mon through Fri", () => {
  const progress = countByDay(
    ["2026-12-09T04:00:00Z", "2026-12-09T15:00:00Z", "2026-12-12T18:00:00Z", "2026-12-07T15:00:00Z"],
    today,
    zone,
  );
  assert.deepEqual(
    progress.days.map((day) => [day.label, day.count]),
    [
      ["Mon", 1],
      ["Tue", 1],
      ["Wed", 1],
      ["Thu", 0],
      ["Fri", 0],
    ],
  );
  // 04:00Z is still Tuesday evening in Toronto, so Wednesday today is 1, not 2.
  assert.equal(progress.todayCount, 1);
  // Saturday still counts toward the week total.
  assert.equal(progress.weekCount, 4);
});

test("snapshot counts connects, asks, sends, unique replies, and bookings", () => {
  const snap = flowSnapshot(
    [
      { liConnectSentAt: "2026-12-09T15:00:00Z", liAcceptedAt: "2026-12-09T16:00:00Z", liInterviewAskedAt: "2026-12-09T17:00:00Z" },
      { liConnectSentAt: "2026-12-08T15:00:00Z", liRepliedAt: "2026-12-09T15:00:00Z", emailRepliedAt: "2026-12-09T18:00:00Z", liBookedAt: "2026-12-09T19:00:00Z" },
      { emailSentAt: "2026-12-09T15:00:00Z", emailBookedAt: "2026-12-09T20:00:00Z" },
    ],
    today,
    zone,
    { signed: 2, inProgress: 1, drafts: 4 },
  );
  assert.equal(snap.connects.todayCount, 1);
  assert.equal(snap.connects.weekCount, 2);
  assert.equal(snap.accepted, 1);
  assert.equal(snap.asks, 1);
  assert.equal(snap.emailSent, 1);
  assert.equal(snap.emails.todayCount, 1);
  assert.equal(snap.replies, 1);
  assert.equal(snap.booked, 2);
  assert.equal(snap.deals.signed, 2);
});

test("gmail compose link is prefilled for the Baycrest account", () => {
  const href = gmailComposeHref("ada@firm.example", "Quick question for Smith Law", "Hi Ada,\n\nHello");
  assert.ok(href.startsWith("https://mail.google.com/mail/?"));
  const params = new URL(href).searchParams;
  assert.equal(params.get("view"), "cm");
  assert.equal(params.get("fs"), "1");
  assert.equal(params.get("authuser"), "brighton@baycrestgrowth.com");
  assert.equal(params.get("to"), "ada@firm.example");
  assert.equal(params.get("su"), "Quick question for Smith Law");
  assert.match(params.get("body") ?? "", /Hi Ada/);
});

test("merge fills first name and firm and the connection note stays short", () => {
  const note = mergeTemplate(DEFAULT_FLOW_TEMPLATES.liNote, { name: "Dana Smith", firm: "Smith Law" });
  assert.match(note, /Hi Dana,/);
  assert.ok(!note.includes("{"));
  assert.ok(note.length <= NOTE_LIMIT);
  assert.ok(DEFAULT_FLOW_TEMPLATES.liNote.length <= NOTE_LIMIT);
  const mail = mergeTemplate(DEFAULT_FLOW_TEMPLATES.emailBody, { name: "", firm: "" });
  assert.match(mail, /Hi there,/);
  assert.match(mail, /your firm|intake and leads/);
});

test("workflow copy stays plain", () => {
  for (const text of Object.values(DEFAULT_FLOW_TEMPLATES)) {
    assert.ok(!/[-\u2013\u2014]/.test(text), text);
    assert.ok(!/consultation/i.test(text), text);
    assert.ok(!/bumping this up|circling back|bringing this up|just checking in|touching base/i.test(text), text);
    assert.ok(!/qualified leads|I help|our offer/i.test(text), text);
  }
});

test("saved templates fall back when blank and clip the note", () => {
  const saved = sanitizeTemplates({ liNote: `  ${"a".repeat(250)}  `, liDm: "   ", emailSubject: "Hello {firm}" });
  assert.equal(saved.liNote.length, NOTE_LIMIT);
  assert.equal(saved.liDm, DEFAULT_FLOW_TEMPLATES.liDm);
  assert.equal(saved.emailSubject, "Hello {firm}");
  assert.equal(saved.emailBody, DEFAULT_FLOW_TEMPLATES.emailBody);
});

test("filters and status buttons follow the workflow", () => {
  assert.equal(matchesLiFilter(null, "queue"), true);
  assert.equal(matchesLiFilter("connect_sent", "queue"), false);
  assert.equal(matchesLiFilter("accepted", "follow"), true);
  assert.equal(matchesLiFilter("skipped", "done"), true);
  assert.equal(matchesEmailFilter({ email: "a@b.com", emailFlow: null }, "queue"), true);
  assert.equal(matchesEmailFilter({ email: "", emailFlow: null }, "needs_email"), true);
  assert.equal(matchesEmailFilter({ email: "a@b.com", emailFlow: "sent" }, "queue"), false);
  assert.equal(liPressed("connect_sent", true, "connect_note"), true);
  assert.equal(liPressed("connect_sent", false, "connect_note"), false);
  assert.equal(liPressed("connect_sent", false, "connect_plain"), true);
  assert.equal(emailPressed("replied", "replied"), true);
  assert.equal(emailPressed("not_interested", "not_interested"), true);
});

test("queue puts blank names first, then people who can be contacted, then owners", () => {
  const rows = [
    { name: "Cara", role: "Associate", linkedinUrl: null, email: null },
    { name: "Ada", role: "Owner", linkedinUrl: "https://www.linkedin.com/in/ada", email: "ada@firm.example" },
    { name: "", role: null, linkedinUrl: null, email: null },
    { name: "Bea", role: "Partner", linkedinUrl: null, email: "bea@firm.example" },
  ];
  const linkedin = [...rows].sort((a, b) => compareOutreachRows(a, b, "linkedin")).map((row) => row.name);
  assert.deepEqual(linkedin, ["", "Ada", "Bea", "Cara"]);
  const email = [...rows].sort((a, b) => compareOutreachRows(a, b, "email")).map((row) => row.name);
  assert.deepEqual(email, ["", "Ada", "Bea", "Cara"]);
});

test("today's batch is 20 untouched people plus anyone sent today, and nobody gets both channels", () => {
  const base = {
    role: null, email: "a@firm.example", linkedinUrl: "https://www.linkedin.com/in/a", listTag: null, notes: "", linkedinStatus: "not_connected",
    step: null, outcome: null, loomSentAt: null, loomDraftAt: null, liFlow: null, liConnectSentAt: null, emailFlow: null, emailSentAt: null,
  };
  const people = Array.from({ length: 30 }, (_, i) => ({ ...base, name: `P${String(i).padStart(2, "0")}` }));
  const thursday = "2026-12-17";
  assert.equal(todayBatch(people, "linkedin", thursday, "America/Toronto").length, 20);
  assert.equal(todayBatch(people, "email", thursday, "America/Toronto").length, 20);
  assert.equal(todayBatch(people, "linkedin", "2026-12-19", "America/Toronto").length, 0);
  const invited = { ...base, name: "Sent", liFlow: "connect_sent", liConnectSentAt: "2026-12-17T15:00:00Z" };
  const linkedin = todayBatch([...people, invited], "linkedin", thursday, "America/Toronto");
  assert.equal(linkedin.length, 20);
  assert.ok(linkedin.some((p) => p.name === "Sent"));
  assert.ok(!todayBatch([invited], "email", thursday, "America/Toronto").length);
});

test("saved copies of retired wording show the current default", () => {
  const saved = sanitizeTemplates({ emailSubject: "15 minutes on how {firm} gets cases" });
  assert.equal(saved.emailSubject, DEFAULT_FLOW_TEMPLATES.emailSubject);
});

test("LinkedIn follow up is due two days after the message, once, with no reply", () => {
  const base = { liFlow: "interview_asked", liInterviewAskedAt: "2026-12-14T20:00:00Z", liFollowedUpAt: null };
  const due = (change: object) => liFollowUpsDue([{ ...base, ...change }], "2026-12-16", "America/Toronto").length;
  assert.equal(due({}), 1);
  assert.equal(due({ liInterviewAskedAt: "2026-12-15T14:00:00Z" }), 0);
  assert.equal(due({ liFlow: "replied" }), 0);
  assert.equal(due({ liFollowedUpAt: "2026-12-16T14:00:00Z" }), 0);
});
