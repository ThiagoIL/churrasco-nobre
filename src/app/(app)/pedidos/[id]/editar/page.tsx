import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/auth";
import { catalogItems } from "@/lib/catalog";
import { featureOn } from "@/lib/features";
import { centsToInput, qtyToInput } from "@/lib/money";
import { orderTitle } from "@/lib/order-utils";
import { Card, PageHeader } from "@/components/ui/primitives";
import { OrderForm } from "@/app/(app)/pedidos/order-form";
import { DeleteOrderCard } from "@/app/(app)/pedidos/delete-order-card";

export const metadata: Metadata = { title: "Editar pedido" };
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  await requireModule("PEDIDOS", "EDIT");
  const { id } = await params;
  if (!uuidRe.test(id)) notFound();
  const order = await db.order.findUnique({ where: { id }, include: { items: true } });
  if (!order || order.deletedAt) notFound();

  const header = <PageHeader title="Editar pedido" description={orderTitle(order)} back={{ href: `/pedidos/${id}`, label: "Pedido" }} />;

  // pedido cancelado não se altera; só dá para excluí-lo
  if (order.status === "CANCELED") {
    return (
      <>
        {header}
        <div className="max-w-3xl space-y-5">
          <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">Este pedido está cancelado e não pode ser editado.</p>
          <DeleteOrderCard id={order.id} number={order.number} paid={false} />
        </div>
      </>
    );
  }

  const paid = order.status === "PAID";
  const customersEnabled = await featureOn("CLIENTES");
  const [items, customers, tables, attendants, methods] = await Promise.all([
    catalogItems({ sellable: true }),
    customersEnabled ? db.customer.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
    db.diningTable.findMany({ where: { active: true }, select: { name: true } }),
    // o atendente do pedido continua escolhível mesmo se foi desativado depois
    db.attendant.findMany({ where: { OR: [{ active: true }, { id: order.attendantId ?? undefined }] }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    paid ? db.paymentMethod.findMany({ where: { OR: [{ active: true }, { id: order.paymentMethodId ?? undefined }] }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
  ]);
  const tableNames = tables.map((t) => t.name).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  // itens do pedido que saíram de venda continuam disponíveis para edição
  const known = new Set(items.map((i) => i.id));
  const missing = order.items.filter((l) => !known.has(l.itemId));
  if (missing.length) {
    const extra = await db.item.findMany({ where: { id: { in: missing.map((m) => m.itemId) } } });
    for (const i of extra) items.push({ id: i.id, name: i.name, unit: i.unit, groupName: i.groupName, code: i.code, priceCents: i.priceCents, costCents: i.costCents, stockMilli: i.stockQtyMilli, trackStock: i.trackStock });
  }

  return (
    <>
      {header}
      <div className="max-w-5xl space-y-6">
        {paid && (
          <p className="rounded-xl border border-gold-400/50 bg-gold-50 px-4 py-3 text-sm">
            Este pedido já foi pago. Ao salvar, a receita no financeiro e o estoque são ajustados ao novo valor.
          </p>
        )}
        <OrderForm
          items={items} customers={customers} tables={tableNames} attendants={attendants} customersEnabled={customersEnabled}
          paid={paid ? { methods, paymentMethodId: order.paymentMethodId ?? "", discount: order.discountCents ? centsToInput(order.discountCents) : "" } : undefined}
          initial={{
            id: order.id, channel: order.channel === "DELIVERY" ? "DELIVERY" : "TABLE", tableLabel: order.tableLabel ?? "", attendantId: order.attendantId ?? "", customerId: order.customerId ?? "",
            customerName: order.customerName ?? "", phone: order.phone ?? "", address: order.address ?? "",
            freight: order.freightCents ? centsToInput(order.freightCents) : "", note: order.note ?? "",
            lines: order.items.map((l) => ({ itemId: l.itemId, qty: qtyToInput(l.qtyMilli) })),
          }}
        />
        <DeleteOrderCard id={order.id} number={order.number} paid={paid} />
      </div>
    </>
  );
}
