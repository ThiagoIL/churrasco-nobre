import type { Metadata } from "next";
import Link from "next/link";
import { Bike, Pencil, Plus, Smartphone, UtensilsCrossed } from "lucide-react";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/auth";
import type { Prisma } from "@/generated/prisma/client";
import { resolvePeriod } from "@/lib/period";
import { endOfDayInstant, formatDateTime, startOfDayInstant, todayString } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { orderWho, timeAgo } from "@/lib/order-utils";
import { Badge, EmptyState, FilterBar, FilterField, LinkButton, LinkTabs, PageHeader, Pagination, PeriodFilter, Stat, param } from "@/components/ui/primitives";
import { ChannelBadge, OrderStatusBadge } from "@/components/status-badges";

export const metadata: Metadata = { title: "Pedidos" };
const PAGE_SIZE = 30;
/** Mesa = tudo que não é entrega (mesa, comanda, balcão, encomenda); Delivery = entrega e retirada. */
const TIPOS = ["mesa", "delivery"] as const;
type Tipo = (typeof TIPOS)[number];
const tipoWhere = (tipo?: Tipo): Prisma.OrderWhereInput => (tipo === "mesa" ? { channel: { not: "DELIVERY" } } : tipo === "delivery" ? { channel: "DELIVERY" } : {});
const STATUSES = ["OPEN", "PAID", "CANCELED"] as const;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { canEdit, user } = await requireModule("PEDIDOS");
  const isAdmin = user.role === "ADMIN";
  const sp = await searchParams;
  const period = resolvePeriod({ p: param(sp.p) ?? "hoje", de: param(sp.de), ate: param(sp.ate) }, todayString());
  const tipo = TIPOS.find((t) => t === param(sp.tipo));
  const status = STATUSES.find((s) => s === param(sp.status));
  const q = (param(sp.q) ?? "").trim().slice(0, 80);
  const page = Math.max(1, Math.min(10_000, Number(param(sp.page)) || 1));

  // Quem não é administrador escolhe primeiro: pedidos da mesa ou do delivery. O administrador vê tudo junto ou separado.
  if (!tipo && !isAdmin) {
    const [mesaOpen, deliveryOpen] = await Promise.all([
      db.order.count({ where: { status: "OPEN", deletedAt: null, ...tipoWhere("mesa") } }),
      db.order.count({ where: { status: "OPEN", deletedAt: null, ...tipoWhere("delivery") } }),
    ]);
    return (
      <>
        <PageHeader title="Pedidos" description="Escolha qual tipo de pedido você vai atender." />
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { href: "/pedidos?tipo=mesa", title: "Mesa", hint: "Mesas e comandas", icon: UtensilsCrossed, open: mesaOpen },
            { href: "/pedidos?tipo=delivery", title: "Delivery", hint: "Entrega e retirada, inclusive do cardápio online", icon: Bike, open: deliveryOpen },
          ].map(({ href, title, hint, icon: Icon, open }) => (
            <Link key={href} href={href} className="card flex min-h-40 flex-col items-center justify-center gap-2 p-6 text-center transition-colors hover:border-gold-400">
              <Icon className="size-9 text-brand-600" />
              <span className="text-2xl font-semibold">{title}</span>
              <span className="text-sm text-muted">{hint}</span>
              <span className="mt-1 rounded-full bg-gold-50 px-3 py-1 text-sm font-medium text-brand-700">{open} {open === 1 ? "aberto" : "abertos"}</span>
            </Link>
          ))}
        </div>
      </>
    );
  }

  const where: Prisma.OrderWhereInput = {
    deletedAt: null,
    createdAt: { gte: startOfDayInstant(period.from), lt: endOfDayInstant(period.to) },
    ...tipoWhere(tipo),
    ...(status ? { status } : {}),
    ...(q ? { OR: [{ customerName: { contains: q, mode: "insensitive" } }, { tableLabel: { contains: q, mode: "insensitive" } }, ...(Number(q) ? [{ number: Number(q) }] : [])] } : {}),
  };

  const [open, total, orders, paid] = await Promise.all([
    db.order.findMany({ where: { status: "OPEN", deletedAt: null, ...tipoWhere(tipo) }, orderBy: { createdAt: "asc" }, include: { _count: { select: { items: true } } } }),
    db.order.count({ where }),
    db.order.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.order.aggregate({ where: { ...where, status: "PAID" }, _sum: { totalCents: true }, _count: true }),
  ]);
  const sales = paid._sum.totalCents ?? 0;
  const newOnline = open.filter((o) => o.origin === "ONLINE" && (o.deliveryStage ?? "RECEIVED") === "RECEIVED").length;
  const now = new Date();
  const keep = { p: period.key, de: period.key === "periodo" ? period.from : undefined, ate: period.key === "periodo" ? period.to : undefined, tipo, status, q: q || undefined };

  return (
    <>
      <PageHeader
        title={tipo === "mesa" ? "Pedidos da mesa" : tipo === "delivery" ? "Pedidos do delivery" : "Pedidos"}
        description="Abertos agora e histórico de vendas."
        actions={canEdit && (tipo ? (
          <LinkButton href={`/pedidos/novo?tipo=${tipo}`} size="lg"><Plus className="size-4" /> {tipo === "mesa" ? "Novo pedido de mesa" : "Novo delivery"}</LinkButton>
        ) : (
          <>
            <LinkButton href="/pedidos/novo?tipo=mesa" size="lg"><Plus className="size-4" /> Pedido de mesa</LinkButton>
            <LinkButton href="/pedidos/novo?tipo=delivery" size="lg" variant="outline"><Plus className="size-4" /> Delivery</LinkButton>
          </>
        ))}
      />
      <LinkTabs tabs={[
        ...(isAdmin ? [{ href: "/pedidos", label: "Todos juntos", active: !tipo }] : []),
        { href: "/pedidos?tipo=mesa", label: "Mesa", active: tipo === "mesa" },
        { href: "/pedidos?tipo=delivery", label: "Delivery", active: tipo === "delivery" },
      ]} />
      {tipo === "delivery" && newOnline === 0 && (
        <p className="mb-4 text-sm"><Link href="/pedidos/delivery" className="text-brand-700 underline">Abrir o quadro de entregas (acompanhar etapas) →</Link></p>
      )}

      {newOnline > 0 && tipo !== "mesa" && (
        <Link href="/pedidos/delivery" className="mb-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 hover:bg-blue-100">
          <Smartphone className="size-4 shrink-0" />
          <span><strong>{newOnline} {newOnline === 1 ? "pedido novo" : "pedidos novos"}</strong> do cardápio online. Abrir a tela de Delivery →</span>
        </Link>
      )}

      <section className="mb-6" aria-label="Pedidos abertos">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Abertos agora ({open.length})</h2>
        {open.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-6 text-center text-sm text-muted">Nenhum pedido aberto.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {open.map((o) => (
              <li key={o.id} className="relative">
                <Link href={`/pedidos/${o.id}`} className="card block p-4 transition-colors hover:border-gold-400">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-lg font-semibold leading-tight">{orderWho(o)}</p>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <ChannelBadge channel={o.channel} />
                      {o.origin === "ONLINE" && <Badge tone="blue">Online</Badge>}
                      {o.pickup && <Badge tone="gold">Retirada</Badge>}
                    </span>
                  </div>
                  {o.attendantName && <p className="mt-0.5 text-xs text-muted">Atendente: {o.attendantName}</p>}
                  <p className="mt-1 text-xs text-muted">Nº {o.number} · {o._count.items} {o._count.items === 1 ? "item" : "itens"} · {timeAgo(o.createdAt, now)}</p>
                  {o.scheduledFor && <p className="mt-0.5 text-xs text-brand-700">Para {formatDateTime(o.scheduledFor)}</p>}
                  <p className="mt-2 text-xl font-semibold tabular-nums text-brand-700">{formatMoney(o.totalCents)}</p>
                </Link>
                {canEdit && (
                  <Link href={`/pedidos/${o.id}/editar`} aria-label={`Editar pedido nº ${o.number}`} title="Editar" className="absolute bottom-3 right-3 grid size-10 place-items-center rounded-full border border-line bg-surface text-muted hover:border-gold-400 hover:text-brand-700">
                    <Pencil className="size-4" />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Histórico</h2>
      <PeriodFilter basePath="/pedidos" period={period} params={{ tipo, status, q: q || undefined }} />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:max-w-xl">
        <Stat label="Vendido (pagos)" value={formatMoney(sales)} tone="good" />
        <Stat label="Ticket médio" value={formatMoney(paid._count ? Math.round(sales / paid._count) : 0)} hint={`${paid._count} ${paid._count === 1 ? "pedido pago" : "pedidos pagos"}`} />
      </div>

      <FilterBar action="/pedidos">
        <input type="hidden" name="p" value={period.key} />
        {period.key === "periodo" && <><input type="hidden" name="de" value={period.from} /><input type="hidden" name="ate" value={period.to} /></>}
        {tipo && <input type="hidden" name="tipo" value={tipo} />}
        <FilterField label="Situação"><select name="status" defaultValue={status ?? ""} className="input"><option value="">Todas</option><option value="OPEN">Abertos</option><option value="PAID">Pagos</option><option value="CANCELED">Cancelados</option></select></FilterField>
        <FilterField label="Buscar" className="min-w-52 flex-1"><input type="search" name="q" defaultValue={q} placeholder="Mesa, cliente ou nº" className="input" /></FilterField>
      </FilterBar>

      {orders.length === 0 ? (
        <EmptyState title="Nenhum pedido neste filtro" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nº</th><th>Quando</th><th>Pedido</th><th>Tipo</th><th className="text-right">Total</th><th>Situação</th>{canEdit && <th><span className="sr-only">Editar</span></th>}</tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className={o.status === "CANCELED" ? "opacity-60" : undefined}>
                  <td><Link href={`/pedidos/${o.id}`} className="font-medium text-brand-700 hover:underline">#{o.number}</Link></td>
                  <td className="whitespace-nowrap">{formatDateTime(o.createdAt)}</td>
                  <td>{orderWho(o)}{o.attendantName && <span className="block text-xs text-muted">{o.attendantName}</span>}</td>
                  <td><ChannelBadge channel={o.channel} />{o.origin === "ONLINE" && <> <Badge tone="blue">Online</Badge></>}{o.pickup && <> <Badge tone="gold">Retirada</Badge></>}</td>
                  <td className="text-right font-medium tabular-nums">{formatMoney(o.totalCents)}</td>
                  <td><OrderStatusBadge status={o.status} /></td>
                  {canEdit && (
                    <td className="text-right">
                      <Link href={`/pedidos/${o.id}/editar`} aria-label={`Editar pedido nº ${o.number}`} title="Editar" className="inline-grid size-10 place-items-center rounded-full border border-line text-muted hover:border-gold-400 hover:text-brand-700">
                        <Pencil className="size-4" />
                      </Link>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/pedidos" params={keep} />
    </>
  );
}
