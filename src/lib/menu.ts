import "server-only";
import { db } from "@/lib/db";
import { loadSettings } from "@/lib/access";

export type MenuItem = { id: string; name: string; description: string | null; priceCents: number; photo: string | null };
export type MenuGroup = { name: string; items: MenuItem[] };

export type MenuView =
  | { available: false; companyName: string; reason: "OFF" | "BLOCKED" }
  | {
      available: true;
      companyName: string;
      /** false = fechado: o cliente vê o cardápio, mas não consegue pedir. */
      open: boolean;
      notice: string | null;
      phone: string | null;
      freightCents: number;
      minOrderCents: number;
      groups: MenuGroup[];
      methods: { id: string; name: string }[];
    };

/** Cardápio público: itens vendidos, ativos e marcados para o cardápio online, agrupados e em ordem. */
export async function loadMenu(): Promise<MenuView> {
  const settings = await loadSettings();
  if (!settings.features.includes("CARDAPIO_ONLINE")) return { available: false, companyName: settings.companyName, reason: "OFF" };
  if (settings.blocked) return { available: false, companyName: settings.companyName, reason: "BLOCKED" };

  const [config, items, methods] = await Promise.all([
    db.systemSettings.findUnique({ where: { id: "singleton" } }),
    db.item.findMany({
      where: { active: true, sellable: true, showOnline: true },
      orderBy: [{ groupName: "asc" }, { name: "asc" }],
      select: { id: true, name: true, groupName: true, menuDescription: true, priceCents: true, photo: { select: { updatedAt: true } } },
    }),
    db.paymentMethod.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const byGroup = new Map<string, MenuItem[]>();
  for (const i of items) {
    const group = i.groupName?.trim() || "Outros";
    const list = byGroup.get(group) ?? [];
    list.push({ id: i.id, name: i.name, description: i.menuDescription, priceCents: i.priceCents, photo: i.photo ? `/cardapio/foto/${i.id}?v=${i.photo.updatedAt.getTime()}` : null });
    byGroup.set(group, list);
  }
  const groups = [...byGroup.entries()]
    .map(([name, list]) => ({ name, items: list }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  return {
    available: true,
    companyName: settings.companyName,
    open: config?.menuOpen ?? true,
    notice: config?.menuNotice ?? null,
    phone: config?.menuPhone ?? null,
    freightCents: config?.menuFreightCents ?? 0,
    minOrderCents: config?.menuMinOrderCents ?? 0,
    groups,
    methods,
  };
}
