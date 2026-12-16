import assert from "node:assert/strict";
import test from "node:test";
import { replyState, summarizeThread } from "./reply-thread";

const msg = (from: string, at: number, extra: { labels?: string[]; subject?: string } = {}) => ({
  id: String(at),
  threadId: "t",
  labelIds: extra.labels ?? [],
  internalDate: at,
  headers: { from, subject: extra.subject ?? "Re: hello" },
});

test("latest message on each side, ignoring drafts, bounces and out of office", () => {
  const { theirs, mine } = summarizeThread(
    [
      msg("brighton@baycrestgrowth.com", 100, { labels: ["SENT"] }),
      msg("Owner <owner@firm.com>", 200),
      msg("brighton@baycrestgrowth.com", 300, { labels: ["SENT"] }),
      msg("brighton@baycrestgrowth.com", 400, { labels: ["DRAFT"] }),
      msg("owner@firm.com", 500, { subject: "Automatic reply: hello" }),
      msg("Mail Delivery <mailer-daemon@googlemail.com>", 600),
    ],
    100,
  );
  assert.equal(theirs?.internalDate, 200);
  assert.equal(mine?.internalDate, 300);
});

test("new until answered", () => {
  const person = { emailFlow: "replied", emailTheirLastAt: new Date(200), emailMyLastAt: new Date(100) };
  assert.equal(replyState(person), "new");
  assert.equal(replyState({ ...person, emailMyLastAt: new Date(300) }), "responded");
  assert.equal(replyState({ ...person, emailFlow: "not_interested" }), null);
});
