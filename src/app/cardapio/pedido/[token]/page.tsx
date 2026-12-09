import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Check, Phone } from "lucide-react";
import { db } from "@/lib/db";
import { loadSettings } from "@/lib/access";
import { formatDateTime } from "@/lib/dates";
import { formatMoney, formatQty } from "@/lib/money";
import { AutoRefresh } from "@/components/auto-refresh";

export const metadata: Metadata = { title: "Acompanhe seu pedido", robots: { index: false, follow: false } };

const STAGES = [
  { key: "RECEIVED", label: "Pedido recebido", hint: "Estamos conferindo seu pedido." },
  { key: "PREPARING", label: "Em preparo", hint: "Seu pedido está sendo preparado." },
  { key: "ON_THE_WAY", label: "Saiu para entrega", hint: "O entregador está a caminho." },
  { key: "DELIVERED", label: "Entregue", hint: "Bom apetite!" },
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
  const stage = order.deliveryStage ?? "RECEIVED";
  const current = STAGES.findIndex((s) => s.key === stage);
  const subtotal = order.items.reduce((s, l) => s + l.totalCents, 0);
  const done = canceled || stage === "DELIVERED";

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
      {!done && <AutoRefresh seconds={15} />}
      <div className="mb-5 flex items-center gap-3">
        <img src="/logo-640.jpg" alt="" width={48} height={48} className="size-12 rounded-full" />
        <div>
          <p className="font-display text-lg font-semibold text-brand-700">{settings.companyName}</p>
          <p className="text-xs text-muted">Pedido nº {order.number} · {formatDateTime(order.createdAt)}</p>
        </div>
      </div>

      {canceled ? (
        <p role="status" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-4 text-sm text-red-900">
          <strong>Este pedido foi cancelado.</strong> Se tiver dúvidas, fale com o restaurante.
        </p>
      ) : (
        <ol className="card mb-5 space-y-0 p-4" aria-label="Andamento do pedido">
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
                <div className="pb-4">
                  <p className={`text-sm font-medium ${reached ? "text-ink" : "text-muted"}`}>{s.label}</p>
                  {i === current && <p className="text-xs text-muted">{s.hint}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <section className="card mb-5 p-4">
        <h2 className="mb-2 text-base">Itens</h2>
        <ul className="divide-y divide-line text-sm">
          {order.items.map((l) => (
            <li key={l.id} className="flex justify-between gap-3 py-2"><span>{formatQty(l.qtyMilli)}× {l.name}</span><span className="tabular-nums">{formatMoney(l.totalCents)}</span></li>
          ))}
        </ul>
        <dl className="mt-2 space-y-1 border-t border-line pt-2 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Itens</dt><dd className="tabular-nums">{formatMoney(subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Entrega</dt><dd className="tabular-nums">{order.freightCents > 0 ? formatMoney(order.freightCents) : "Grátis"}</dd></div>
          <div className="flex justify-between text-base font-semibold"><dt>Total</dt><dd className="tabular-nums text-brand-700">{formatMoney(order.totalCents)}</dd></div>
        </dl>
      </section>

      <section className="card mb-5 space-y-1 p-4 text-sm">
        <p><span className="text-muted">Entregar em:</span> {order.address}</p>
        {order.onlinePayment && <p><span className="text-muted">Pagamento:</span> {order.onlinePayment.replace(/^Pagar na entrega: /, "Na entrega — ")}</p>}
        {order.note && <p><span className="text-muted">Observações:</span> {order.note}</p>}
      </section>

      {config?.menuPhone && (
        <a href={`tel:${config.menuPhone.replace(/[^\d+]/g, "")}`} className="btn btn-outline w-full"><Phone className="size-4" /> Falar com o restaurante · {config.menuPhone}</a>
      )}
      <p className="mt-4 text-center text-xs text-muted">Guarde esta página: ela se atualiza sozinha enquanto o pedido está a caminho.</p>
    </main>
  );
}
