import type { listPeople, listTouchEvents } from "@/db/queries";
import type { StepKey } from "@/lib/cadence";

export type Person = Awaited<ReturnType<typeof listPeople>>[number];
export type TouchEventRow = Awaited<ReturnType<typeof listTouchEvents>>[number];

export type Ops = {
  editField: (id: string, field: string, value: string) => void;
  /** LinkedIn status: not_connected / invite_sent / connected. */
  setLinkedin: (id: string, value: string) => void;
  /** Primary method: linkedin / email ("" clears). */
  setPrimary: (id: string, value: string) => void;
  /** Tracking only: whether a Loom was recorded. */
  setLoomMade: (id: string, value: boolean) => void;
  /** Email queue: he also connected with them on LinkedIn when sending the Loom. */
  setLinkedinInvite: (id: string, value: boolean) => void;
  /** Follow-up step ("" clears). */
  setStep: (id: string, value: string) => void;
  setOutcome: (id: string, outcome: string) => void;
  /** Today's Done: move to the Follow-up step that was due. */
  completeStep: (id: string, step: StepKey) => void;
  openPerson: (id: string) => void;
  /** Interview or Pitch ("" clears). */
  setOutreachType: (id: string, value: string) => void;
};

export function shortDate(value: Date | string | null | undefined) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/Toronto" }).format(date);
}

export function timeOf(value: Date | string | null | undefined) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.getTime();
}
