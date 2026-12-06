"use client";

import { useState, useTransition } from "react";
import { setLinkedinInvite, setLinkedinStatus, setLoomMade, setOutcome, setOutreachType, setPrimaryChannel, setStep, updateProspectField } from "@/app/outreach/actions";
import { OUTREACH_TYPES, OUTREACH_TYPE_LABEL } from "@/lib/outreach-templates";
import {
  CHANNELS,
  CHANNEL_LABEL,
  LINKEDIN_STATUSES,
  LINKEDIN_STATUS_LABEL,
  nextAction,
  pathwayOf,
  labelForType,
  stepKeysFor,
  stepLabel,
} from "@/lib/cadence";
import { OUTCOMES, OUTCOME_LABEL, displayOutcome } from "@/lib/outcomes";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { listPeople } from "@/db/queries";
import { formatDay, formatWhen } from "@/lib/dates";
import { safeWebUrl } from "@/lib/links";
import { formatCompletion, formatWatchTime } from "@/lib/outreach-metrics";

type Person = Awaited<ReturnType<typeof listPeople>>[number];

const FIELDS = [
  { field: "name", label: "Name" },
  { field: "role", label: "Role" },
  { field: "firm", label: "Firm" },
  { field: "metaAds", label: "Meta ads" },
  { field: "metaAdsUrl", label: "Meta ads link (last 6 months)" },
  { field: "loomUrl", label: "Loom video" },
  { field: "callTime", label: "Call time" },
  { field: "location", label: "Location" },
  { field: "email", label: "Email" },
  { field: "phone", label: "Phone" },
  { field: "linkedinUrl", label: "LinkedIn" },
  { field: "website", label: "Website" },
] as const;

export function PersonDetail({
  person,
  today,
  zone,
  open,
  onOpenChange,
}: {
  person: Person;
  today: string;
  zone: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [, start] = useTransition();
  const next = nextAction(person, today, zone);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl" showCloseButton>
        <DialogHeader>
          <DialogTitle>{person.name || "Person"}</DialogTitle>
        </DialogHeader>

        <p className="text-sm text-ink/70">
          {person.listTag ?? "Original"}
          {person.loomSentAt ? ` · Loom sent ${formatWhen(person.loomSentAt, zone)}` : ""}
          {person.loomDraftAt ? " · Draft created" : ""}
          {person.source ? ` · Source: ${person.source}` : ""}
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor={`linkedin-status-${person.id}`}>LinkedIn status</Label>
            <select
              id={`linkedin-status-${person.id}`}
              className="h-12 rounded-xl border border-input bg-card px-3 text-base"
              defaultValue={person.linkedinStatus}
              onChange={(event) => start(() => setLinkedinStatus(person.id, event.target.value))}
            >
              {LINKEDIN_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {LINKEDIN_STATUS_LABEL[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`primary-${person.id}`}>Primary</Label>
            <select
              id={`primary-${person.id}`}
              className="h-12 rounded-xl border border-input bg-card px-3 text-base"
              defaultValue={person.primaryChannel ?? ""}
              onChange={(event) => start(() => setPrimaryChannel(person.id, event.target.value))}
            >
              <option value=""></option>
              {CHANNELS.map((value) => (
                <option key={value} value={value}>
                  {CHANNEL_LABEL[value]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-2">
          <Label htmlFor={`li-invite-${person.id}`}>LinkedIn invite (connected when the Loom was sent)</Label>
          <label className="flex h-12 items-center gap-3 rounded-xl border border-input bg-card px-3 text-base">
            <input
              id={`li-invite-${person.id}`}
              type="checkbox"
              className="size-4"
              defaultChecked={person.linkedinInvite}
              onChange={(event) => start(() => setLinkedinInvite(person.id, event.target.checked))}
            />
            <span>Connected on LinkedIn</span>
          </label>
        </div>

        <LoomMadeField key={person.id} personId={person.id} initial={Boolean(person.loomMade)} start={start} />
        <LoomViewStats person={person} zone={zone} />

        <div className="grid gap-2">
          <Label htmlFor={`step-${person.id}`}>Follow-up</Label>
          <select
            id={`step-${person.id}`}
            className="h-12 rounded-xl border border-input bg-card px-3 text-base"
            defaultValue={person.step ?? ""}
            onChange={(event) => start(() => setStep(person.id, event.target.value))}
          >
            <option value=""></option>
            {stepKeysFor(pathwayOf(person)).map((key) => (
              <option key={key} value={key}>
                {labelForType(stepLabel(key, pathwayOf(person)), person.outreachType)}
              </option>
            ))}
          </select>
          {next ? (
            <p className="text-sm text-ink/70">
              Next: <span className="font-semibold text-ink">{labelForType(next.label, person.outreachType)}</span>
              {": "}
              {next.state === "overdue" ? `overdue (was due ${formatDay(next.dueDate)})` : next.state === "due" ? "today" : formatDay(next.dueDate)}
            </p>
          ) : null}
        </div>

        <div className="grid gap-2">
          <Label htmlFor={`type-${person.id}`}>Interview or pitch</Label>
          <select
            id={`type-${person.id}`}
            className="h-12 rounded-xl border border-input bg-card px-3 text-base"
            defaultValue={person.outreachType ?? ""}
            onChange={(event) => start(async () => void (await setOutreachType(person.id, event.target.value)))}
          >
            <option value=""></option>
            {OUTREACH_TYPES.map((value) => (
              <option key={value} value={value}>
                {OUTREACH_TYPE_LABEL[value]}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-2">
          <Label htmlFor={`outcome-${person.id}`}>Outcome</Label>
          <select
            id={`outcome-${person.id}`}
            className="h-12 rounded-xl border border-input bg-card px-3 text-base"
            defaultValue={displayOutcome(person.outcome) ?? ""}
            onChange={(event) => start(async () => void (await setOutcome(person.id, event.target.value)))}
          >
            <option value=""></option>
            {OUTCOMES.map((value) => (
              <option key={value} value={value}>
                {OUTCOME_LABEL[value]}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((item) => {
            const value = (person[item.field] as string | null) ?? "";
            const href = item.field === "linkedinUrl" || item.field === "website" || item.field === "metaAds" || item.field === "metaAdsUrl" || item.field === "loomUrl" ? safeWebUrl(value) : null;
            return (
              <div key={item.field} className="grid gap-1.5">
                <Label htmlFor={`${item.field}-${person.id}`}>{item.label}</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id={`${item.field}-${person.id}`}
                    defaultValue={value}
                    className="flex-1"
                    onBlur={(event) => {
                      if (event.target.value !== value) {
                        start(() => updateProspectField(person.id, item.field, event.target.value));
                      }
                    }}
                  />
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-medium underline">
                      Open
                    </a>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={`notes-${person.id}`}>Notes</Label>
          <Textarea
            id={`notes-${person.id}`}
            defaultValue={person.notes}
            className="min-h-40"
            onBlur={(event) => {
              if (event.target.value !== person.notes) {
                start(() => updateProspectField(person.id, "notes", event.target.value));
              }
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function LoomMadeField({
  personId,
  initial,
  start,
}: {
  personId: string;
  initial: boolean;
  start: (action: () => void) => void;
}) {
  const [recorded, setRecorded] = useState(initial);
  const title = recorded ? "Loom recorded" : "No Loom recorded";
  return (
    <div className="grid gap-2">
      <Label htmlFor={`loom-made-${personId}`}>Loom Made</Label>
      <label className="flex h-12 items-center gap-3 rounded-xl border border-input bg-card px-3 text-base">
        <input
          id={`loom-made-${personId}`}
          type="checkbox"
          className="size-4"
          checked={recorded}
          title={title}
          onChange={(event) => {
            const on = event.target.checked;
            setRecorded(on);
            start(() => setLoomMade(personId, on));
          }}
        />
        <span>{title}</span>
      </label>
    </div>
  );
}

function LoomViewStats({ person, zone }: { person: Person; zone: string }) {
  const views = person.loomViews ?? 0;
  const completion = formatCompletion(person.loomWatchPercent ?? null);
  const watch = person.loomWatchSeconds != null ? formatWatchTime(person.loomWatchSeconds) : null;
  const lastViewed = person.loomLastViewedAt ? formatWhen(person.loomLastViewedAt, zone) : null;
  const synced = person.loomStatsSyncedAt ? formatWhen(person.loomStatsSyncedAt, zone) : null;
  return (
    <div className="grid gap-1 rounded-xl border border-input bg-card px-3 py-3 text-sm">
      <p className="text-xs font-semibold text-ink/60">Loom views</p>
      {views > 0 || completion ? (
        <p>
          {views} {views === 1 ? "view" : "views"}
          {completion ? ` · ${completion}` : ""}
          {watch ? ` · about ${watch}` : ""}
        </p>
      ) : (
        <p className="text-ink/60">No views recorded yet</p>
      )}
      {lastViewed ? <p className="text-xs text-ink/60">Last viewed {lastViewed}</p> : null}
      {synced ? <p className="text-xs text-ink/60">Last synced {synced}</p> : null}
    </div>
  );
}

