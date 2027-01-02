"use client";

import { useState } from "react";
import { sendLucasNotice } from "@/app/inquiries/lucas";
import type { Call } from "@/lib/inbound-metrics";
import { lucasMessage } from "@/lib/lucas-message";

type Props = {
  lead: { id: string; name: string | null; firm: string | null; email: string | null; prospectZone: string };
  call: Call;
  slackReady: boolean;
  zone: string;
};

function sentLabel(ms: number, zone: string) {
  return new Date(ms).toLocaleString("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Shows the filled Notify Lucas message for the last logged call, with a separate send or copy button. */
export function NotifyLucas({ lead, call, slackReady, zone }: Props) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">(
    call.notice?.status === "sent" ? "sent" : call.notice?.status === "failed" ? "failed" : "idle",
  );
  const [sentAt, setSentAt] = useState<number | null>(call.notice?.sentAt ?? null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const time =
    call.result === "booked" ? call.closing : (call.calledAt ?? call.at);
  const message = lucasMessage({
    result: call.result,
    name: lead.name,
    firm: lead.firm,
    email: lead.email,
    time,
    zone: lead.prospectZone,
    receptionist: call.receptionist,
    notes: call.callNotes,
    recap: call.recap,
  });
  if (!message) return null;

  async function send() {
    setState("sending");
    setError("");
    try {
      const res = await sendLucasNotice(lead.id, call.id);
      if (res.ok) {
        setSentAt(res.sentAt);
        setState("sent");
      } else {
        setError(res.error);
        setState("failed");
      }
    } catch {
      setError("Couldn't send. Try again.");
      setState("failed");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message!);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="mt-3 reply">
      <strong>Notify Lucas</strong>
      <p className="whitespace-pre-wrap">{message}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {state === "sent" ? (
          <span role="status">Sent to Lucas{sentAt ? " " + sentLabel(sentAt, zone) : ""}</span>
        ) : slackReady ? (
          <button
            type="button"
            disabled={state === "sending"}
            onClick={send}
            className="cursor-pointer rounded-full bg-ink px-4 py-2 text-white disabled:opacity-50"
          >
            {state === "sending" ? "Sending" : state === "failed" ? "Retry send to Lucas" : "Send to Lucas"}
          </button>
        ) : (
          <button type="button" onClick={copy} className="cursor-pointer rounded-full border px-4 py-2">
            {copied ? "Copied" : "Copy message"}
          </button>
        )}
        {state === "failed" && error && (
          <span role="alert" className="text-sm text-red-800">
            {error}
          </span>
        )}
        {!slackReady && state !== "sent" && <small>Slack isn&apos;t connected.</small>}
      </div>
    </div>
  );
}
