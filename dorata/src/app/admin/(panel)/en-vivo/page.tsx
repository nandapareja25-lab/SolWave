import { requireAdmin } from "@/server/admin/auth";
import { PageHeader } from "@/components/admin/ui";
import { AnalyticsTabs } from "@/components/admin/live/AnalyticsTabs";
import { LiveView } from "@/components/admin/live/LiveView";

export const metadata = { title: "En vivo" };

export default async function LivePage() {
  await requireAdmin("admin");
  return (
    <>
      <PageHeader title="Analítica" eyebrow="Tienda en línea" />
      <AnalyticsTabs active="live" />
      <LiveView />
    </>
  );
}
