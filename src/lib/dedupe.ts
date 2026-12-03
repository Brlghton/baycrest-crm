const FREE_MAIL = new Set([
  "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "aol.com", "icloud.com", "msn.com", "live.com", "comcast.net", "me.com",
]);

/** Lowercase host of a website or email address, without www. Blank for free mail and anything unparseable. */
export function domainOf(value: string | null | undefined): string {
  const text = (value ?? "").trim().toLowerCase();
  if (!text) return "";
  let host = "";
  if (text.includes("@") && !text.includes("/")) host = text.split("@").pop() ?? "";
  else {
    try {
      host = new URL(/^https?:\/\//.test(text) ? text : `https://${text}`).hostname;
    } catch {
      return "";
    }
  }
  host = host.replace(/^www\./, "");
  if (!host.includes(".") || FREE_MAIL.has(host)) return "";
  return host;
}

/** Normalizes a LinkedIn profile URL so the same person matches however it was pasted. */
export function linkedinKey(value: string | null | undefined): string {
  const text = (value ?? "").trim().toLowerCase();
  const match = text.match(/linkedin\.com\/in\/([^/?#\s]+)/);
  return match ? match[1] : text.replace(/\/+$/, "");
}

export function digits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}
