import "server-only";

import type { ApiSubmission, SubmissionRequest } from "@/lib/contracts";

const DEFAULT_BASE = "https://api.docuseal.com";

export function docusealConnected() {
  return Boolean(process.env.DOCUSEAL_API_KEY?.trim());
}

/** Set while the API key is DocuSeal's test mode key. Test contracts are stamped not for production use. */
export function docusealTestMode() {
  return process.env.DOCUSEAL_TEST_MODE?.trim() === "1";
}

export function baycrestSigner() {
  return {
    email: process.env.DOCUSEAL_BAYCREST_EMAIL?.trim() || "brighton@baycrestgrowth.com",
    name: process.env.DOCUSEAL_BAYCREST_NAME?.trim() || "Brighton Christensen",
  };
}

export class DocusealError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = process.env.DOCUSEAL_API_KEY?.trim();
  if (!key) throw new DocusealError("DocuSeal is not connected.", 0);
  const base = (process.env.DOCUSEAL_API_URL?.trim() || DEFAULT_BASE).replace(/\/$/, "");
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      "X-Auth-Token": key,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const raw = await response.text();
  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const message =
      body && typeof body === "object" && "error" in body && typeof (body as { error: unknown }).error === "string"
        ? (body as { error: string }).error
        : `DocuSeal returned ${response.status}.`;
    throw new DocusealError(message.slice(0, 300), response.status);
  }
  return body as T;
}

export type CreatedSubmitter = {
  id: number;
  submission_id: number;
  role: string;
  email: string;
  status: string;
  embed_src?: string;
};

export function createSubmission(request: SubmissionRequest) {
  return call<CreatedSubmitter[]>("/submissions", { method: "POST", body: JSON.stringify(request) });
}

export function getTemplate(id: number) {
  return call<{ id: number; name: string; archived_at: string | null; fields?: { name: string }[]; submitters?: { name: string }[] }>(
    `/templates/${id}`,
  );
}

export function getSubmission(id: number) {
  return call<ApiSubmission>(`/submissions/${id}`);
}

/** DocuSeal archives on DELETE. Nothing is emailed. */
export function archiveSubmission(id: number) {
  return call<{ id: number; archived_at: string | null }>(`/submissions/${id}`, { method: "DELETE" });
}
