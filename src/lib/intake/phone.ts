import { zonesForAreaCode } from "./area-codes";

/** U.S. numbers only. Returns +1NXXNXXXXXX or null. */
export function toUsE164(value: string | null | undefined): string | null {
  if (!value) return null;
  let digits = value.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
  const npa = digits.slice(0, 3);
  if (!zonesForAreaCode(npa)) return null; // not a U.S. geographic area code (Canada, toll free, etc.)
  return `+1${digits}`;
}

/** Any NANP number, used to match inbound texts and Brighton's own phone. */
export function toNanpE164(value: string | null | undefined): string | null {
  if (!value) return null;
  let digits = value.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  return `+1${digits}`;
}

export function zonesForPhone(e164: string): string[] | null {
  const digits = e164.replace(/\D/g, "");
  const npa = digits.length === 11 ? digits.slice(1, 4) : digits.slice(0, 3);
  return zonesForAreaCode(npa);
}
