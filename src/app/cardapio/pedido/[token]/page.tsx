import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Check, Phone } from "lucide-react";
import { db } from "@/lib/db";
import { loadSettings } from "@/lib/access";
import { formatDateTime } from "@/lib/dates";
import { formatMoney, formatQty } from "@/lib/money";
import { AutoRefresh } from "@/components/auto-refresh";

export const metadata: Metadata = { title: "Acompanhe seu pedido", robots: { index: false, follow: false } };

const DELIVERY_STAGES = [
  { key: "RECEIVED", label: "Pedido recebido", hint: "Estamos conferindo seu pedido." },
  { key: "PREPARING", label: "Em preparo", hint: "Seu pedido está sendo preparado." },
  { key: "ON_THE_WAY", label: "Saiu para entrega", hint: "O entregador está a caminho." },
  { key: "DELIVERED", label: "Entregue", hint: "Bom apetite!" },
] as const;

const PICKUP_STAGES = [
  { key: "RECEIVED", label: "Pedido recebido", hint: "Estamos conferindo seu pedido." },
  { key: "PREPARING", label: "Em preparo", hint: "Seu pedido está sendo preparado." },
  { key: "ON_THE_WAY", label: "Pronto para retirada", hint: "Pode vir buscar no restaurante." },
  { key: "DELIVERED", label: "Retirado", hint: "Bom apetite!" },
] as const;

export default async function OnlineOrderPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) notFound();
  const [order, settings, config] = await Promise.all([
    db.order.findUnique({ where: { publicToken: token }, include: { items: { orderBy: { name: "asc" } } } }),
    loadSettings(),
    db.systemSettings.findUnique({ where: { id: "singleton" }, select: { menuPhone: true } }),
  ]);
  if (!order || order.origin !== "ONLINE" || !settings.features.includes("CARDAPIO_ONLINE")) notFound();

  const canceled = order.status === "CANCELED";
  const STAGES = order.pickup ? PICKUP_STAGES : DELIVERY_STAGES;
  const stage = order.deliveryStage ?? "RECEIVED";
  const current = STAGES.findIndex((s) => s.key === stage);
  const subtotal = order.items.reduce((s, l) => s + l.totalCents, 0);
  const done = canceled || stage === "DELIVERED";

  return (
    <main className="mx-auto max-w-xl px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:pb-16 sm:pt-6">
      {!done && <AutoRefresh seconds={15} />}
      <div className="mb-4 flex items-center gap-3">
        <img src="/logo-640.jpg" alt="" width={48} height={48} className="size-11 shrink-0 rounded-full sm:size-12" />
        <div className="min-w-0">
          <p className="truncate font-display text-base font-semibold text-brand-700 sm:text-lg">{settings.companyName}</p>
          <p className="text-xs text-muted">Pedido nº {order.number}<span className="hidden sm:inline"> · {formatDateTime(order.createdAt)}</span></p>
          <p className="text-xs text-muted sm:hidden">{formatDateTime(order.createdAt)}</p>
        </div>
      </div>

      {canceled ? (
        <p role="status" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-900">
          <strong>Este pedido foi cancelado.</strong> Se tiver dúvidas, fale com o restaurante.
        </p>
      ) : (
        <>
        <div role="status" className="mb-3 rounded-xl bg-brand-600 px-4 py-3 text-white">
          <p className="text-xs uppercase tracking-wide text-white/75">Status do pedido</p>
          <p className="text-xl font-semibold leading-tight">{STAGES[current].label}</p>
          <p className="text-sm text-white/85">{STAGES[current].hint}</p>
        </div>
        <ol className="card mb-4 space-y-0 p-4" aria-label="Andamento do pedido">
          {STAGES.map((s, i) => {
            const reached = i <= current;
            return (
              <li key={s.key} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold ${reached ? "bg-brand-600 text-white" : "bg-gold-100 text-muted"}`}>
                    {reached ? <Check className="size-4" /> : i + 1}
                  </span>
                  {i < STAGES.length - 1 && <span className={`my-1 w-0.5 flex-1 ${i < current ? "bg-brand-600" : "bg-line"}`} />}
                </div>
                <div className={i < STAGES.length - 1 ? "pb-4" : ""}>
                  <p className={`text-sm font-medium leading-7 ${reached ? "text-ink" : "text-muted"}`}>{s.label}</p>
                </div>
              </li>
            );
          })}
        </ol>
        </>
      )}

      <section className="card mb-4 p-4">
        <h2 className="mb-2 text-base">Itens</h2>
        <ul className="divide-y divide-line text-sm">
          {order.items.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-3 py-2.5"><span className="min-w-0 [overflow-wrap:anywhere]">{formatQty(l.qtyMilli)}× {l.name}</span><span className="shrink-0 tabular-nums">{formatMoney(l.totalCents)}</span></li>
          ))}
        </ul>
        <dl className="mt-2 space-y-1 border-t border-line pt-2 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Itens</dt><dd className="tabular-nums">{formatMoney(subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">{order.pickup ? "Retirada" : "Entrega"}</dt><dd className="tabular-nums">{order.freightCents > 0 ? formatMoney(order.freightCents) : "Grátis"}</dd></div>
          <div className="flex justify-between text-base font-semibold"><dt>Total</dt><dd className="tabular-nums text-brand-700">{formatMoney(order.totalCents)}</dd></div>
        </dl>
      </section>

      <section className="card mb-4 space-y-2 p-4 text-sm [overflow-wrap:anywhere]">
        {order.pickup ? <p><span className="text-muted">Retirada:</span> no restaurante</p> : <p><span className="text-muted">Entregar em:</span> {order.address}</p>}
        {order.onlinePayment && <p><span className="text-muted">Pagamento:</span> {order.onlinePayment.replace(/^Pagar na (entrega|retirada): /, (_, w: string) => `Na ${w} — `)}</p>}
        {order.note && <p><span className="text-muted">Observações:</span> {order.note}</p>}
      </section>

      {config?.menuPhone && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-[#faf6ee]/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          <a href={`tel:${config.menuPhone.replace(/[^\d+]/g, "")}`} className="btn btn-primary mx-auto flex w-full max-w-xl"><Phone className="size-4 shrink-0" /> Ligar para o restaurante<span className="hidden sm:inline"> · {config.menuPhone}</span></a>
        </div>
      )}
      <p className="mt-4 text-center text-xs text-muted">{done ? "Obrigado pela preferência!" : "Guarde esta página: ela se atualiza sozinha enquanto o pedido está a caminho."}</p>
    </main>
  );
}
