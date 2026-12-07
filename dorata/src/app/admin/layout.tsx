import type { Metadata, Viewport } from "next";
import { fontVariables } from "@/lib/fonts";
import { SvgDefs } from "@/components/brand/SvgDefs";
import "../globals.css";


export const metadata: Metadata = {
  title: { default: "Panel · Maxlo", template: "%s · Panel Maxlo" },
  robots: { index: false, follow: false },
  // App del panel en la pantalla de inicio (necesario para los avisos de pedidos en iPhone).
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "MAXLO", statusBarStyle: "default" },
  icons: { apple: "/admin-icon-180.png" },
};
export const viewport: Viewport = { themeColor: "#FFFFFF", width: "device-width", initialScale: 1 };

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO" className={`${fontVariables} panel`}>
      <body className="min-h-dvh bg-ivory text-ink antialiased">
        <SvgDefs />
        {children}
      </body>
    </html>
  );
}
