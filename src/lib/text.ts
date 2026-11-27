export function clip(value: unknown, max: number) {
  const text =
    typeof value === "string"
      ? value.trim()
      : typeof value === "number" && Number.isFinite(value)
        ? String(value)
        : "";
  if (!text) return null;
  return text.slice(0, max);
}

export function displayValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

export function labelize(key: string) {
  return key.replaceAll("_", " ").replaceAll("-", " ").trim();
}

export function leadTitle(row: {
  name: string | null;
  email?: string | null;
  phone?: string | null;
}) {
  return row.name || row.email || row.phone || "Unnamed lead";
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function firstParam(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}
