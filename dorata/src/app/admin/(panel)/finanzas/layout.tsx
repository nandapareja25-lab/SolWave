import { FinanceTabs } from "@/components/admin/FinanceTabs";
import { FinanceHeader } from "@/components/admin/FinanceHeader";
import { requireAdmin } from "@/server/admin/auth";

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin("admin");
  return (
    <>
      <FinanceHeader />
      <FinanceTabs />
      {children}
    </>
  );
}
