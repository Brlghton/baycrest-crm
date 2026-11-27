"use client";

import { useTransition } from "react";
import { setOutcome, setOutreachStatus, updateProspectField } from "@/app/outreach/actions";
import { nextAction } from "@/lib/cadence";
import { OUTCOMES, OUTCOME_LABEL } from "@/lib/outcomes";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { listPeople, listStatuses } from "@/db/queries";
import { formatDay } from "@/lib/dates";
import { safeWebUrl } from "@/lib/links";

type Person = Awaited<ReturnType<typeof listPeople>>[number];
type Status = Awaited<ReturnType<typeof listStatuses>>[number];

const FIELDS = [
  { field: "name", label: "Name" },
  { field: "role", label: "Role" },
  { field: "firm", label: "Firm" },
  { field: "metaAds", label: "Meta ads" },
  { field: "location", label: "Location" },
  { field: "email", label: "Email" },
  { field: "phone", label: "Phone" },
  { field: "linkedinUrl", label: "LinkedIn" },
  { field: "website", label: "Website" },
] as const;

export function PersonDetail({
  person,
  statuses,
  today,
  zone,
  open,
  onOpenChange,
}: {
  person: Person;
  statuses: Status[];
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

        <div className="grid gap-2">
          <Label htmlFor={`status-${person.id}`}>Status</Label>
          <select
            id={`status-${person.id}`}
            className="h-12 rounded-xl border border-input bg-card px-3 text-base"
            defaultValue={person.statusId}
            onChange={(event) => start(() => setOutreachStatus(person.id, event.target.value))}
          >
            {statuses.map((status) => (
              <option key={status.id} value={status.id}>
                {status.label}
              </option>
            ))}
          </select>
          {next ? (
            <p className="text-sm text-ink/70">
              Next: <span className="font-semibold text-ink">{next.label}</span>
              {" · "}
              {next.state === "overdue" ? `overdue (was due ${formatDay(next.dueDate)})` : next.state === "due" ? "today" : formatDay(next.dueDate)}
            </p>
          ) : null}
        </div>

        <div className="grid gap-2">
          <Label htmlFor={`outcome-${person.id}`}>Outcome</Label>
          <select
            id={`outcome-${person.id}`}
            className="h-12 rounded-xl border border-input bg-card px-3 text-base"
            defaultValue={person.outcome ?? ""}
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
            const href = item.field === "linkedinUrl" || item.field === "website" || item.field === "metaAds" ? safeWebUrl(value) : null;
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
