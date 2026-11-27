import { ContractBridge } from "@/components/contract-bridge";
import { InquiriesDesk } from "@/components/inquiries-desk";
import { PageHeader } from "@/components/panel";
import { listInquiries } from "@/db/queries";
import { appTimeZone, formatWhen } from "@/lib/dates";
import { leadTitle } from "@/lib/text";

export default async function InquiriesPage() {
  const rows = await listInquiries({});
  const zone = appTimeZone();
  return (
    <div>
      <PageHeader title="Inquiries" />
      <InquiriesDesk inquiries={rows} zone={zone} />
      <ContractBridge
        rows={rows.map((r) => ({
          id: r.id,
          title: leadTitle(r),
          when: formatWhen(r.createdAt, zone),
          email: r.email ?? "",
          phone: r.phone ?? "",
        }))}
      />
    </div>
  );
}
