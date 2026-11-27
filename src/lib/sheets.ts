const MAX_BYTES = 2_000_000;

function gidFrom(url: URL) {
  const query = url.searchParams.get("gid");
  if (query && /^\d+$/.test(query)) return query;
  const hash = url.hash.match(/gid=(\d+)/);
  return hash?.[1] ?? null;
}

export function toSheetCsvUrl(input: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error("Paste a full Google Sheets link, starting with https://");
  }
  if (url.protocol !== "https:" || url.hostname !== "docs.google.com") {
    throw new Error("Use a docs.google.com spreadsheet link.");
  }

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== "spreadsheets" || parts[1] !== "d") {
    throw new Error("That link is not a Google Sheet.");
  }

  const gid = gidFrom(url);
  if (parts[2] === "e" && parts[3]) {
    const published = new URL(`https://docs.google.com/spreadsheets/d/e/${parts[3]}/pub`);
    published.searchParams.set("output", "csv");
    if (gid) published.searchParams.set("gid", gid);
    return published.toString();
  }

  const id = parts[2];
  if (!id || !/^[a-zA-Z0-9-_]+$/.test(id)) {
    throw new Error("That spreadsheet link is missing an id.");
  }
  const exported = new URL(`https://docs.google.com/spreadsheets/d/${id}/export`);
  exported.searchParams.set("format", "csv");
  if (gid) exported.searchParams.set("gid", gid);
  return exported.toString();
}

async function readLimited(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (text.length > MAX_BYTES) throw new Error("That sheet is too large.");
    return text;
  }

  const decoder = new TextDecoder();
  let text = "";
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BYTES) {
      await reader.cancel();
      throw new Error("That sheet is too large.");
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  return text;
}

export async function fetchSheetCsv(input: string) {
  let next = toSheetCsvUrl(input);

  for (let hop = 0; hop < 3; hop++) {
    const response = await fetch(next, {
      redirect: "manual",
      headers: { accept: "text/csv,text/plain,*/*" },
      cache: "no-store",
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Google Sheets redirected without a destination.");
      const redirected = new URL(location, next);
      if (redirected.protocol !== "https:" || redirected.hostname !== "docs.google.com") {
        throw new Error("Refused a redirect away from Google Sheets.");
      }
      next = redirected.toString();
      continue;
    }

    if (!response.ok) {
      throw new Error("Google Sheets did not return the CSV. Share the sheet as anyone with the link, or publish it to the web.");
    }

    const text = await readLimited(response);
    const sample = text.slice(0, 200).toLowerCase();
    if (sample.includes("<html") || sample.includes("<!doctype html")) {
      throw new Error("That sheet is not public. In Google Sheets, use Share → Anyone with the link, or File → Share → Publish to web.");
    }
    return text;
  }

  throw new Error("Google Sheets redirected too many times.");
}
