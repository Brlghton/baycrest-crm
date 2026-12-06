"use client";

import { ChipPill, ChipSelect, type ChipOption } from "@/components/grid/chip";
import {
  CHANNELS,
  CHANNEL_LABEL,
  LINKEDIN_STATUSES,
  LINKEDIN_STATUS_LABEL,
  PATHWAYS,
  PLANS,
  STEP_KEYS,
  isChannel,
  isLinkedinStatus,
  labelForType,
  pathwayOf,
  sequenceIndex,
  stepKeysFor,
  stepLabel,
  type Pathway,
} from "@/lib/cadence";
import { CHIP, LINKEDIN_CHIP, OUTCOME_CHIP, PRIMARY_CHIP, stepChipFor } from "@/lib/colors";
import { OUTREACH_TYPE_LABEL, isOutreachType } from "@/lib/outreach-templates";
import { OUTCOMES, OUTCOME_LABEL, displayOutcome } from "@/lib/outcomes";
import type { Ops, Person } from "./types";

/** Small Interview / Pitch label. */
export function TypeTag({ type }: { type: string | null | undefined }) {
  if (!isOutreachType(type)) return <span className="block px-2" />;
  return (
    <span className="flex h-8 items-center px-1.5">
      <ChipPill label={OUTREACH_TYPE_LABEL[type]} chip={type === "interview" ? CHIP.purple : CHIP.amber} />
    </span>
  );
}

export function typeText(type: string | null | undefined) {
  return isOutreachType(type) ? OUTREACH_TYPE_LABEL[type] : "";
}

export const OUTCOME_OPTIONS: ChipOption[] = OUTCOMES.map((value) => ({
  value,
  label: OUTCOME_LABEL[value],
  chip: OUTCOME_CHIP[value],
}));

export const LINKEDIN_OPTIONS: ChipOption[] = LINKEDIN_STATUSES.map((value) => ({
  value,
  label: LINKEDIN_STATUS_LABEL[value],
  chip: LINKEDIN_CHIP[value],
}));

export const PRIMARY_OPTIONS: ChipOption[] = CHANNELS.map((value) => ({
  value,
  label: CHANNEL_LABEL[value],
  chip: PRIMARY_CHIP[value],
}));

const STEP_OPTIONS = Object.fromEntries(
  PATHWAYS.map((pathway) => [
    pathway,
    stepKeysFor(pathway).map((key) => ({ value: key, label: stepLabel(key, pathway), chip: stepChipFor(key, PLANS[pathway].find((s) => s.key === key)?.channel) })),
  ]),
) as Record<Pathway, ChipOption[]>;

type PathwayPerson = Pick<Person, "primaryChannel" | "linkedinStatus" | "email" | "linkedinUrl">;

/** Follow-up steps as this person's pathway names them. */
export function stepOptions(person: PathwayPerson & { outreachType?: string | null }) {
  const options = STEP_OPTIONS[pathwayOf(person)];
  return person.outreachType === "interview" ? options.map((o) => ({ ...o, label: labelForType(o.label, "interview") })) : options;
}

/** Every Follow-up label, in sequence order, for the column filter. */
export const STEP_FILTER_LABELS = [
  ...new Set(
    STEP_KEYS.flatMap((key) =>
      PATHWAYS.filter((p) => stepKeysFor(p).includes(key)).flatMap((p) => [stepLabel(key, p), labelForType(stepLabel(key, p), "interview")]),
    ),
  ),
];

export function linkedinLabel(p: Pick<Person, "linkedinStatus">) {
  return isLinkedinStatus(p.linkedinStatus) ? LINKEDIN_STATUS_LABEL[p.linkedinStatus] : "";
}

export function primaryLabel(p: Pick<Person, "primaryChannel">) {
  return isChannel(p.primaryChannel) ? CHANNEL_LABEL[p.primaryChannel] : "";
}

export function stepText(p: Pick<Person, "step"> & PathwayPerson & { outreachType?: string | null }) {
  return labelForType(stepLabel(p.step, pathwayOf(p)), p.outreachType);
}

/** Sort order for the Follow-up column: blank first, then the sequence, Dead lead last. */
export function stepOrder(p: Pick<Person, "step">) {
  if (!p.step) return -1;
  const index = sequenceIndex(p.step);
  return index >= 0 ? index : 99;
}

export function LinkedinCell({ person, ops }: { person: Person; ops: Ops }) {
  return (
    <ChipSelect
      ariaLabel={`LinkedIn status for ${person.name || "person"}`}
      value={person.linkedinStatus}
      options={LINKEDIN_OPTIONS}
      onChange={(value) => ops.setLinkedin(person.id, value)}
    />
  );
}

export function PrimaryCell({ person, ops }: { person: Person; ops: Ops }) {
  return (
    <ChipSelect
      ariaLabel={`Primary method for ${person.name || "person"}`}
      value={person.primaryChannel ?? null}
      options={PRIMARY_OPTIONS}
      allowBlank
      onChange={(value) => ops.setPrimary(person.id, value)}
    />
  );
}

export function LoomMadeCell({ person, ops }: { person: Person; ops: Ops }) {
  const recorded = Boolean(person.loomMade);
  const title = recorded ? "Loom recorded" : "No Loom recorded";
  return (
    <label className="flex h-8 w-full items-center justify-center">
      <input
        type="checkbox"
        className="size-4"
        checked={recorded}
        title={title}
        aria-label={`Loom Made for ${person.name || "person"}: ${title}`}
        onChange={(event) => ops.setLoomMade(person.id, event.target.checked)}
      />
    </label>
  );
}

export function StepCell({ person, ops }: { person: Person; ops: Ops }) {
  return (
    <ChipSelect
      ariaLabel={`Follow-up step for ${person.name || "person"}`}
      value={person.step ?? null}
      options={stepOptions(person)}
      allowBlank
      onChange={(value) => ops.setStep(person.id, value)}
    />
  );
}

export function OutcomeCell({ person, ops }: { person: Person; ops: Ops }) {
  return (
    <ChipSelect
      ariaLabel={`Outcome for ${person.name || "person"}`}
      value={displayOutcome(person.outcome)}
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
