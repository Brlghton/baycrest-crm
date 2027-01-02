import type { Result } from "./triage";

/** US state (code or name) to its main IANA time zone. Split states use the zone most of the state uses. */
const STATE_ZONES: Record<string, string> = {
  AL: "America/Chicago", AK: "America/Anchorage", AZ: "America/Phoenix", AR: "America/Chicago",
  CA: "America/Los_Angeles", CO: "America/Denver", CT: "America/New_York", DE: "America/New_York",
  DC: "America/New_York", FL: "America/New_York", GA: "America/New_York", HI: "Pacific/Honolulu",
  ID: "America/Boise", IL: "America/Chicago", IN: "America/Indiana/Indianapolis", IA: "America/Chicago",
  KS: "America/Chicago", KY: "America/New_York", LA: "America/Chicago", ME: "America/New_York",
  MD: "America/New_York", MA: "America/New_York", MI: "America/Detroit", MN: "America/Chicago",
  MS: "America/Chicago", MO: "America/Chicago", MT: "America/Denver", NE: "America/Chicago",
  NV: "America/Los_Angeles", NH: "America/New_York", NJ: "America/New_York", NM: "America/Denver",
  NY: "America/New_York", NC: "America/New_York", ND: "America/Chicago", OH: "America/New_York",
  OK: "America/Chicago", OR: "America/Los_Angeles", PA: "America/New_York", RI: "America/New_York",
  SC: "America/New_York", SD: "America/Chicago", TN: "America/Chicago", TX: "America/Chicago",
  UT: "America/Denver", VT: "America/New_York", VA: "America/New_York", WA: "America/Los_Angeles",
  WV: "America/New_York", WI: "America/Chicago", WY: "America/Denver",
};
const STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO",
  connecticut: "CT", delaware: "DE", "district of columbia": "DC", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY",
  louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH",
  "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND",
  ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode island": "RI",
  "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY",
};

/** The prospect's time zone from the firm's state. Unknown or missing state falls back to Eastern. */
export function prospectTimeZone(state: string | null | undefined) {
  const raw = (state ?? "").trim();
  const code = raw.length === 2 ? raw.toUpperCase() : STATE_NAMES[raw.toLowerCase()];
  return (code && STATE_ZONES[code]) || "America/New_York";
}

const ZONE_LABELS: Record<string, string> = {
  EST: "ET", EDT: "ET", CST: "CT", CDT: "CT", MST: "MT", MDT: "MT", PST: "PT", PDT: "PT",
  AKST: "AKT", AKDT: "AKT", HST: "HT", HDT: "HT",
};

/** "Tue, Jan 6, 2:00 PM ET" in the given zone. */
export function formatProspectTime(ms: number, zone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const zoneName = get("timeZoneName");
  const label = ZONE_LABELS[zoneName] ?? zoneName;
  return `${get("weekday")}, ${get("month")} ${get("day")}, ${get("hour")}:${get("minute")} ${get("dayPeriod")} ${label}`;
}

export type LucasMessageInput = {
  result: Result;
  name: string | null;
  firm: string | null;
  email: string | null;
  /** Closing call time for booked, otherwise when the call happened. */
  time: number | null;
  zone: string;
  receptionist?: string | null;
  notes?: string | null;
  recap?: string | null;
};

const clean = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

function endSentence(text: string) {
  return /[.!?]$/.test(text) ? text : text + ".";
}

/** The exact Notify Lucas text for one logged call. */
export function lucasMessage(input: LucasMessageInput) {
  const name = clean(input.name);
  const firm = clean(input.firm);
  const email = clean(input.email);
  const who = [name, name !== firm ? firm : ""].filter(Boolean).join(", ") || email || "Unnamed lead";
  const head = email && who !== email ? `${who} (${email})` : who;
  const time = input.time ? formatProspectTime(input.time, input.zone) : "";
  switch (input.result) {
    case "booked":
      return `Closing call booked: ${head} for ${time}.`;
    case "declined":
      return `Said no: ${head}.`;
    case "missed":
      return `No answer: ${head}. Called ${time}.`;
    case "reception": {
      const receptionist = clean(input.receptionist);
      const notes = clean(input.notes);
      let text = `Gatekeeper: ${head}. Called ${time}`;
      if (receptionist) text += `, spoke with ${receptionist}`;
      text += ".";
      if (notes) text += " " + endSentence(notes);
      return text;
    }
    case "undecided": {
      const recap = clean(input.recap);
      let text = `No decision: ${head}. Spoke ${time}.`;
      if (recap) text += " Recap: " + endSentence(recap);
      return text;
    }
    default:
      return null;
  }
}

/** Thread timestamp from a Slack permalink, e.g. .../archives/C123/p1798044610953399 -> "1798044610.953399". */
export function slackThreadTs(permalink: string | null | undefined) {
  if (!permalink) return null;
  const parent = permalink.match(/[?&]thread_ts=(\d{10}\.\d{6})/);
  if (parent) return parent[1];
  const m = permalink.match(/\/p(\d{10})(\d{6})(?:\b|$|[/?#])/);
  return m ? `${m[1]}.${m[2]}` : null;
}
