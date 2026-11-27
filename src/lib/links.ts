export function safeWebUrl(value: string | null | undefined) {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function mailtoHref(value: string | null | undefined) {
  if (!value) return null;
  const email = value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return `mailto:${email}`;
}

export function telHref(value: string | null | undefined) {
  if (!value) return null;
  const compact = value.trim().replace(/[^\d+]/g, "");
  if (compact.replace(/\D/g, "").length < 7) return null;
  return `tel:${compact}`;
}
