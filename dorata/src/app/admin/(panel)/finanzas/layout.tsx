import { FinanceTabs } from "@/components/admin/FinanceTabs";
import { PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/server/admin/auth";

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin("admin");
  return (
    <>
      <PageHeader title="Finanzas" eyebrow="Solo lo ves tú" description="Lo que te cuesta cada pieza, a cuánto venderla y cuánto ganas." />
      <FinanceTabs />
      {children}
    </>
  );
}
