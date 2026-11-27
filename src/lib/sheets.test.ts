import assert from "node:assert/strict";
import test from "node:test";
import { toSheetCsvUrl } from "./sheets";

test("turns an edit link into a csv export", () => {
  const csv = toSheetCsvUrl(
    "https://docs.google.com/spreadsheets/d/abc123/edit?gid=42#gid=42",
  );
  assert.equal(
    csv,
    "https://docs.google.com/spreadsheets/d/abc123/export?format=csv&gid=42",
  );
});

test("keeps a published sheet on the pub endpoint", () => {
  const csv = toSheetCsvUrl("https://docs.google.com/spreadsheets/d/e/2PACX-abc/pubhtml");
  assert.equal(csv, "https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=csv");
});

test("refuses a non-google link", () => {
  assert.throws(() => toSheetCsvUrl("https://example.com/sheet.csv"), /docs.google.com/);
});
