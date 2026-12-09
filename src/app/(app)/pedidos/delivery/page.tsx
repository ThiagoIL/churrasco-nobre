import type { Metadata } from "next";
import Link from "next/link";
import { MapPin, Phone, Smartphone, Store } from "lucide-react";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/auth";
import { startOfDayInstant, todayString } from "@/lib/dates";
import { formatMoney, formatQty } from "@/lib/money";
import { timeAgo } from "@/lib/order-utils";
import { DELIVERY_STAGE_LABELS, stageLabel } from "@/lib/labels";
import { Badge, LinkButton, PageHeader } from "@/components/ui/primitives";
import { ButtonForm } from "@/components/ui/form-kit";
import { AutoRefresh } from "@/components/auto-refresh";
import { NewOrderAlert } from "@/app/(app)/pedidos/delivery/new-order-alert";
import { setDeliveryStageAction } from "@/app/(app)/pedidos/actions";

export const metadata: Metadata = { title: "Delivery" };

type Stage = keyof typeof DELIVERY_STAGE_LABELS;
const COLUMNS: { stage: Stage; title: string; next: Stage | null; tone: string }[] = [
  { stage: "RECEIVED", title: "Novo", next: "PREPARING", tone: "bg-amber-400" },
  { stage: "PREPARING", title: "Em preparo", next: "ON_THE_WAY", tone: "bg-gold-500" },
  { stage: "ON_THE_WAY", title: "Saiu / pronto", next: "DELIVERED", tone: "bg-blue-400" },
  { stage: "DELIVERED", title: "Concluídos hoje", next: null, tone: "bg-emerald-500" },
];
/** Texto do botão que leva o pedido para a próxima etapa, conforme seja entrega ou retirada. */
const ADVANCE: Record<Stage, { delivery: string; pickup: string }> = {
  RECEIVED: { delivery: "Aceitar e preparar", pickup: "Aceitar e preparar" },
  PREPARING: { delivery: "Saiu para entrega", pickup: "Pronto para retirada" },
  ON_THE_WAY: { delivery: "Marcar como entregue", pickup: "Marcar como retirado" },
  DELIVERED: { delivery: "", pickup: "" },
};

export default async function DeliveryPage() {
  const { canEdit } = await requireModule("PEDIDOS");
  const orders = await db.order.findMany({
    where: {
      channel: "DELIVERY",
      deletedAt: null,
      status: { not: "CANCELED" },
      OR: [
        { deliveryStage: { in: ["RECEIVED", "PREPARING", "ON_THE_WAY"] } },
        { deliveryStage: null, status: "OPEN" },
        { deliveryStage: "DELIVERED", updatedAt: { gte: startOfDayInstant(todayString()) } },
      ],
    },
    orderBy: { createdAt: "asc" },
    include: { items: { orderBy: { name: "asc" } } },
  });
  const stageOf = (o: (typeof orders)[number]): Stage => o.deliveryStage ?? "RECEIVED";
  const now = new Date();
  const incoming = orders.filter((o) => stageOf(o) === "RECEIVED").length;
  const unpaidDelivered = orders.filter((o) => stageOf(o) === "DELIVERED" && o.status === "OPEN").length;

  return (
    <>
      <AutoRefresh seconds={20} />
      <NewOrderAlert count={incoming} />
      <PageHeader
        title="Delivery"
        description="Pedidos de entrega e retirada, inclusive os que chegam pelo cardápio online. A tela se atualiza sozinha."
        actions={canEdit && <LinkButton href="/pedidos/novo?tipo=delivery" variant="outline">Novo pedido de delivery</LinkButton>}
      />
      {unpaidDelivered > 0 && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {unpaidDelivered} {unpaidDelivered === 1 ? "pedido entregue ainda não foi recebido" : "pedidos entregues ainda não foram recebidos"}: abra o pedido e use “Fechar e receber”.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => stageOf(o) === col.stage);
          return (
            <section key={col.stage} aria-label={col.title} className="rounded-xl border border-line bg-surface/60 p-3">
              <h2 className="mb-3 flex items-center justify-between text-sm font-semibold uppercase tracking-wide text-muted">
                <span className="flex items-center gap-2"><span className={`size-2.5 rounded-full ${col.tone}`} aria-hidden />{col.title}</span>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs text-ink ring-1 ring-black/5">{list.length}</span>
              </h2>
              {list.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-muted">Nenhum pedido.</p>
              ) : (
                <ul className="space-y-3">
                  {list.map((o) => (
                    <li key={o.id} className="card p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold leading-tight">{o.customerName ?? "Cliente"}</p>
                          <p className="text-xs text-muted">Nº {o.number} · {timeAgo(o.createdAt, now)}</p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {o.origin === "ONLINE" && <Badge tone="blue"><Smartphone className="mr-1 inline size-3" />Online</Badge>}
                          {o.pickup && <Badge tone="gold"><Store className="mr-1 inline size-3" />Retirada</Badge>}
                          <Badge tone={o.status === "PAID" ? "green" : "amber"}>{o.status === "PAID" ? "Pago" : "A receber"}</Badge>
                        </div>
                      </div>

                      <ul className="mt-2 space-y-0.5 text-sm">
                        {o.items.map((l) => <li key={l.id}><span className="tabular-nums">{formatQty(l.qtyMilli)}×</span> {l.name}</li>)}
                      </ul>
                      {o.note && <p className="mt-1.5 rounded bg-gold-50 px-2 py-1 text-xs">Obs.: {o.note}</p>}

                      <div className="mt-2 space-y-1 text-xs text-muted">
                        {col.stage !== "RECEIVED" && <p className="font-medium text-ink">{stageLabel(stageOf(o), o.pickup)}</p>}
                        {o.address && (
                          <p className="flex gap-1.5">
                            <MapPin className="mt-0.5 size-3.5 shrink-0" />
                            <a className="underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}`}>{o.address}</a>
                          </p>
                        )}
                        {o.phone && <p className="flex items-center gap-1.5"><Phone className="size-3.5 shrink-0" /><a className="underline" href={`tel:${o.phone.replace(/[^\d+]/g, "")}`}>{o.phone}</a></p>}
                        {o.onlinePayment && <p>{o.onlinePayment}</p>}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <span className="font-semibold tabular-nums text-brand-700">{formatMoney(o.totalCents)}</span>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Link href={`/pedidos/${o.id}`} className="btn btn-ghost btn-sm">{o.status === "OPEN" ? "Receber" : "Abrir"}</Link>
                          {canEdit && col.next && (
                            <ButtonForm action={setDeliveryStageAction} fields={{ id: o.id, stage: col.next }} variant="primary">{o.pickup ? ADVANCE[col.stage].pickup : ADVANCE[col.stage].delivery}</ButtonForm>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
