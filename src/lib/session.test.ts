import assert from "node:assert/strict";
import test from "node:test";
import { SESSION_MAX_AGE_SECONDS, createSessionToken, verifySessionToken } from "./session";
import { secretsEqual } from "./password";

test("a signed cookie verifies until it expires", async () => {
  process.env.SESSION_SECRET = "test-secret";
  const now = Date.parse("2026-04-01T12:00:00Z");
  const token = await createSessionToken("test-secret", now);
  assert.equal(await verifySessionToken(token, now + 1000), true);
  assert.equal(
    await verifySessionToken(token, now + (SESSION_MAX_AGE_SECONDS + 5) * 1000),
    false,
  );
});

test("a tampered cookie is rejected", async () => {
  process.env.SESSION_SECRET = "test-secret";
  const token = await createSessionToken("test-secret", Date.now());
  const flipped = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;
  assert.equal(await verifySessionToken(flipped), false);
});

test("password comparison does not treat an empty secret as a match", () => {
  assert.equal(secretsEqual("baycrest", "baycrest"), true);
  assert.equal(secretsEqual("baycrest", "other"), false);
  assert.equal(secretsEqual("", ""), false);
});
