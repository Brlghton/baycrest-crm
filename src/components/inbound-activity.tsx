import { useState, useSyncExternalStore } from "react";
import { updateCall } from "@/app/inquiries/log";
import {
  closingResults,
  type ClosingResult,
  outcomes,
  reached,
  type Attendance,
  type Call,
  type Activity,
} from "@/lib/inbound-metrics";
import { results } from "@/lib/triage";

const labels = {
  scheduled: "Scheduled",
  attended: "Attended",
  no_show: "No-show",
  cancelled: "Cancelled",
  rescheduled: "Rescheduled",
};
const noop = () => () => {};
export function useLocalTime() {
  return useSyncExternalStore(
    noop,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "UTC",
  );
}
function local(t: number | null, zone: string) {
  if (!t) return "";
  const d = new Date(t);
  return new Date(t - (zone === "UTC" ? 0 : d.getTimezoneOffset() * 60000)).toISOString().slice(0, 16);
}
export function appointment(t: number, zone: string) {
  return new Date(t).toLocaleString("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}
type Save = (action: () => Promise<{ ok: boolean }>) => Promise<void>;
type Props = {
  editing?: string;
  lead: Activity & { id: string };
  busy: boolean;
  save: Save;
  zone: string;
  now: number;
};
export function CallEditor({ call, lead, busy, save, zone, now }: Props & { call: Call }) {
  const booked = call.result === "booked";
  const [attendance, setAttendance] = useState<Attendance>(call.attendance ?? "scheduled");
  return (
    <form
      className="ib-edit"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        const triage = fields.get("triage");
        const time = booked ? Date.parse(String(fields.get("time"))) : null;
        void save(() =>
          updateCall(
            lead.id,
            call.id,
            triage === "unknown" ? null : triage === "yes",
            time,
            booked ? attendance : null,
            booked && attendance === "attended"
              ? ((fields.get("closingResult") || null) as ClosingResult | null)
              : null,
          ),
        );
      }}
    >
      <b>{results[call.result][0]}</b> {call.when}
      <label>
        Triage
        <select name="triage" defaultValue={call.triage == null ? "unknown" : call.triage ? "yes" : "no"}>
          <option value="unknown">Unknown</option>
          <option value="yes">Completed</option>
          <option value="no">Not completed</option>
        </select>
      </label>
      {booked && (
        <>
          <label>
            Closing call ({zone})
            <input
              required
              name="time"
              type="datetime-local"
              defaultValue={local(call.closing, zone)}
              max={["attended", "no_show"].includes(attendance) ? local(now, zone) : undefined}
            />
          </label>
          <label>
            Attendance
            <select value={attendance} onChange={(e) => setAttendance(e.target.value as Attendance)}>
              {outcomes.map((o) => (
                <option value={o} key={o}>
                  {labels[o]}
                </option>
              ))}
            </select>
          </label>
          {attendance === "attended" && (
            <label>
              Closing outcome
              <select name="closingResult" defaultValue={call.closingResult ?? ""}>
                <option value="">Select outcome</option>
                {closingResults.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
          )}
          <small>
            To move the call, change its time and keep Scheduled. Use Rescheduled if the new time is still
            unknown.
          </small>
        </>
      )}
      <button disabled={busy}>Save outcome</button>
    </form>
  );
}
export function InboundActivity(props: Props) {
  const { lead, zone } = props;
  return (
    <>
      {lead.calls.map((c) =>
        c.result === "booked" && c.id !== props.editing ? (
          <details key={c.id} open={!c.attendance || c.attendance === "scheduled"}>
            <summary className="cursor-pointer font-medium">
              {c.attendance
                ? "Closing call (" + (c.closingResult || labels[c.attendance]) + ")"
                : "Record closing call attendance"}
            </summary>
            <CallEditor {...props} call={c} key={zone} />
          </details>
        ) : null,
      )}
      {lead.calls.some((c) => c.result !== "booked") && (
        <details>
          <summary className="cursor-pointer">Triage history</summary>
          {lead.calls
            .filter((c) => c.result !== "booked")
            .map((c) =>
              reached(c.result) ? (
                <CallEditor {...props} call={c} key={c.id} />
              ) : (
                <p key={c.id}>
                  {results[c.result][0]} {c.when}
                </p>
              ),
            )}
        </details>
      )}
    </>
  );
}
