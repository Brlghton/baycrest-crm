/** Notes that start with "Rejected:" mark a LinkedIn list row that failed verification (wrong person, not a decision maker, or no PI practice). It stays in People but drops out of the queue. */
export function isRejected(p: { notes?: string | null }) {
  return /^\s*rejected:/i.test(p.notes ?? "");
}

/** Notes that start with "UNSURE:" mark a row that could not be fully verified. It stays in the queue with a label. */
export function isUnsure(p: { notes?: string | null }) {
  return /^\s*unsure:/i.test(p.notes ?? "");
}
