import assert from "node:assert/strict";
import test from "node:test";
import { domainOf, linkedinKey } from "./dedupe";

test("domainOf reads websites and emails and ignores free mail", () => {
  assert.equal(domainOf("https://www.Example-Law.com/about"), "example-law.com");
  assert.equal(domainOf("jane@firm.example"), "firm.example");
  assert.equal(domainOf("jane@gmail.com"), "");
  assert.equal(domainOf(""), "");
});

test("linkedinKey matches the same profile pasted different ways", () => {
  assert.equal(linkedinKey("https://www.linkedin.com/in/Jane-Doe-123/"), "jane-doe-123");
  assert.equal(linkedinKey("linkedin.com/in/jane-doe-123?trk=x"), "jane-doe-123");
});

import { listTagFromImport } from "./cadence";
test("listTagFromImport accepts loose spellings", () => {
  assert.equal(listTagFromImport("email"), "Email list");
  assert.equal(listTagFromImport(" LinkedIn List"), "LinkedIn list");
  assert.equal(listTagFromImport("other"), null);
  assert.equal(listTagFromImport(""), null);
});
