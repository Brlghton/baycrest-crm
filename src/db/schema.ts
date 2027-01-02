import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { InquiryStatus } from "../lib/inquiries";
import type { ColdOutcome, ColdStatus } from "../lib/cold-calls";
import type { Outcome } from "../lib/outcomes";
import type { Channel, LinkedinStatus, ListTag, StepKey } from "../lib/cadence";
import type { EmailFlow, LiFlow } from "../lib/flow";
import type { SmsDirection, SmsKind, SmsState } from "../lib/intake/types";

export type LoomChannel = "linkedin" | "email";
export type TouchKind =
  | "contacted"
  | "loom_sent"
  | "follow_up"
  | "call"
  | "reply"
  | "positive_reply"
  | "negative_reply"
  | "call_booked"
  | "closed";

export const inquiries = pgTable(
  "inquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name"),
    email: text("email"),
    phone: text("phone"),
    firm: text("firm"),
    caseDetails: text("case_details"),
    formAnswers: jsonb("form_answers")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    source: text("source"),
    status: text("status").$type<InquiryStatus>().notNull().default("new"),
    notes: text("notes").notNull().default(""),
    rawPayload: jsonb("raw_payload").$type<unknown>(),
    smsState: text("sms_state").$type<SmsState>().notNull().default("pending"),
    smsNote: text("sms_note"),
    smsPhone: text("sms_phone"),
    smsFirstAt: timestamp("sms_first_at", { withTimezone: true }),
    smsFollowUpAt: timestamp("sms_follow_up_at", { withTimezone: true }),
    smsLastInboundAt: timestamp("sms_last_inbound_at", { withTimezone: true }),
    firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
    smsNeedsBrighton: boolean("sms_needs_brighton").notNull().default(false),
    /** Set when removed from the Contracts tab. The inquiry and its contract draft are kept. */
    contractsRemovedAt: timestamp("contracts_removed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("inquiries_created_at_idx").on(table.createdAt),
    index("inquiries_sms_state_idx").on(table.smsState),
  ],
);

export const smsMessages = pgTable(
  "sms_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    inquiryId: uuid("inquiry_id").references(() => inquiries.id, { onDelete: "cascade" }),
    direction: text("direction").$type<SmsDirection>().notNull(),
    kind: text("kind").$type<SmsKind>().notNull(),
    toPhone: text("to_phone"),
    fromPhone: text("from_phone"),
    body: text("body").notNull(),
    status: text("status").notNull(),
    twilioSid: text("twilio_sid"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("sms_messages_inquiry_idx").on(table.inquiryId, table.createdAt)],
);

export const smsOptOuts = pgTable("sms_opt_outs", {
  phone: text("phone").primaryKey(),
  source: text("source"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Legacy Status options (before 2026-11-27). Outreach now uses linkedinStatus, primaryChannel and step. */
export const outreachStatuses = pgTable(
  "outreach_statuses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").unique(),
    label: text("label").notNull(),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("outreach_statuses_position_idx").on(table.position)],
);

export const prospects = pgTable(
  "prospects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().default(""),
    role: text("role"),
    linkedinUrl: text("linkedin_url"),
    email: text("email"),
    firm: text("firm"),
    location: text("location"),
    website: text("website"),
    metaAds: text("meta_ads"),
    phone: text("phone"),
    notes: text("notes").notNull().default(""),
    /** LinkedIn connection only (Not connected / Invite sent / Connected). Never starts follow-ups. */
    linkedinStatus: text("linkedin_status").$type<LinkedinStatus>().notNull().default("not_connected"),
    /** Primary method: the channel the Loom and follow-ups go on. */
    primaryChannel: text("primary_channel").$type<Channel>(),
    /** Which Outreach list this person belongs to: "Email list" or "LinkedIn list". Null for older rows. */
    listTag: text("list_tag").$type<ListTag>(),
    /** US state, two letters. */
    state: text("state"),
    /** Email verification result from the verifier (for example valid, risky, catch-all). */
    emailStatus: text("email_status"),
    /** Verifier confidence for the email (for example 99% or high). */
    emailConfidence: text("email_confidence"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    /** Meta Ad Library link for ads this firm ran in the last 6 months. Null when none found or not checked. */
    metaAdsUrl: text("meta_ads_url"),
    /** When the Meta ads check for this person was last done. */
    metaAdsCheckedAt: timestamp("meta_ads_checked_at", { withTimezone: true }),
    /** Brighton connected with them on LinkedIn when he sent the Loom (for the A/B comparison). */
    linkedinInvite: boolean("linkedin_invite").notNull().default(false),
    /** Loom link Brighton pastes in the Email queue. */
    loomUrl: text("loom_url"),
    /** Free text for the email CTA, for example "Tuesday at 3 pm". */
    callTime: text("call_time"),
    /** When the Gmail draft with the Loom was created. The CRM never sends it. */
    loomDraftAt: timestamp("loom_draft_at", { withTimezone: true }),
    /** "interview" or "pitch". Set when they enter a daily batch; changeable in the person popup. */
    outreachType: text("outreach_type"),
    /** Day (YYYY-MM-DD, app time zone) they entered a daily batch. */
    batchDate: text("batch_date"),
    /** Gmail thread and message ids of the first email draft, so follow-ups reply in the same thread. */
    gmailThreadId: text("gmail_thread_id"),
    gmailMessageId: text("gmail_message_id"),
    /** When the reply check found a reply from them in Gmail. */
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    /** Where the lead file came from, for example a source name and date. */
    source: text("source"),
    /** When the LinkedIn connection request was sent. */
    inviteSentAt: timestamp("invite_sent_at", { withTimezone: true }),
    /** When they accepted the connection request. */
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    /** Tracking only: Brighton checked that he recorded a Loom. Does not start the sequence or affect Looms sent. */
    loomMade: boolean("loom_made").notNull().default(false),
    /** Follow-up step (null until the Loom is sent). Labels depend on primaryChannel. */
    step: text("step").$type<StepKey>(),
    /** When the Follow-up step last changed. The next step is counted from this date. */
    stepChangedAt: timestamp("step_changed_at", { withTimezone: true }),
    /** Legacy single Status column (before 2026-11-27). Kept so an older build can still run; not shown. */
    statusId: uuid("status_id")
      .notNull()
      .references(() => outreachStatuses.id, { onDelete: "restrict" }),
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }).notNull().defaultNow(),
    lastTouchedAt: timestamp("last_touched_at", { withTimezone: true }),
    contactedAt: timestamp("contacted_at", { withTimezone: true }),
    loomSentAt: timestamp("loom_sent_at", { withTimezone: true }),
    /** Channel the Loom went out on, stamped when the step is set to Loom sent. */
    loomChannel: text("loom_channel").$type<LoomChannel>(),
    /** View count from Loom. 0 until a sync records a view. */
    loomViews: integer("loom_views").notNull().default(0),
    /** Approximate watch time in seconds, when duration is known. */
    loomWatchSeconds: integer("loom_watch_seconds"),
    /** Average completion rate from Loom, 0 to 100. The main watch metric. */
    loomWatchPercent: integer("loom_watch_percent"),
    loomLastViewedAt: timestamp("loom_last_viewed_at", { withTimezone: true }),
    loomStatsSyncedAt: timestamp("loom_stats_synced_at", { withTimezone: true }),
    followUpAt: timestamp("follow_up_at", { withTimezone: true }),
    calledAt: timestamp("called_at", { withTimezone: true }),
    positiveReplyAt: timestamp("positive_reply_at", { withTimezone: true }),
    callBookedAt: timestamp("call_booked_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    outcome: text("outcome").$type<Outcome>(),
    /** Current LinkedIn workflow status. Null means still in the daily connect queue. */
    liFlow: text("li_flow").$type<LiFlow>(),
    /** When the one LinkedIn follow up went out. */
    liFollowedUpAt: timestamp("li_followed_up_at", { withTimezone: true }),
    /** True when the connection request included a note. False when it was sent without one. */
    liConnectNote: boolean("li_connect_note"),
    liConnectSentAt: timestamp("li_connect_sent_at", { withTimezone: true }),
    liAcceptedAt: timestamp("li_accepted_at", { withTimezone: true }),
    liInterviewAskedAt: timestamp("li_interview_asked_at", { withTimezone: true }),
    liRepliedAt: timestamp("li_replied_at", { withTimezone: true }),
    liBookedAt: timestamp("li_booked_at", { withTimezone: true }),
    liSkippedAt: timestamp("li_skipped_at", { withTimezone: true }),
    /** Historical interview email status. The Email tab is retired; columns stay for old rows. */
    emailFlow: text("email_flow").$type<EmailFlow>(),
    emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
    emailRepliedAt: timestamp("email_replied_at", { withTimezone: true }),
    emailBookedAt: timestamp("email_booked_at", { withTimezone: true }),
    emailPassedAt: timestamp("email_passed_at", { withTimezone: true }),
    /** Latest message from them and from Brighton in their email threads, set by the Gmail reply check. */
    emailTheirLastAt: timestamp("email_their_last_at", { withTimezone: true }),
    emailMyLastAt: timestamp("email_my_last_at", { withTimezone: true }),
    emailReplyThreadId: text("email_reply_thread_id"),
    emailCheckedAt: timestamp("email_checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("prospects_status_idx").on(table.statusId),
    index("prospects_li_connect_sent_idx").on(table.liConnectSentAt),
    index("prospects_email_sent_idx").on(table.emailSentAt),
  ],
);

export const touchEvents = pgTable(
  "touch_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    prospectId: uuid("prospect_id")
      .notNull()
      .references(() => prospects.id, { onDelete: "cascade" }),
    kind: text("kind").$type<TouchKind>().notNull(),
    channel: text("channel"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("touch_events_occurred_idx").on(table.occurredAt),
    index("touch_events_prospect_idx").on(table.prospectId),
  ],
);

/** Cold Calls lead list. Imported from a CSV or a Google Sheet, like Outreach People. */
export const coldCallLeads = pgTable(
  "cold_call_leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().default(""),
    role: text("role"),
    firm: text("firm"),
    phone: text("phone"),
    email: text("email"),
    linkedinUrl: text("linkedin_url"),
    location: text("location"),
    website: text("website"),
    /** Meta Ad Library link when the firm is running Meta ads. */
    metaAds: text("meta_ads"),
    status: text("status").$type<ColdStatus>().notNull().default("not_called"),
    /** Latest dial's outcome. Each pick is logged in cold_call_dials. */
    outcome: text("outcome").$type<ColdOutcome>(),
    bookedAt: timestamp("booked_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("cold_call_leads_created_at_idx").on(table.createdAt)],
);

/** One row per Cold Calls dial: every Outcome pick. Feeds Dials and Dials per booking. */
export const coldCallDials = pgTable(
  "cold_call_dials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => coldCallLeads.id, { onDelete: "cascade" }),
    outcome: text("outcome").$type<ColdOutcome>().notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("cold_call_dials_occurred_idx").on(table.occurredAt),
    index("cold_call_dials_lead_idx").on(table.leadId),
  ],
);

/** One services agreement draft per inquiry. Lives in the CRM until Brighton sends it through DocuSeal. */
export const contractDrafts = pgTable(
  "contract_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    inquiryId: uuid("inquiry_id")
      .notNull()
      .unique()
      .references(() => inquiries.id, { onDelete: "cascade" }),
    firmName: text("firm_name").notNull().default(""),
    firmAddress: text("firm_address").notNull().default(""),
    state: text("state").notNull().default(""),
    signerName: text("signer_name").notNull().default(""),
    signerTitle: text("signer_title").notNull().default(""),
    signerEmail: text("signer_email").notNull().default(""),
    signerPhone: text("signer_phone").notNull().default(""),
    /** YYYY-MM-DD. Null means today in the app time zone. */
    effectiveDate: text("effective_date"),
    startDate: text("start_date").notNull().default(""),
    batches: integer("batches").notNull().default(1),
    consultationsPerBatch: integer("consultations_per_batch").notNull().default(10),
    pricePerConsultation: integer("price_per_consultation").notNull().default(200),
    /** Retired from the contract. Nullable so older drafts keep their stored values. */
    callWindow: integer("call_window"),
    /** Retired from the contract. Nullable so older drafts keep their stored values. */
    callHours: text("call_hours"),
    paymentLink: text("payment_link").notNull().default(""),
    /** "upfront15", "partial15", "upfront", "partial" or "reduced" (retired, existing records only). Null until chosen on the contract screen. */
    plan: text("plan").$type<"upfront15" | "partial15" | "upfront" | "partial" | "reduced">(),
    exclusivityArea: text("exclusivity_area").notNull().default(""),
    specialTerms: text("special_terms").notNull().default(""),
    qualificationCriteria: text("qualification_criteria").notNull().default(""),
    docusealSubmissionId: integer("docuseal_submission_id"),
    docusealStatus: text("docuseal_status"),
    baycrestStatus: text("baycrest_status"),
    firmStatus: text("firm_status"),
    baycrestSignUrl: text("baycrest_sign_url"),
    firmSignUrl: text("firm_sign_url"),
    documentUrl: text("document_url"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    baycrestSignedAt: timestamp("baycrest_signed_at", { withTimezone: true }),
    firmViewedAt: timestamp("firm_viewed_at", { withTimezone: true }),
    firmSignedAt: timestamp("firm_signed_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    declinedAt: timestamp("declined_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    lastEvent: text("last_event"),
    statusCheckedAt: timestamp("status_checked_at", { withTimezone: true }),
    docusealError: text("docuseal_error"),
    /** Set when Stripe checkout.session.completed matches this draft. */
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paidAmountCents: integer("paid_amount_cents"),
    stripeSessionId: text("stripe_session_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("contract_drafts_submission_idx").on(table.docusealSubmissionId),
    index("contract_drafts_stripe_session_idx").on(table.stripeSessionId),
  ],
);

export type Inquiry = typeof inquiries.$inferSelect;
export type ContractDraft = typeof contractDrafts.$inferSelect;
export type OutreachStatus = typeof outreachStatuses.$inferSelect;
export type Prospect = typeof prospects.$inferSelect;
export type TouchEvent = typeof touchEvents.$inferSelect;
export type ColdCallLead = typeof coldCallLeads.$inferSelect;
export type SmsMessage = typeof smsMessages.$inferSelect;

/** Server-side secrets the CRM manages itself, for example the Gmail refresh token. Never sent to the browser. */
export const appSecrets = pgTable("app_secrets", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const inboundCalls = pgTable("inbound_calls", {
  id: uuid("id").primaryKey().defaultRandom(),
  inquiryId: uuid("inquiry_id").notNull().references(() => inquiries.id, { onDelete: "cascade" }),
  triageCompleted: boolean("triage_completed"),
  closingAt: timestamp("closing_at", { withTimezone: true }),
  closingResult: text("closing_result").$type<import("../lib/inbound-metrics").ClosingResult>(),
  attendance: text("attendance").$type<import("../lib/inbound-metrics").Attendance>(),
  result: text("result").$type<import("../lib/triage").Result>().notNull(),
  loggedAt: timestamp("logged_at", { withTimezone: true }).defaultNow().notNull(),
  /** Gatekeeper: who answered and what they said. */
  receptionist: text("receptionist"),
  callNotes: text("call_notes"),
  /** No decision: recap for Lucas. */
  recap: text("recap"),
  /** When the call happened, if Brighton changed it from the log time. */
  calledAt: timestamp("called_at", { withTimezone: true }),
}, t => [index("inbound_calls_by_lead").on(t.inquiryId, t.loggedAt)]);

/** One Notify Lucas message per logged call. status is "sending", "sent" or "failed". */
export const lucasNotices = pgTable("lucas_notices", {
  id: uuid("id").primaryKey().defaultRandom(),
  callId: uuid("call_id").notNull().unique().references(() => inboundCalls.id, { onDelete: "cascade" }),
  inquiryId: uuid("inquiry_id").notNull().references(() => inquiries.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  status: text("status").$type<"sending" | "sent" | "failed">().notNull(),
  channel: text("channel"),
  slackTs: text("slack_ts"),
  error: text("error"),
  attempts: integer("attempts").notNull().default(0),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
