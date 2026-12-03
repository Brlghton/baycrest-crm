import assert from "node:assert/strict";
import test from "node:test";
import { mapRows, parseCsv, suggestMapping } from "./csv";

test("maps LinkedIn URL, website, and status without mixing them up", () => {
  const csv = [
    "Full Name,Law Firm,Email,Phone,LinkedIn URL,Website,Status,Role,Location",
    "Ada Lovelace,Lovelace Injury,ada@firm.example,514-555-0100,https://linkedin.com/in/ada,https://lovelace.example,Invite sent,Partner,Montreal",
    ",No Name Firm,skip@firm.example,,,,,,",
  ].join("\n");
  const { headers, rows } = parseCsv(csv);
  const mapping = suggestMapping(headers);
  assert.deepEqual(mapping, [
    "name",
    "firm",
    "email",
    "phone",
    "linkedin",
    "website",
    "status",
    "role",
    "location",
  ]);
  const mapped = mapRows(headers, rows, mapping);
  assert.equal(mapped.prospects.length, 1);
  assert.equal(mapped.prospects[0]?.linkedinUrl, "https://linkedin.com/in/ada");
  assert.equal(mapped.prospects[0]?.website, "https://lovelace.example");
  assert.equal(mapped.prospects[0]?.status, "Invite sent");
  assert.equal(mapped.skipped, 1);
});

test("list and source columns are mapped", () => {
  const csv = "Name,Firm,Email,List,Source\nAda Lovelace,Lovelace Injury,ada@firm.example,Email list,justia-test";
  const { headers, rows } = parseCsv(csv);
  const mapping = suggestMapping(headers);
  assert.deepEqual(mapping, ["name", "firm", "email", "list", "source"]);
  const mapped = mapRows(headers, rows, mapping);
  assert.equal(mapped.prospects[0]?.list, "Email list");
  assert.equal(mapped.prospects[0]?.source, "justia-test");
});
