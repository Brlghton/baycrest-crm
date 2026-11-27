import "server-only";

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { twilioConfig } from "./twilio";

const KEY = "intake_sms_enabled";

/** The switch in the CRM. Defaults to OFF. INTAKE_SMS_FORCE_OFF=1 in Vercel overrides it. */
export async function intakeSwitchOn() {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, KEY)).limit(1);
  return row?.value === true;
}

export async function setIntakeSwitch(on: boolean) {
  await db
    .insert(appSettings)
    .values({ key: KEY, value: on, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: sql`excluded.value`, updatedAt: new Date() } });
}

export function forcedOff() {
  return process.env.INTAKE_SMS_FORCE_OFF === "1";
}

export async function intakeStatus() {
  const cfg = twilioConfig();
  const switchOn = await intakeSwitchOn();
  const forced = forcedOff();
  return {
    switchOn,
    forcedOff: forced,
    missing: cfg.missing,
    active: switchOn && !forced && cfg.ready,
  };
}
