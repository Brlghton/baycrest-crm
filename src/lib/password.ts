import { createHmac, timingSafeEqual } from "node:crypto";

export function secretsEqual(input: string, expected: string) {
  if (!expected) return false;
  const a = createHmac("sha256", "baycrest-compare").update(input).digest();
  const b = createHmac("sha256", "baycrest-compare").update(expected).digest();
  return timingSafeEqual(a, b);
}
