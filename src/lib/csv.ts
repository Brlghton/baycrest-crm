import Papa from "papaparse";

export const IMPORT_FIELDS = [
  "name",
  "status",
  "role",
  "linkedin",
  "email",
  "firm",
  "location",
  "website",
  "metaAds",
  "phone",
  "notes",
  "list",
  "source",
  "state",
  "emailStatus",
  "emailConfidence",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number] | "skip";

export const IMPORT_FIELD_LABEL: Record<ImportField, string> = {
  skip: "Skip",
  name: "Name",
  status: "Status",
  role: "Role",
  linkedin: "LinkedIn",
  email: "Email",
  firm: "Firm",
  location: "Location",
  website: "Website",
  metaAds: "Meta ads",
  phone: "Phone",
  notes: "Notes",
  list: "List (Email list or LinkedIn list)",
  source: "Source",
  state: "State",
  emailStatus: "Email verification status",
  emailConfidence: "Email confidence",
};

const FIELD_PATTERNS: { field: Exclude<ImportField, "skip">; pattern: RegExp }[] = [
  { field: "metaAds", pattern: /\bmeta\s*ads?\b|ad\s*library/i },
  { field: "list", pattern: /^list(_?tag)?$/i },
  { field: "source", pattern: /^source$/i },
  { field: "emailStatus", pattern: /(email|verification).*(status|result)|^icypeas_status$/i },
  { field: "emailConfidence", pattern: /certainty|confidence/i },
  { field: "state", pattern: /^state$/i },
  { field: "email", pattern: /e-?mail/i },
  { field: "phone", pattern: /phone|mobile|cell/i },
  { field: "linkedin", pattern: /linkedin/i },
  { field: "website", pattern: /website|web\s*site|homepage|^url$/i },
  { field: "location", pattern: /location|city|region/i },
  { field: "role", pattern: /\brole\b|job title|\btitle\b/i },
  { field: "status", pattern: /status|stage/i },
  { field: "firm", pattern: /firm|company|practice|office/i },
  { field: "notes", pattern: /\bnotes?\b|comment/i },
  { field: "name", pattern: /\bname\b|attorney|lawyer|contact|prospect/i },
];

export function parseCsv(text: string) {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
  const matrix = parsed.data.filter((row) =>
    row.some((cell) => String(cell ?? "").trim() !== ""),
  );
  if (matrix.length === 0) return { headers: [] as string[], rows: [] as string[][] };

  const headers = matrix[0].map((cell, index) => {
    const name = String(cell ?? "").replace(/^\uFEFF/, "").trim();
    return name || `Column ${index + 1}`;
  });
  const rows = matrix.slice(1).map((row) => headers.map((_, index) => String(row[index] ?? "").trim()));
  return { headers, rows };
}

export function suggestMapping(headers: string[]): ImportField[] {
  const used = new Set<Exclude<ImportField, "skip">>();
  return headers.map((header) => {
    const match = FIELD_PATTERNS.find((rule) => !used.has(rule.field) && rule.pattern.test(header));
    if (!match) return "skip";
    used.add(match.field);
    return match.field;
  });
}

export type MappedProspect = {
  name: string;
  status: string | null;
  role: string | null;
  linkedinUrl: string | null;
  email: string | null;
  firm: string | null;
  location: string | null;
  website: string | null;
  metaAds: string | null;
  phone: string | null;
  notes: string;
  list: string | null;
  source: string | null;
  state: string | null;
  emailStatus: string | null;
  emailConfidence: string | null;
};

export function mapRows(headers: string[], rows: string[][], mapping: ImportField[]) {
  const prospects: MappedProspect[] = [];
  let skipped = 0;

  for (const row of rows) {
    const buckets: Partial<Record<Exclude<ImportField, "skip">, string[]>> = {};
    headers.forEach((_, index) => {
      const field = mapping[index] ?? "skip";
      const value = row[index]?.trim() ?? "";
      if (field === "skip" || !value) return;
      (buckets[field] ??= []).push(value);
    });

    const name = (buckets.name ?? []).join(" ").trim().slice(0, 200);
    if (!name) {
      skipped += 1;
      continue;
    }

    const one = (field: Exclude<ImportField, "skip" | "name" | "notes">, max: number) =>
      buckets[field]?.[0]?.slice(0, max) ?? null;

    prospects.push({
      name,
      status: one("status", 80),
      role: one("role", 120),
      linkedinUrl: one("linkedin", 500),
      email: one("email", 320),
      firm: one("firm", 300),
      location: one("location", 160),
      website: one("website", 500),
      metaAds: one("metaAds", 500),
      phone: one("phone", 50),
      list: one("list", 40),
      source: one("source", 200),
      state: one("state", 40),
      emailStatus: one("emailStatus", 60),
      emailConfidence: one("emailConfidence", 60),
      notes: (buckets.notes ?? []).join("\n").slice(0, 10000),
    });
  }

  return { prospects, skipped };
}
