import type { listPeople, listStatuses, listTouchEvents } from "@/db/queries";
import type { SequenceKey } from "@/lib/cadence";

export type Person = Awaited<ReturnType<typeof listPeople>>[number];
export type Status = Awaited<ReturnType<typeof listStatuses>>[number];
export type TouchEventRow = Awaited<ReturnType<typeof listTouchEvents>>[number];

export type Ops = {
  editField: (id: string, field: string, value: string) => void;
  setStatus: (id: string, statusId: string) => void;
  setOutcome: (id: string, outcome: string) => void;
  /** Today's Done: move to the Status of the step that was due. */
  completeStep: (id: string, step: SequenceKey) => void;
  openPerson: (id: string) => void;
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
