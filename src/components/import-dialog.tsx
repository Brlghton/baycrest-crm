"use client";

import { useMemo, useState, useTransition } from "react";
import { importColdCallLeads } from "@/app/cold-calls/actions";
import { importProspects, loadSheetCsv } from "@/app/outreach/actions";
import { selectClass } from "@/components/panel";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IMPORT_FIELD_LABEL, IMPORT_FIELDS, mapRows, parseCsv, suggestMapping, type ImportField } from "@/lib/csv";
import { cn } from "@/lib/utils";

const OPTIONS: { value: ImportField; label: string }[] = [
  { value: "skip", label: IMPORT_FIELD_LABEL.skip },
  ...IMPORT_FIELDS.map((field) => ({ value: field, label: IMPORT_FIELD_LABEL[field] })),
];

/** Import a CSV or Google Sheet into Outreach People (default) or the Cold Calls lead list. */
export function ImportDialog({ target = "outreach" }: { target?: "outreach" | "coldCalls" }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [csv, setCsv] = useState("");
  const [mapping, setMapping] = useState<ImportField[]>([]);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [pending, startTransition] = useTransition();

  const parsed = useMemo(() => (csv ? parseCsv(csv) : { headers: [], rows: [] }), [csv]);
  const preview = useMemo(
    () => (parsed.headers.length ? mapRows(parsed.headers, parsed.rows.slice(0, 3), mapping) : null),
    [parsed, mapping],
  );

  function applyCsv(text: string) {
    const next = parseCsv(text);
    setCsv(text);
    setMapping(suggestMapping(next.headers));
    setResult("");
    setError(next.headers.length ? "" : "No rows found in that file.");
  }

  function loadUrl() {
    setError("");
    setResult("");
    startTransition(async () => {
      const loaded = await loadSheetCsv(url);
      if (!loaded.ok) {
        setError(loaded.error);
        return;
      }
      applyCsv(loaded.csv);
    });
  }

  function skippedText(r: { email: number; linkedin: number; name: number; domain: number; noName: number; overLimit: number }) {
    const parts = [
      r.email ? `${r.email} same email` : "",
      r.linkedin ? `${r.linkedin} same LinkedIn` : "",
      r.name ? `${r.name} same name and firm` : "",
      r.domain ? `${r.domain} same firm website` : "",
      r.noName ? `${r.noName} no name` : "",
      r.overLimit ? `${r.overLimit} over the 2,000 row limit` : "",
    ].filter(Boolean);
    return parts.length ? ` (${parts.join(", ")})` : "";
  }

  /** Counts what an import would add and skip. Writes nothing. */
  function check() {
    setError("");
    setResult("");
    startTransition(async () => {
      const checked = await importProspects(csv, mapping, true);
      if (!checked.ok) {
        setError(checked.error);
        return;
      }
      setResult(`Check only, nothing added. Would add ${checked.imported}. Would skip ${checked.skipped}${skippedText(checked.reasons)}.`);
    });
  }

  function commit() {
    setError("");
    startTransition(async () => {
      if (target === "coldCalls") {
        const imported = await importColdCallLeads(csv, mapping);
        if (!imported.ok) {
          setError(imported.error);
          return;
        }
        setResult(`Imported ${imported.imported}. Skipped ${imported.skipped}.`);
        return;
      }
      const imported = await importProspects(csv, mapping);
      if (!imported.ok) {
        setError(imported.error);
        return;
      }
      setResult(`Imported ${imported.imported}. Skipped ${imported.skipped}${skippedText(imported.reasons)}.`);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setError("");
          setResult("");
        }
      }}
    >
      <DialogTrigger className={cn(buttonVariants({ variant: "outline" }), "w-full sm:w-auto")}>
        Import a sheet
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold tracking-tight">{target === "coldCalls" ? "Import cold call leads" : "Import lawyers"}</DialogTitle>
          <DialogDescription>
            Upload a CSV, or paste a Google Sheets link shared as anyone with the link.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <Label className="grid items-stretch gap-1.5">
            CSV file
            <Input
              type="file"
              accept=".csv,text/csv"
              className="h-auto py-3"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                applyCsv(await file.text());
              }}
            />
          </Label>

          <div className="grid gap-2">
            <Label htmlFor="sheet-url">Google Sheets link</Label>
            <Input
              id="sheet-url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/…"
              inputMode="url"
            />
            <Button type="button" variant="outline" disabled={pending || !url.trim()} onClick={loadUrl}>
              {pending ? "Loading…" : "Load sheet"}
            </Button>
          </div>

          {parsed.headers.length > 0 ? (
            <div className="grid gap-3">
              <p className="text-sm text-ink/65">
                {parsed.rows.length} rows. Match each column, then import.
              </p>
              {parsed.headers.map((header, index) => (
                <Label key={`${header}-${index}`} className="grid items-stretch gap-1.5">
                  {header}
                  <select
                    className={selectClass}
                    value={mapping[index] ?? "skip"}
                    onChange={(event) => {
                      const next = [...mapping];
                      next[index] = event.target.value as ImportField;
                      setMapping(next);
                    }}
                  >
                    {OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Label>
              ))}
              {preview && preview.prospects.length > 0 ? (
                <ul className="grid gap-1 text-sm text-ink/70">
                  {preview.prospects.map((prospect) => (
                    <li key={`${prospect.name}-${prospect.email ?? ""}`}>
                      {prospect.name}
                      {prospect.firm ? ` at ${prospect.firm}` : ""}
                    </li>
                  ))}
                </ul>
              ) : null}
              {target === "outreach" ? (
                <Button type="button" variant="outline" disabled={pending || !mapping.includes("name")} onClick={check}>
                  {pending ? "Checking…" : "Check for duplicates first"}
                </Button>
              ) : null}
              <Button type="button" disabled={pending || !mapping.includes("name")} onClick={commit}>
                {pending ? "Importing…" : "Import"}
              </Button>
            </div>
          ) : null}

          {error ? <p className="rounded-2xl bg-deep px-4 py-3 text-sm">{error}</p> : null}
          {result ? (
            <p className="rounded-2xl bg-deep px-4 py-3 text-sm" role="status">
              {result}
            </p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
