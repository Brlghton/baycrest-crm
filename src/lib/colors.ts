/** Sheets-style chip colors. Literal class strings so Tailwind keeps them. */
export type Chip = { className: string; dot: string };

export const CHIP = {
  gray: { className: "bg-[#e8eaed] text-[#3c4043]", dot: "bg-[#80868b]" },
  blue: { className: "bg-[#d3e3fd] text-[#0b57d0]", dot: "bg-[#0b57d0]" },
  purple: { className: "bg-[#e9ddff] text-[#5e35b1]", dot: "bg-[#7e57c2]" },
  amber: { className: "bg-[#ffe8b3] text-[#7a4f01]", dot: "bg-[#e3a008]" },
  green: { className: "bg-[#c4eed0] text-[#0d652d]", dot: "bg-[#188038]" },
  red: { className: "bg-[#fad2cf] text-[#a50e0e]", dot: "bg-[#d93025]" },
  teal: { className: "bg-[#c2e7ff] text-[#004a77]", dot: "bg-[#0288d1]" },
  pink: { className: "bg-[#fdcfe8] text-[#9c166b]", dot: "bg-[#d01884]" },
  closedGreen: { className: "bg-[#188038] text-white", dot: "bg-[#188038]" },
  dark: { className: "bg-[#26292b] text-white", dot: "bg-[#26292b]" },
} as const satisfies Record<string, Chip>;

/** Outreach LinkedIn status column. */
export const LINKEDIN_CHIP: Record<string, Chip> = {
  not_connected: CHIP.gray,
  invite_sent: CHIP.blue,
  connected: CHIP.purple,
};

/** Outreach Primary column. */
export const PRIMARY_CHIP: Record<string, Chip> = {
  linkedin: CHIP.blue,
  email: CHIP.purple,
};

/** Outreach Follow-up column: Loom amber, messages teal. */
export const STEP_CHIP: Record<string, Chip> = {
  loom_sent: CHIP.amber,
  follow_up_1: CHIP.teal,
  follow_up_2: CHIP.teal,
  follow_up_3: CHIP.teal,
  follow_up_4: CHIP.teal,
  follow_up_5: CHIP.teal,
  dead_lead: CHIP.gray,
};

/** Replies are green, red or teal, no reply is amber, Booked is the strong green. */
export const OUTCOME_CHIP: Record<string, Chip> = {
  no_reply: CHIP.amber,
  replied: CHIP.blue,
  positive_reply: CHIP.green,
  negative_reply: CHIP.red,
  neutral_reply: CHIP.teal,
  booked: CHIP.closedGreen,
  closed: CHIP.amber,
};

/** Follow-up step chip by where the message goes: Loom amber, LinkedIn blue, email purple, end of sequence gray. */
export function stepChipFor(key: string, channel: string | undefined): Chip {
  if (key === "dead_lead") return CHIP.gray;
  if (key === "loom_sent") return CHIP.amber;
  return channel === "linkedin" ? CHIP.blue : CHIP.purple;
}

export const INQUIRY_STATUS_CHIP: Record<string, Chip> = {
  new: CHIP.amber,
  contacted: CHIP.blue,
  booked: CHIP.green,
  not_a_fit: CHIP.red,
};
