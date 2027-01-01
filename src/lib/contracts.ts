/** Pure contract helpers. No server or browser imports so tests can run them directly. */

/**
 * Offer (2027-01-01): 15 qualified leads first, for $9,000 USD upfront ($600 each).
 * The 15-lead backup is $6,450 upfront plus $170 per delivered qualified lead.
 * Step-down options for 10 qualified leads: $6,000 upfront, or $4,300 upfront plus $170 per delivered qualified lead.
 * Every delivered lead counts toward the batch unless the firm flags it and the flag is upheld, including leads the firm never reaches.
 * Upfront refund: if fewer than the batch's qualified leads are delivered within 60 days, refund $200 for each missing lead. This is the only refund for short delivery.
 * Partial plans: no refund of the upfront amount after launch, and no $170 fee for undelivered leads.
 * Cancellation before ads launch: Baycrest keeps $1,000 and refunds the rest of the upfront payment.
 * Never promise that every lead in the batch will be delivered.
 *
 * Upfront 10-lead template: 7393700 (https://docuseal.com/templates/7393700), for $6,000 upfront for 10 qualified leads.
 * Partial 10-lead template: 7432349, for $4,300 plus $170 per lead delivered.
 * 15-lead templates: 7724650 ($9,000 upfront) and 7724651 ($6,450 plus $170 per lead delivered).
 * Same field names as v3 (7393642): "Leads per Batch" and "Fee per Lead", and no "Booking Calendar" field.
 * Call Window and Call Hours are not on v4 and are not sent.
 * The old v2 draft for the earlier $6,500 offer is 7251007 and v1 is 7088861. Both are kept in DocuSeal.
 */
export const DOCUSEAL_TEMPLATE_ID = 7393700;
export const DOCUSEAL_PARTIAL_TEMPLATE_ID = 7432349;

/**
 * SETUP FOR THE RETIRED $5,500 PLAN. Kept only for existing drafts, records and payment matching. Sending is blocked if templateId or paymentLink is missing.
 * templateId: the DocuSeal template number, same field names as 7393700.
 * paymentLink: the https://buy.stripe.com/... URL with no query string.
 * paymentLinkId: its plink_... ID. Optional for sending. It helps match a payment that arrives without a contract ID.
 * adAndSetupFund and feePerLead: how the contract splits the $5,500 (3,500 + 200 x 10). Matches the defaults on the DocuSeal template.
 */
export const REDUCED_PLAN_SETUP: {
  templateId: number | null;
  paymentLink: string;
  paymentLinkId: string;
  adAndSetupFund: number;
  feePerLead: number;
} = {
  templateId: 7607059,
  paymentLink: "https://buy.stripe.com/7sY7sL8Nc6o544w4mI48007",
  paymentLinkId: "plink_1UpM7zEtRdOHgeyqV7mk5IaC",
  adAndSetupFund: 3500,
  feePerLead: 200,
};

/** Shown on the 10-lead upfront contract. */
export const UPFRONT_REFUND_RULE =
  "If fewer than 10 qualified leads are delivered within 60 days, Baycrest refunds $200 for each missing lead.";
export const BAYCREST_ROLE = "Baycrest";
export const FIRM_ROLE = "Firm";
export const DEFAULT_BATCHES = 1;
/** Leads per batch: up to 10 qualified leads. */
export const DEFAULT_CONSULTATIONS_PER_BATCH = 10;
/** Upfront fee per lead: $200. Partial plans use PARTIAL_FEE_PER_LEAD. */
export const DEFAULT_PRICE_PER_CONSULTATION = 200;
/**
 * Ad and setup fund for the 10-lead upfront plan: $4,000. Plus the $2,000 fee (10 leads x $200),
 * one batch totals $6,000.
 */
export const DEFAULT_AD_AND_SETUP_FUND = 4000;
export const PARTIAL_AD_AND_SETUP_FUND = 4300;
export const PARTIAL_FEE_PER_LEAD = 170;
/** Calendar days from payment to deliver up to the batch size. */
export const DEFAULT_DELIVERY_WINDOW_DAYS = 60;
/**
 * The 10-lead plans. Each has its own DocuSeal template and live Stripe link.
 * upfront: $6,000 at signing. Short delivery refunds $200 for each missing qualified lead.
 * partial: $4,300 at signing, then $170 invoiced per lead delivered.
 * reduced: retired $5,500 plan. Not offered for selection; kept so existing drafts and records still render and match payments.
 */
/**
 * 15-lead offer (Brighton, 2027-01-01): pitched first.
 * upfront15: $9,000 at signing for up to 15 qualified leads ($6,000 fund + 15 x $200). Refund $200 per undelivered qualified lead.
 * partial15: $6,450 at signing, then $170 invoiced per delivered qualified lead ($9,000 at 15). No fee owed for undelivered leads.
 * Templates: DocuSeal 7724650 and 7724651. The 10-lead plans stay as step-down options.
 */
export const DOCUSEAL_UPFRONT_15_TEMPLATE_ID = 7724650;
export const DOCUSEAL_PARTIAL_15_TEMPLATE_ID = 7724651;
export const UPFRONT_15_AD_AND_SETUP_FUND = 6000;
export const PARTIAL_15_AD_AND_SETUP_FUND = 6450;
/** Leads per batch on the 15-lead plans. */
export const LEADS_PER_BATCH_15 = 15;

export const CONTRACT_PLANS = {
  upfront15: {
    label: "15 leads, upfront: $9,000",
    templateId: DOCUSEAL_UPFRONT_15_TEMPLATE_ID,
    paymentLink: "https://buy.stripe.com/28EaEX3sS27P1Wof1m4800a",
    paymentLinkId: "plink_1UtBtgEtRdOHgeyqvbnqfzvR",
    linkTotal: 9000,
    leadsPerBatch: 15,
    kind: "upfront",
  },
  partial15: {
    label: "15 leads, partial: $6,450 + $170 per lead",
    templateId: DOCUSEAL_PARTIAL_15_TEMPLATE_ID,
    paymentLink: "https://buy.stripe.com/8x228r9Rg8wd44w5qM4800b",
    paymentLinkId: "plink_1UtBtmEtRdOHgeyqPyhQs4fr",
    linkTotal: 6450,
    leadsPerBatch: 15,
    kind: "partial",
  },
  upfront: {
    label: "10 leads, upfront: $6,000",
    templateId: DOCUSEAL_TEMPLATE_ID,
    paymentLink: "https://buy.stripe.com/dRmdR97J8cMtcB2bPa48008",
    paymentLinkId: "plink_1Ut1WpEtRdOHgeyqUF4BKjli",
    linkTotal: 6000,
    leadsPerBatch: 10,
    kind: "upfront",
  },
  partial: {
    label: "10 leads, partial: $4,300 + $170 per lead",
    templateId: DOCUSEAL_PARTIAL_TEMPLATE_ID,
    paymentLink: "https://buy.stripe.com/9B69AT9Rg13LfNe4mI48009",
    paymentLinkId: "plink_1Ut1WuEtRdOHgeyqGHmluuP2",
    linkTotal: 4300,
    leadsPerBatch: 10,
    kind: "partial",
  },
  reduced: {
    label: "Reduced (legacy): $5,500",
    templateId: REDUCED_PLAN_SETUP.templateId,
    paymentLink: REDUCED_PLAN_SETUP.paymentLink,
    paymentLinkId: REDUCED_PLAN_SETUP.paymentLinkId,
    linkTotal: 5500,
    leadsPerBatch: 10,
    kind: "reduced",
  },
} as const;

/** Selectable plans on the contract screen: 15-lead plans first. The retired reduced plan is not selectable. */
export const PLAN_ORDER: ContractPlan[] = (Object.keys(CONTRACT_PLANS) as ContractPlan[]).filter((plan) => plan !== "reduced");
/** The plan a draft falls back to when none is stored. */
export const DEFAULT_PLAN: ContractPlan = "upfront15";

export function planKind(plan: ContractPlan) {
  return CONTRACT_PLANS[plan].kind;
}

export function isPartialPlan(plan: ContractPlan) {
  return planKind(plan) === "partial";
}

export function isUpfrontPlan(plan: ContractPlan) {
  return planKind(plan) === "upfront";
}

/** Refund line shown on upfront plans, using that plan's batch size. */
export function upfrontRefundRule(plan: ContractPlan) {
  const n = CONTRACT_PLANS[plan].leadsPerBatch;
  return "If fewer than " + n + " qualified leads are delivered within 60 days, Baycrest refunds $200 for each missing lead.";
}
export type ContractPlan = keyof typeof CONTRACT_PLANS;

export function isContractPlan(value: unknown): value is ContractPlan {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(CONTRACT_PLANS, value);
}

/** The retired plan can only stay on a draft that already uses it. */
export function canChoosePlan(plan: unknown, current: unknown): plan is ContractPlan {
  return isContractPlan(plan) && (PLAN_ORDER.includes(plan) || (plan === "reduced" && current === "reduced"));
}

export const PLAN_NOT_READY = "The $5,500 contract isn't ready to send yet.";

/** False until the plan has both its own DocuSeal template and its own Stripe link. */
export function isPlanReady(plan: ContractPlan, setup: { templateId: number | null; paymentLink: string } = CONTRACT_PLANS[plan]) {
  return setup.templateId !== null && setup.paymentLink.trim() !== "";
}

/** Stripe Payment Link client_reference_id: letters, digits, dashes, underscores, up to 200 chars. */
const CLIENT_REFERENCE_ID = /^[A-Za-z0-9_-]{1,200}$/;

function stripePlanFor(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return Object.values(CONTRACT_PLANS).find((plan) => plan.paymentLinkId === trimmed || plan.paymentLink === trimmed);
}

/**
 * Canonical buy.stripe.com URL for a stored link, a tagged checkout URL, or a live `plink_...` ID.
 * Query strings are ignored so `client_reference_id` does not break plan or amount checks.
 */
export function canonicalPaymentLink(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const known = stripePlanFor(trimmed);
  if (known) return known.paymentLink;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return trimmed;
    url.hash = "";
    url.search = "";
    const base = url.toString().replace(/\/$/, "");
    return stripePlanFor(base)?.paymentLink ?? base;
  } catch {
    return trimmed;
  }
}

/** True for https://buy.stripe.com/... checkout URLs. */
export function isStripeCheckoutUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && url.hostname === "buy.stripe.com";
  } catch {
    return false;
  }
}

/**
 * Tags a buy.stripe.com URL with this contract's ID so checkout.session.completed can match it
 * even when the firm pays with a different billing email. Existing query params are kept.
 */
export function withClientReferenceId(link: string, contractId: string) {
  const trimmed = link.trim();
  const id = contractId.trim();
  if (!trimmed || !CLIENT_REFERENCE_ID.test(id) || !isStripeCheckoutUrl(trimmed)) return trimmed;
  const url = new URL(trimmed);
  url.searchParams.set("client_reference_id", id);
  return url.toString();
}

/** True when a plan's own Stripe link would charge the wrong amount: the other plan's link, or a changed total. */
export function wrongPaymentLink(link: string, plan: ContractPlan, due: number) {
  const canonical = canonicalPaymentLink(link);
  const match = Object.values(CONTRACT_PLANS).find((p) => p.paymentLink && p.paymentLink === canonical);
  return Boolean(match) && (match!.paymentLink !== CONTRACT_PLANS[plan].paymentLink || match!.linkTotal !== due);
}
/** Prefilled on new drafts. Brighton fills the bracketed parts per firm. Schedule A's lead-in ends "all of the following criteria agreed with the Firm:". */
export const DEFAULT_QUALIFICATION_CRITERIA =
  "(1) Was injured in an accident. (2) Says they were not at fault. (3) Does not already have a lawyer for the matter. (4) Is located in [Firm's states]. (5) Has a case type within [Firm's case types]. (6) Had the incident within [timeframe].";

export type DraftTerms = {
  firmName: string;
  firmAddress: string;
  state: string;
  signerName: string;
  signerTitle: string;
  signerEmail: string;
  signerPhone: string;
  effectiveDate: string | null;
  startDate: string;
  batches: number;
  consultationsPerBatch: number;
  pricePerConsultation: number;
  paymentLink: string;
  exclusivityArea: string;
  specialTerms: string;
  qualificationCriteria: string;
};

/** Fields Brighton edits in the panel, in the order they show. */
export const EDITABLE_KEYS = [
  "firmName",
  "firmAddress",
  "state",
  "signerName",
  "signerTitle",
  "signerEmail",
  "signerPhone",
  "effectiveDate",
  "startDate",
  "batches",
  "consultationsPerBatch",
  "pricePerConsultation",
  "paymentLink",
  "exclusivityArea",
  "specialTerms",
  "qualificationCriteria",
] as const satisfies readonly (keyof DraftTerms)[];

type InquiryLike = {
  name: string | null;
  email: string | null;
  phone: string | null;
  firm: string | null;
  formAnswers?: Record<string, unknown> | null;
};

function text(value: unknown) {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function answerMatching(answers: Record<string, unknown> | null | undefined, pattern: RegExp) {
  if (!answers) return "";
  for (const [key, value] of Object.entries(answers)) {
    if (pattern.test(key)) {
      const found = text(value);
      if (found) return found;
    }
  }
  return "";
}

/** "owner_/_partner" style Meta answers read better with spaces. */
function tidyAnswer(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|[\s/])([a-z])/g, (_, lead: string, letter: string) => lead + letter.toUpperCase());
}

/** Whatever the inquiry already knows about the firm and signer. */
export function prefillFromInquiry(inquiry: InquiryLike) {
  const answers = inquiry.formAnswers ?? {};
  const firm = text(inquiry.firm) || answerMatching(answers, /^(law_?)?firm(_name)?$|^company(_name)?$/i);
  const title = answerMatching(answers, /(^|_)(role|title|job_title|position)($|_)/i);
  const state = answerMatching(answers, /^(state|state_of_practice|province)$/i);
  const address = answerMatching(answers, /^(firm_)?(street_)?address$/i);
  return {
    firmName: firm,
    signerName: text(inquiry.name),
    signerEmail: text(inquiry.email),
    signerPhone: text(inquiry.phone),
    signerTitle: title ? tidyAnswer(title) : "",
    state,
    firmAddress: address,
  };
}

export function inquiryTitle(row: { name: string | null; email?: string | null; phone?: string | null }) {
  return row.name || row.email || row.phone || "Unnamed inquiry";
}

export function clampInt(value: unknown, min: number, max: number, fallback: number) {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replaceAll(",", "").replace("$", "").trim());
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** The fund and lead fee written on the contract. The $5,500 plan has its own split and ignores the draft's stored fee. */
export function planSplit(terms: Pick<DraftTerms, "pricePerConsultation">, plan: ContractPlan) {
  if (plan === "reduced") {
    return { fund: REDUCED_PLAN_SETUP.adAndSetupFund, feePerLead: REDUCED_PLAN_SETUP.feePerLead };
  }
  if (plan === "partial") {
    return { fund: PARTIAL_AD_AND_SETUP_FUND, feePerLead: PARTIAL_FEE_PER_LEAD };
  }
  if (plan === "partial15") {
    return { fund: PARTIAL_15_AD_AND_SETUP_FUND, feePerLead: PARTIAL_FEE_PER_LEAD };
  }
  if (plan === "upfront15") {
    return { fund: UPFRONT_15_AD_AND_SETUP_FUND, feePerLead: terms.pricePerConsultation };
  }
  return { fund: DEFAULT_AD_AND_SETUP_FUND, feePerLead: terms.pricePerConsultation };
}

/** Due at signing. Upfront and reduced are the fund plus every lead fee; partial is the fund only, with lead fees invoiced later. */
export function totalDue(
  terms: Pick<DraftTerms, "batches" | "consultationsPerBatch" | "pricePerConsultation">,
  plan: ContractPlan = "upfront",
) {
  const { fund, feePerLead } = planSplit(terms, plan);
  const leadFees = isPartialPlan(plan) ? 0 : terms.consultationsPerBatch * feePerLead;
  return terms.batches * (fund + leadFees);
}

/** 5000 becomes "5,000". The template labels already say USD. */
export function formatAmount(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

export function formatUsd(value: number) {
  return `$${formatAmount(value)} USD`;
}

/** True while the criteria still holds a [placeholder] to fill for this firm. */
export function hasBracketedBlanks(value: string) {
  return /\[[^\]]+\]/.test(value);
}

export function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** http(s) URLs only, used for the firm's post-sign Stripe redirect. */
export function isHttpUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

type SubmitterField = { name: string; default_value: string; readonly?: boolean };

/** Baycrest role values, keyed by the exact DocuSeal template field names. */
export function baycrestFieldValues(terms: DraftTerms, effectiveDate: string, plan: ContractPlan = "upfront") {
  const { fund, feePerLead } = planSplit(terms, plan);
  const values: Record<string, string> = {
    "Firm Name": terms.firmName,
    "Firm Address": terms.firmAddress,
    State: terms.state,
    "Signer Name": terms.signerName,
    "Signer Title": terms.signerTitle,
    "Signer Email": terms.signerEmail,
    "Effective Date": effectiveDate,
    "Number of Batches": String(terms.batches),
    "Leads per Batch": String(terms.consultationsPerBatch),
    "Ad and Setup Fund": formatAmount(fund),
    "Fee per Lead": formatAmount(feePerLead),
    "Delivery Window": String(DEFAULT_DELIVERY_WINDOW_DAYS),
    "Total Due": formatAmount(totalDue(terms, plan)),
    "Payment Link": terms.paymentLink,
    "Special Terms": terms.specialTerms,
    "Qualification Criteria": terms.qualificationCriteria,
  };
  return values;
}

export type SubmissionRequest = {
  template_id: number;
  send_email: boolean;
  order: "preserved";
  name: string;
  submitters: {
    role: string;
    email: string;
    name?: string;
    send_email: boolean;
    external_id?: string;
    completed_redirect_url?: string;
    fields: SubmitterField[];
  }[];
};

/**
 * One submission, order preserved. Baycrest gets no email (Brighton signs from the CRM),
 * the Firm gets DocuSeal's email only after Baycrest completes.
 * Blank values are left out so DocuSeal shows the field empty for Brighton to fill.
 * Both signing dates are read only and fill in on the day each party signs.
 */
export function buildSubmissionRequest(input: {
  terms: DraftTerms;
  effectiveDate: string;
  draftId: string;
  baycrestEmail: string;
  baycrestName: string;
  plan?: ContractPlan;
}): SubmissionRequest {
  const plan = input.plan ?? "upfront";
  const { templateId } = CONTRACT_PLANS[plan];
  if (templateId === null || !isPlanReady(plan)) throw new Error(PLAN_NOT_READY);
  const terms = { ...input.terms, paymentLink: withClientReferenceId(input.terms.paymentLink, input.draftId) };
  const baycrestFields: SubmitterField[] = Object.entries(baycrestFieldValues(terms, input.effectiveDate, plan))
    .filter(([, value]) => value.trim() !== "")
    .map(([name, value]) => ({ name, default_value: value.trim(), readonly: false }));
  baycrestFields.push({ name: "Baycrest Date", default_value: "{{date}}", readonly: true });

  const firmFields: SubmitterField[] = [];
  if (terms.signerName.trim()) firmFields.push({ name: "Firm Signer Name", default_value: terms.signerName.trim() });
  firmFields.push({ name: "Firm Signature Date", default_value: "{{date}}", readonly: true });

  return {
    template_id: templateId,
    send_email: false,
    order: "preserved",
    name: `Services Agreement for ${terms.firmName.trim() || terms.signerName.trim() || terms.signerEmail.trim()}`,
    submitters: [
      {
        role: BAYCREST_ROLE,
        email: input.baycrestEmail,
        name: input.baycrestName,
        send_email: false,
        external_id: `baycrest-${input.draftId}`,
        fields: baycrestFields,
      },
      {
        role: FIRM_ROLE,
        email: terms.signerEmail.trim(),
        ...(terms.signerName.trim() ? { name: terms.signerName.trim() } : {}),
        send_email: true,
        external_id: `firm-${input.draftId}`,
        ...(isHttpUrl(terms.paymentLink) ? { completed_redirect_url: terms.paymentLink.trim() } : {}),
        fields: firmFields,
      },
    ],
  };
}

export type ContractStage =
  | "draft"
  | "awaiting_baycrest"
  | "sent_to_firm"
  | "firm_opened"
  | "signed"
  | "declined"
  | "expired"
  | "archived";

export const STAGE_LABEL: Record<ContractStage, string> = {
  draft: "Draft",
  awaiting_baycrest: "Waiting for your signature",
  sent_to_firm: "Sent to firm",
  firm_opened: "Firm opened it",
  signed: "Signed by both",
  declined: "Declined",
  expired: "Expired",
  archived: "Archived",
};

type StageInput = {
  docusealSubmissionId: number | null;
  docusealStatus: string | null;
  baycrestStatus: string | null;
  firmStatus: string | null;
  archivedAt: Date | string | null;
  completedAt: Date | string | null;
  declinedAt: Date | string | null;
};

export function contractStage(d: StageInput): ContractStage {
  if (!d.docusealSubmissionId) return "draft";
  if (d.completedAt || d.docusealStatus === "completed" || d.firmStatus === "completed") return "signed";
  if (d.declinedAt || d.docusealStatus === "declined") return "declined";
  if (d.archivedAt) return "archived";
  if (d.docusealStatus === "expired") return "expired";
  if (d.baycrestStatus !== "completed") return "awaiting_baycrest";
  if (d.firmStatus === "opened") return "firm_opened";
  return "sent_to_firm";
}

/** Sent submissions that still need a DocuSeal status check. */
export function needsStatusRefresh(d: StageInput) {
  const stage = contractStage(d);
  return stage === "awaiting_baycrest" || stage === "sent_to_firm" || stage === "firm_opened";
}

/** A sent submission that still counts. Archived, declined or expired ones can be started over. */
export function isLive(stage: ContractStage) {
  return stage === "awaiting_baycrest" || stage === "sent_to_firm" || stage === "firm_opened" || stage === "signed";
}

type ApiSubmitter = {
  role?: string;
  status?: string;
  embed_src?: string;
  completed_at?: string | null;
  opened_at?: string | null;
  declined_at?: string | null;
  sent_at?: string | null;
};

export type ApiSubmission = {
  id?: number;
  status?: string;
  archived_at?: string | null;
  completed_at?: string | null;
  combined_document_url?: string | null;
  audit_log_url?: string | null;
  documents?: { url?: string }[];
  submitters?: ApiSubmitter[];
};

function when(value: string | null | undefined) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Columns to write after reading a submission from the DocuSeal API. */
export function statusFromSubmission(sub: ApiSubmission) {
  const submitters = sub.submitters ?? [];
  const baycrest = submitters.find((s) => s.role === BAYCREST_ROLE);
  const firm = submitters.find((s) => s.role === FIRM_ROLE);
  const declined = when(baycrest?.declined_at) ?? when(firm?.declined_at);
  return {
    docusealStatus: sub.status ?? null,
    baycrestStatus: baycrest?.status ?? null,
    firmStatus: firm?.status ?? null,
    baycrestSignUrl: baycrest?.embed_src ?? null,
    firmSignUrl: firm?.embed_src ?? null,
    baycrestSignedAt: when(baycrest?.completed_at),
    firmViewedAt: when(firm?.opened_at),
    firmSignedAt: when(firm?.completed_at),
    completedAt: when(sub.completed_at) ?? (sub.status === "completed" ? when(firm?.completed_at) : null),
    declinedAt: declined,
    archivedAt: when(sub.archived_at),
    documentUrl: sub.combined_document_url || sub.documents?.[0]?.url || null,
  };
}

/** Pulls the submission id out of any DocuSeal webhook event. */
export function webhookSubmissionId(body: unknown): number | null {
  if (!body || typeof body !== "object") return null;
  const event = body as { event_type?: unknown; data?: unknown };
  const data = (event.data && typeof event.data === "object" ? event.data : {}) as Record<string, unknown>;
  const type = typeof event.event_type === "string" ? event.event_type : "";
  const nested = data.submission && typeof data.submission === "object" ? (data.submission as Record<string, unknown>) : null;
  const candidates = type.startsWith("submission.")
    ? [data.id, data.submission_id, nested?.id]
    : [data.submission_id, nested?.id];
  for (const c of candidates) {
    const n = typeof c === "number" ? c : typeof c === "string" && /^\d+$/.test(c) ? Number(c) : NaN;
    if (Number.isInteger(n) && n > 0) return n;
  }
  return null;
}
