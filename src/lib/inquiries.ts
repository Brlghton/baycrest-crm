import { clip, displayValue } from "./text";

export const INQUIRY_STATUSES = ["new", "contacted", "booked", "not_a_fit"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export const INQUIRY_STATUS_LABEL: Record<InquiryStatus, string> = {
  new: "New",
  contacted: "Contacted",
  booked: "Booked",
  not_a_fit: "Not a fit",
};

const RESERVED = new Set([
  "name",
  "full_name",
  "fullname",
  "firstname",
  "first_name",
  "lastname",
  "last_name",
  "lead_name",
  "email",
  "email_address",
  "emailaddress",
  "phone",
  "phone_number",
  "phonenumber",
  "mobile",
  "firm",
  "law_firm",
  "lawfirm",
  "company",
  "company_name",
  "companyname",
  "case_details",
  "casedetails",
  "case",
  "case_type",
  "casetype",
  "message",
  "details",
  "injury",
  "source",
  "utm_source",
  "platform",
  "created_at",
  "createdat",
  "submitted_at",
  "created_time",
  "form_answers",
  "formanswers",
  "answers",
  "fields",
  "field_data",
]);

export type NormalizedInquiry = {
  name: string | null;
  email: string | null;
  phone: string | null;
  firm: string | null;
  caseDetails: string | null;
  formAnswers: Record<string, unknown>;
  source: string | null;
  createdAt: Date;
  raw: unknown;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function pick(source: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = clip(source[key], 2000);
    if (value) return value;
  }
  return null;
}

function parseCreatedAt(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 10_000_000_000 ? value * 1000 : value;
    const date = new Date(ms);
    if (!Number.isNaN(date.getTime())) return date;
  }
  if (typeof value === "string" && value.trim()) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return new Date();
}

function absorbFieldData(source: Record<string, unknown>) {
  const merged: Record<string, unknown> = { ...source };
  if (!Array.isArray(source.field_data)) return merged;
  for (const item of source.field_data) {
    const record = asRecord(item);
    if (!record) continue;
    const key = clip(record.name, 200);
    if (!key || merged[key] != null) continue;
    const values = Array.isArray(record.values)
      ? record.values.map((entry) => displayValue(entry).trim()).filter(Boolean).join(", ")
      : displayValue(record.values).trim();
    if (values) merged[key] = values;
  }
  return merged;
}

export function isInquiryStatus(value: string): value is InquiryStatus {
  return (INQUIRY_STATUSES as readonly string[]).includes(value);
}

export function normalizeInquiry(body: unknown): NormalizedInquiry | null {
  const root = Array.isArray(body) ? body[0] : body;
  const record = asRecord(root);
  if (!record) return null;
  const source = absorbFieldData(record);

  const first = pick(source, ["first_name", "firstName"]);
  const last = pick(source, ["last_name", "lastName"]);
  const combined = [first, last].filter(Boolean).join(" ");
  const name = pick(source, ["name", "full_name", "fullName", "lead_name"]) ?? (combined || null);
  const email = pick(source, ["email", "email_address", "emailAddress"]);
  const phone = pick(source, ["phone", "phone_number", "phoneNumber", "mobile"]);
  const firm = pick(source, ["firm", "law_firm", "lawFirm", "company", "company_name", "companyName"]);
  const caseDetails = pick(source, [
    "case_details",
    "caseDetails",
    "case",
    "case_type",
    "caseType",
    "message",
    "details",
    "injury",
  ]);

  const formAnswers: Record<string, unknown> = {};
  const explicit =
    asRecord(source.form_answers) ??
    asRecord(source.formAnswers) ??
    asRecord(source.answers) ??
    asRecord(source.fields);
  if (explicit) Object.assign(formAnswers, explicit);

  for (const [key, value] of Object.entries(source)) {
    if (RESERVED.has(key.toLowerCase()) || key in formAnswers) continue;
    if (value == null || value === "") continue;
    formAnswers[key] = value;
  }

  const hasContent = Boolean(
    name || email || phone || firm || caseDetails || Object.keys(formAnswers).length > 0,
  );
  if (!hasContent) return null;

  return {
    name: name ? clip(name, 200) : null,
    email: email ? clip(email, 320) : null,
    phone: phone ? clip(phone, 50) : null,
    firm: firm ? clip(firm, 300) : null,
    caseDetails: caseDetails ? clip(caseDetails, 4000) : null,
    formAnswers,
    source: pick(source, ["source", "utm_source", "platform"]) ?? "meta",
    createdAt: parseCreatedAt(source.created_at ?? source.createdAt ?? source.submitted_at ?? source.created_time),
    raw: root,
  };
}

/** Zapier/Meta metadata, not questions the lead answered. */
function normalizeFieldKey(key: string) {
  return key.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

const HIDDEN_INQUIRY_FIELDS =
  /^(ad|adset|ad_set|adgroup|ad_group|campaign|form|page)_?(id|name)$|^(platform|is_organic|lead_id|leadgen_id|lead_gen_id|id|inbox_url|partner_name|retailer_item_id|vehicle|event|event_field|event_type|event_name)$/i;

export function isHiddenInquiryField(key: string) {
  return HIDDEN_INQUIRY_FIELDS.test(key) || HIDDEN_INQUIRY_FIELDS.test(normalizeFieldKey(key));
}

export function isConsentField(key: string) {
  const text = key.toLowerCase();
  return /agree to receive/.test(text) || /reply stop to opt out/.test(text);
}

/** Short label for table/dialog headers. Consent legal text is shortened so it cannot overflow the grid. */
export function questionLabel(key: string) {
  if (isConsentField(key)) return "Consent";
  const text = key.replaceAll("_", " ").replaceAll("-", " ").replace(/\s+/g, " ").trim();
  if (!text) return key;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function questionColumnWidth(label: string) {
  if (label.length <= 12) return 160;
  if (label.length <= 28) return 240;
  return 300;
}
/** Yes/No when a value was stored; "Not recorded" when the field exists but is empty. */
export function consentAnswerLabel(value: unknown) {
  const text = displayValue(value).trim();
  if (!text) return "Not recorded";
  if (/^(yes|y|true|1|on|checked|agreed?)$/i.test(text)) return "Yes";
  if (/^(no|n|false|0|off|unchecked)$/i.test(text)) return "No";
  return text;
}

export function questionAnswerLabel(key: string, value: unknown) {
  if (isConsentField(key)) return consentAnswerLabel(value);
  return displayValue(value);
}

