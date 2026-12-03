import { FinanceTabs } from "@/components/admin/FinanceTabs";
import { PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/server/admin/auth";

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin("admin");
  return (
    <>
      <PageHeader title="Finanzas" eyebrow="Solo lo ves tú" />
      <FinanceTabs />
      {children}
    </>
  );
}
