import type { AdminRole } from "@/server/admin/auth";

export type NavItem = { href: string; label: string; icon: string; min: AdminRole; phase?: string };

/** Menú del panel (orden pedido por la dueña). `phase` = sección aún en construcción. */
export const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Inicio", icon: "LayoutDashboard", min: "staff" },
  { href: "/admin/productos", label: "Productos", icon: "Gem", min: "staff" },
  { href: "/admin/categorias", label: "Categorías", icon: "Tags", min: "staff" },
  { href: "/admin/colecciones", label: "Colecciones", icon: "Layers", min: "staff" },
  { href: "/admin/inventario", label: "Inventario", icon: "Boxes", min: "staff" },
  { href: "/admin/pedidos", label: "Pedidos", icon: "ShoppingBag", min: "staff" },
  { href: "/admin/clientes", label: "Clientas", icon: "Users", min: "staff" },
  { href: "/admin/garantias", label: "Garantías", icon: "ShieldCheck", min: "staff" },
  { href: "/admin/mensajes", label: "Mensajes", icon: "Mail", min: "staff" },
  { href: "/admin/automatizaciones", label: "Correos automáticos", icon: "MailCheck", min: "admin" },
  { href: "/admin/descuentos", label: "Descuentos", icon: "Percent", min: "admin" },
  { href: "/admin/finanzas", label: "Finanzas", icon: "Wallet", min: "admin" },
  { href: "/admin/analitica", label: "Analítica", icon: "LineChart", min: "admin" },
  { href: "/admin/configuracion", label: "Configuración", icon: "Settings", min: "admin" },
];
