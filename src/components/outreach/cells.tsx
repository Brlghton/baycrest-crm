"use client";

import { ChipSelect, type ChipOption } from "@/components/grid/chip";
import { OUTCOME_CHIP, statusChip } from "@/lib/colors";
import { OUTCOMES, OUTCOME_LABEL } from "@/lib/outcomes";
import type { Ops, Person, Status } from "./types";

export const OUTCOME_OPTIONS: ChipOption[] = OUTCOMES.map((value) => ({
  value,
  label: OUTCOME_LABEL[value],
  chip: OUTCOME_CHIP[value],
}));

export function statusOptions(statuses: Status[]): ChipOption[] {
  return statuses.map((status) => ({ value: status.id, label: status.label, chip: statusChip(status) }));
}

export function StatusCell({ person, options, ops }: { person: Person; options: ChipOption[]; ops: Ops }) {
  return (
    <ChipSelect
      ariaLabel={`Status for ${person.name || "person"}`}
      value={person.statusId}
      options={options}
      onChange={(value) => ops.setStatus(person.id, value)}
    />
  );
}

export function OutcomeCell({ person, ops }: { person: Person; ops: Ops }) {
  return (
    <ChipSelect
      ariaLabel={`Outcome for ${person.name || "person"}`}
      value={person.outcome ?? null}
      options={OUTCOME_OPTIONS}
      allowBlank
      onChange={(value) => ops.setOutcome(person.id, value)}
    />
  );
}

export function NameCell({ person, ops }: { person: Person; ops: Ops }) {
  return (
    <button
      type="button"
      onClick={() => ops.openPerson(person.id)}
      className="h-8 w-full truncate px-2 text-left text-sm font-bold text-black underline-offset-4 hover:underline"
    >
      {person.name || "Open"}
    </button>
  );
}
