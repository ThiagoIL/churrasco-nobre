import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/auth";
import { catalogItems } from "@/lib/catalog";
import { featureOn } from "@/lib/features";
import { PageHeader } from "@/components/ui/primitives";
import { OrderForm } from "@/app/(app)/pedidos/order-form";

export const metadata: Metadata = { title: "Novo pedido" };

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireModule("PEDIDOS", "EDIT");
  const defaultChannel = (await searchParams).tipo === "delivery" ? "DELIVERY" : undefined;
  const customersEnabled = await featureOn("CLIENTES");
  const [items, customers, tables, attendants] = await Promise.all([
    catalogItems({ sellable: true }),
    customersEnabled ? db.customer.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
    db.diningTable.findMany({ where: { active: true }, select: { name: true } }),
    db.attendant.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const tableNames = tables.map((t) => t.name).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  return (
    <>
      <PageHeader title="Novo pedido" back={{ href: "/pedidos", label: "Pedidos" }} />
      <div className="max-w-5xl"><OrderForm items={items} customers={customers} tables={tableNames} attendants={attendants} customersEnabled={customersEnabled} defaultChannel={defaultChannel} /></div>
    </>
  );
}
