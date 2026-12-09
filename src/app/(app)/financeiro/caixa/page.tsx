import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireModule } from "@/lib/auth";
import { loadSettings } from "@/lib/access";
import { BUCKET_LABELS, BUCKET_ORDER, bucketTotals, expectedCash, methodBucket } from "@/lib/cash-close";
import { cashCloseData } from "@/lib/finance-queries";
import { addDays, formatDate, isDateString, todayString, weekdayLabel } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { periodQuery, resolvePeriod } from "@/lib/period";
import { ENTRY_SOURCE_LABELS } from "@/lib/labels";
import { Amount, Card, EmptyState, LinkTabs, PageHeader, Stat, param } from "@/components/ui/primitives";
import { CashCount, PrintButton } from "@/app/(app)/financeiro/caixa/cash-count";

export const metadata: Metadata = { title: "Fechamento de caixa" };

export default async function CashClosePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireModule("FINANCEIRO");
  const sp = await searchParams;
  const today = todayString();
  const requested = param(sp.data);
  const date = requested && isDateString(requested) && requested <= today ? requested : today;

  const [data, settings] = await Promise.all([cashCloseData(date), loadSettings()]);
  const income = bucketTotals(data.incomeByMethod);
  const paidOut = bucketTotals(data.expenseByMethod);
  const totalIn = data.incomeByMethod.reduce((s, r) => s + r.cents, 0);
  const totalOut = data.expenseByMethod.reduce((s, r) => s + r.cents, 0);
  const cashExpected = expectedCash(income.CASH.cents, paidOut.CASH.cents);

  // linhas da tabela por forma: todas as que tiveram movimento no dia
  const methodRows = new Map<string, { name: string; received: number; paid: number }>();
  for (const r of data.incomeByMethod) methodRows.set(r.methodId ?? "none", { name: r.name, received: r.cents, paid: 0 });
  for (const r of data.expenseByMethod) {
    const row = methodRows.get(r.methodId ?? "none") ?? { name: r.name, received: 0, paid: 0 };
    row.paid = r.cents;
    methodRows.set(r.methodId ?? "none", row);
  }
  const rows = [...methodRows.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const prev = addDays(date, -1);
  const next = addDays(date, 1);
  const monthPeriod = resolvePeriod({ p: "mes" }, today);

  return (
    <>
      <PageHeader
        title="Fechamento de caixa"
        description="O que entrou por Pix, dinheiro e cartão e o que saiu no dia."
        actions={<PrintButton />}
      />
      <div className="no-print">
        <LinkTabs tabs={[
          { href: `/financeiro?${periodQuery(monthPeriod)}`, label: "Lançamentos", active: false },
          { href: `/financeiro/fluxo?${periodQuery(monthPeriod)}`, label: "Fluxo de caixa", active: false },
          { href: "/financeiro/caixa", label: "Fechamento de caixa", active: true },
        ]} />
      </div>

      <div className="no-print mb-5 flex flex-wrap items-end gap-2">
        <Link href={`/financeiro/caixa?data=${prev}`} className="btn btn-outline" aria-label="Dia anterior"><ChevronLeft className="size-4" /></Link>
        <form action="/financeiro/caixa" method="get" className="flex items-end gap-2">
          <div>
            <label htmlFor="cx-data" className="label">Dia</label>
            <input id="cx-data" type="date" name="data" defaultValue={date} max={today} required className="input" />
          </div>
          <button type="submit" className="btn btn-primary">Ver</button>
        </form>
        {next <= today && <Link href={`/financeiro/caixa?data=${next}`} className="btn btn-outline" aria-label="Próximo dia"><ChevronRight className="size-4" /></Link>}
        {date !== today && <Link href="/financeiro/caixa" className="btn btn-ghost">Hoje</Link>}
      </div>

      <p className="mb-4 text-sm text-muted">
        {settings.companyName} · <strong className="font-medium capitalize text-ink">{weekdayLabel(date)}, {formatDate(date)}</strong>
      </p>

      {data.openOrders > 0 && (
        <p className="no-print mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          Há <strong>{data.openOrders} {data.openOrders === 1 ? "pedido aberto" : "pedidos abertos"}</strong> ainda sem pagamento: eles só entram no caixa depois de recebidos.{" "}
          <Link className="underline" href="/pedidos">Ver pedidos</Link>
        </p>
      )}

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Entradas do dia" value={formatMoney(totalIn)} tone="good" hint={`${data.salesCount} ${data.salesCount === 1 ? "venda" : "vendas"} · ${formatMoney(data.salesCents)}`} />
        <Stat label="Saídas do dia" value={formatMoney(totalOut)} tone="bad" hint={`${data.expenses.length} ${data.expenses.length === 1 ? "pagamento" : "pagamentos"}`} />
        <Stat label="Saldo do dia" value={formatMoney(totalIn - totalOut)} tone={totalIn - totalOut >= 0 ? "good" : "bad"} hint="Entradas − saídas" />
      </div>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Recebido por forma de pagamento</h2>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {BUCKET_ORDER.filter((b) => b !== "OTHER" || income.OTHER.cents > 0).map((b) => (
          <Stat key={b} label={BUCKET_LABELS[b]} value={formatMoney(income[b].cents)} tone="brand" hint={`${income[b].count} ${income[b].count === 1 ? "recebimento" : "recebimentos"}`} />
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Detalhe por forma de pagamento" padded={false}>
          {rows.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted">Nenhum recebimento ou pagamento neste dia.</p>
          ) : (
            <div className="table-wrap rounded-none border-0">
              <table className="table">
                <thead><tr><th>Forma</th><th className="text-right">Recebido</th><th className="text-right">Pago</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.name}>
                      <td>{r.name}<span className="block text-xs text-muted">{BUCKET_LABELS[methodBucket(r.name)]}</span></td>
                      <td className="text-right"><Amount value={r.received ? formatMoney(r.received) : "—"} kind={r.received ? "INCOME" : undefined} /></td>
                      <td className="text-right"><Amount value={r.paid ? formatMoney(r.paid) : "—"} kind={r.paid ? "EXPENSE" : undefined} /></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="px-4 py-3 text-sm font-medium">Total</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-income">{formatMoney(totalIn)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-expense">{formatMoney(totalOut)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>

        <Card title="Conferência do dinheiro" description="Dinheiro recebido menos o dinheiro pago em despesas no dia.">
          <dl className="mb-4 space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Dinheiro recebido</dt><dd className="tabular-nums">{formatMoney(income.CASH.cents)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Dinheiro pago em despesas</dt><dd className="tabular-nums">− {formatMoney(paidOut.CASH.cents)}</dd></div>
            <div className="flex justify-between border-t border-line pt-1.5 font-medium"><dt>Esperado na gaveta</dt><dd className="tabular-nums">{formatMoney(cashExpected)}</dd></div>
          </dl>
          <CashCount expectedCents={cashExpected} />
        </Card>
      </div>

      <div className="mt-5">
        <Card title="Saídas do dia" padded={false}>
          {data.expenses.length === 0 ? (
            <EmptyState title="Nenhuma saída neste dia" />
          ) : (
            <div className="table-wrap rounded-none border-0">
              <table className="table">
                <thead><tr><th>Descrição</th><th>Categoria</th><th>Forma</th><th className="text-right">Valor</th></tr></thead>
                <tbody>
                  {data.expenses.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <Link href={`/financeiro/${e.id}`} className="font-medium hover:text-brand-700">{e.description}</Link>
                        {e.source !== "MANUAL" && <span className="block text-xs text-muted">{ENTRY_SOURCE_LABELS[e.source as keyof typeof ENTRY_SOURCE_LABELS]}</span>}
                      </td>
                      <td>{e.category}</td>
                      <td className="text-muted">{e.method ?? "—"}</td>
                      <td className="text-right"><Amount value={`− ${formatMoney(e.cents)}`} kind="EXPENSE" /></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={3} className="px-4 py-3 text-right text-sm font-medium">Total de saídas</td><td className="px-4 py-3 text-right font-semibold tabular-nums text-expense">{formatMoney(totalOut)}</td></tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>
      </div>

      {(data.pendingReceivable > 0 || data.pendingPayable > 0) && (
        <p className="mt-4 text-sm text-muted">
          Com vencimento neste dia e ainda pendentes: {data.pendingReceivable > 0 && <>a receber <strong>{formatMoney(data.pendingReceivable)}</strong></>}
          {data.pendingReceivable > 0 && data.pendingPayable > 0 && " · "}
          {data.pendingPayable > 0 && <>a pagar <strong>{formatMoney(data.pendingPayable)}</strong></>}. Não entram nos totais acima.
        </p>
      )}
    </>
  );
}
