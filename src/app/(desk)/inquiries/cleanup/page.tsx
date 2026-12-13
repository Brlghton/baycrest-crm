import { sql } from "@/db";
import { requireSession } from "@/lib/auth";
import { isUuid } from "@/lib/text";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

async function erase(form: FormData) {
  "use server";
  await requireSession();
  const ids = [...new Set(form.getAll("lead").map(String))];
  if (ids.length !== 3 || !ids.every(isUuid) || form.get("confirmation") !== "DELETE") {
    throw new Error("Check selection");
  }
  const audit = await sql.begin(async tx => {
    const rows = await tx`select id from inquiries where id in ${tx(ids)} for update`;
    if (rows.length !== ids.length) throw new Error("Refresh selection");
    const [matches] = await tx`
      with contacts as (
        select email,phone from inquiries where id in ${tx(ids)}
        union all select null,sms_phone from inquiries where id in ${tx(ids)}
        union all select signer_email,signer_phone from contract_drafts where inquiry_id in ${tx(ids)}
      ), keys as (
        select lower(trim(email)) as email, right(regexp_replace(phone,'[^0-9]','','g'),10) as phone from contacts
      ), others as (
        select 'outreach' as category,email,phone from prospects
        union all select 'calls',email,phone from cold_call_leads
        union all select 'optouts',null,phone from sms_opt_outs
        union all select 'texts',null,to_phone from sms_messages where inquiry_id is null
        union all select 'texts',null,from_phone from sms_messages where inquiry_id is null
      )
      select count(*) filter(where category='outreach') as outreach,
        count(*) filter(where category='calls') as calls,
        count(*) filter(where category='optouts') as optouts,
        count(*) filter(where category='texts') as texts
      from others o where exists (select 1 from keys k where
        (k.email <> '' and lower(trim(o.email))=k.email) or
        (length(k.phone)>=7 and right(regexp_replace(o.phone,'[^0-9]','','g'),10)=k.phone))`;
    const removed = await tx`delete from inquiries where id in ${tx(ids)} returning id`;
    const [remaining] = await tx`select
      (select count(*) from inquiries where id in ${tx(ids)}) +
      (select count(*) from contract_drafts where inquiry_id in ${tx(ids)}) +
      (select count(*) from sms_messages where inquiry_id in ${tx(ids)}) as total`;
    if (removed.length !== ids.length || Number(remaining.total)) throw new Error("Incomplete removal");
    return matches;
  });
  revalidatePath("/inquiries");
  revalidatePath("/contracts", "layout");
  redirect("/inquiries/cleanup?result=" + [audit.outreach,audit.calls,audit.optouts,audit.texts].join("-"));
}

export default async function Cleanup({ searchParams }: { searchParams: Promise<{result?: string}> }) {
  await requireSession();
  const { result } = await searchParams;
  const leads = await sql`select i.id,i.name,d.firm_name from inquiries i left join contract_drafts d on d.inquiry_id=i.id order by i.created_at desc`;
  return <main className="mx-auto grid max-w-xl gap-5">
    <h1>Permanent CRM deletion</h1>
    {result && <p>Other matches (outreach, calls, opt-outs, unlinked texts) {result}</p>}
    <p>Remaining inquiries {leads.length}</p>
    {leads.length > 0 && <form action={erase} className="grid gap-5">
      {leads.map(row => <label key={row.id}><input type="checkbox" name="lead" value={row.id} /> {row.name} {row.firm_name} {row.id.slice(-6)}</label>)}
      <label>Type DELETE to permanently erase three selected inquiries, linked contracts and messages
        <input name="confirmation" required pattern="DELETE" className="block border p-2" />
      </label>
      <button className="rounded-xl bg-red-800 p-3 text-white">Permanently delete selected records</button>
    </form>}
  </main>;
}
