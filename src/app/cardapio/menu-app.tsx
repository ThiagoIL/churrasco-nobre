"use client";

import { useActionState, useMemo, useState, startTransition } from "react";
import { ArrowLeft, Bike, Minus, Phone, Plus, ShoppingBag, Store, UtensilsCrossed } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { methodBucket } from "@/lib/cash-close";
import type { MenuView } from "@/lib/menu";
import type { FormState } from "@/lib/form";
import { placeOnlineOrderAction } from "@/app/cardapio/actions";

type Menu = Extract<MenuView, { available: true }>;

function Stepper({ qty, onChange, label }: { qty: number; onChange: (n: number) => void; label: string }) {
  return (
    <div className="inline-flex items-center rounded-full border border-line bg-white">
      <button type="button" onClick={() => onChange(qty - 1)} aria-label={`Tirar ${label}`} className="grid size-10 place-items-center rounded-full text-brand-700 hover:bg-gold-50"><Minus className="size-4" /></button>
      <span className="w-7 text-center text-sm font-semibold tabular-nums" aria-live="polite">{qty}</span>
      <button type="button" onClick={() => onChange(qty + 1)} aria-label={`Adicionar ${label}`} className="grid size-10 place-items-center rounded-full text-brand-700 hover:bg-gold-50"><Plus className="size-4" /></button>
    </div>
  );
}

export function MenuApp({ menu }: { menu: Menu }) {
  const [cart, setCart] = useState<Record<string, number>>({});
  const [view, setView] = useState<"menu" | "checkout">("menu");
  const [state, formAction, pending] = useActionState(placeOnlineOrderAction, {} as FormState);
  const [methodId, setMethodId] = useState("");
  const [fulfillment, setFulfillment] = useState<"DELIVERY" | "PICKUP">("DELIVERY");
  const pickup = fulfillment === "PICKUP";

  const all = useMemo(() => menu.groups.flatMap((g) => g.items), [menu.groups]);
  const byId = useMemo(() => new Map(all.map((i) => [i.id, i])), [all]);
  const lines = Object.entries(cart).filter(([id, n]) => n > 0 && byId.has(id));
  const count = lines.reduce((s, [, n]) => s + n, 0);
  const subtotal = lines.reduce((s, [id, n]) => s + byId.get(id)!.priceCents * n, 0);
  const freight = pickup ? 0 : menu.freightCents;
  const total = subtotal + freight;
  const belowMin = subtotal < menu.minOrderCents;

  const setQty = (id: string, n: number) => setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(50, n)) }));
  const method = menu.methods.find((m) => m.id === methodId);
  const fieldError = (name: string) => state.fieldErrors?.[name];
  const value = (name: string) => state.values?.[name] ?? "";

  const header = (
    <header className="border-b border-gold-300/50 bg-white">
      <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
        <img src="/logo-640.jpg" alt="" width={56} height={56} className="size-14 rounded-full" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-xl font-semibold text-brand-700">{menu.companyName}</h1>
          <p className="text-xs text-muted">Cardápio online · entrega ou retirada</p>
        </div>
        {menu.phone && (
          <a href={`tel:${menu.phone.replace(/[^\d+]/g, "")}`} className="btn btn-outline btn-sm" aria-label={`Ligar para ${menu.phone}`}><Phone className="size-3.5" /> Ligar</a>
        )}
      </div>
    </header>
  );

  if (view === "checkout") {
    return (
      <>
        {header}
        <main className="mx-auto max-w-3xl px-4 pb-16 pt-4">
          <button type="button" onClick={() => setView("menu")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-700"><ArrowLeft className="size-4" /> Voltar ao cardápio</button>
          <h2 className="mb-3 text-2xl">Seu pedido</h2>

          <ul className="card mb-4 divide-y divide-line">
            {lines.map(([id, n]) => {
              const item = byId.get(id)!;
              return (
                <li key={id} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-tight">{item.name}</p>
                    <p className="text-xs text-muted">{formatMoney(item.priceCents)} cada</p>
                  </div>
                  <Stepper qty={n} onChange={(q) => setQty(id, q)} label={item.name} />
                  <p className="w-20 text-right text-sm font-medium tabular-nums">{formatMoney(item.priceCents * n)}</p>
                </li>
              );
            })}
            {lines.length === 0 && <li className="p-4 text-center text-sm text-muted">Seu pedido está vazio.</li>}
          </ul>

          <dl className="card mb-5 space-y-1.5 p-4 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Itens</dt><dd className="tabular-nums">{formatMoney(subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{pickup ? "Retirada no restaurante" : "Entrega"}</dt><dd className="tabular-nums">{freight > 0 ? formatMoney(freight) : "Grátis"}</dd></div>
            <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums text-brand-700">{formatMoney(total)}</dd></div>
          </dl>
          {belowMin && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">O pedido mínimo é de {formatMoney(menu.minOrderCents)} (sem o frete). Faltam {formatMoney(menu.minOrderCents - subtotal)}.</p>}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pending || belowMin || lines.length === 0) return;
              const data = new FormData(e.currentTarget);
              data.set("lines", JSON.stringify(lines.map(([itemId, n]) => ({ itemId, qty: String(n) }))));
              startTransition(() => formAction(data));
            }}
            className="space-y-4"
          >
            {state.error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">{state.error}</p>}
            {/* armadilha para robôs: pessoas não veem nem preenchem */}
            <div className="absolute -left-[9999px]" aria-hidden="true">
              <label>Site <input name="website" tabIndex={-1} autoComplete="off" /></label>
            </div>

            <fieldset>
              <legend className="label">Como você quer receber? *</legend>
              <input type="hidden" name="fulfillment" value={fulfillment} />
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Entrega ou retirada">
                {([["DELIVERY", "Entrega", Bike, menu.freightCents > 0 ? `Taxa ${formatMoney(menu.freightCents)}` : "Grátis"], ["PICKUP", "Retirada", Store, "Busco no restaurante"]] as const).map(([key, label, Icon, hint]) => (
                  <button
                    key={key} type="button" role="radio" aria-checked={fulfillment === key} onClick={() => setFulfillment(key)}
                    className={`flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border-2 px-3 py-2 text-sm transition-colors ${fulfillment === key ? "border-brand-600 bg-brand-50 text-brand-800" : "border-line bg-white text-ink hover:border-gold-400"}`}
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold"><Icon className="size-4" />{label}</span>
                    <span className="text-xs text-muted">{hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <div>
              <label className="label" htmlFor="m-name">Seu nome *</label>
              <input id="m-name" name="name" required maxLength={80} autoComplete="name" defaultValue={value("name")} className="input" />
              {fieldError("name") && <p className="mt-1 text-xs text-red-600">{fieldError("name")}</p>}
            </div>
            <div>
              <label className="label" htmlFor="m-phone">Telefone / WhatsApp *</label>
              <input id="m-phone" name="phone" type="tel" inputMode="tel" required maxLength={30} autoComplete="tel" placeholder="(11) 99999-9999" defaultValue={value("phone")} className="input" />
              {fieldError("phone") && <p className="mt-1 text-xs text-red-600">{fieldError("phone")}</p>}
            </div>
            {!pickup && (
              <>
                <div>
                  <label className="label" htmlFor="m-address">Endereço de entrega *</label>
                  <input id="m-address" name="address" required maxLength={200} autoComplete="street-address" placeholder="Rua, número e bairro" defaultValue={value("address")} className="input" />
                  {fieldError("address") && <p className="mt-1 text-xs text-red-600">{fieldError("address")}</p>}
                </div>
                <div>
                  <label className="label" htmlFor="m-ref">Complemento / ponto de referência</label>
                  <input id="m-ref" name="reference" maxLength={100} defaultValue={value("reference")} className="input" />
                </div>
              </>
            )}
            <div>
              <label className="label" htmlFor="m-pay">Como vai pagar na {pickup ? "retirada" : "entrega"}? *</label>
              <select id="m-pay" name="paymentMethodId" required value={methodId} onChange={(e) => setMethodId(e.target.value)} className="input">
                <option value="">Escolha…</option>
                {menu.methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              {fieldError("paymentMethodId") && <p className="mt-1 text-xs text-red-600">{fieldError("paymentMethodId")}</p>}
            </div>
            {method && methodBucket(method.name) === "CASH" && (
              <div>
                <label className="label" htmlFor="m-change">Precisa de troco? Troco para quanto?</label>
                <input id="m-change" name="changeFor" inputMode="decimal" placeholder="Ex.: 100,00 (deixe vazio se não precisa)" defaultValue={value("changeFor")} className="input" />
                {fieldError("changeFor") && <p className="mt-1 text-xs text-red-600">{fieldError("changeFor")}</p>}
              </div>
            )}
            <div>
              <label className="label" htmlFor="m-note">Observações</label>
              <textarea id="m-note" name="note" rows={2} maxLength={300} placeholder="Ex.: carne ao ponto, sem cebola" defaultValue={value("note")} className="input" />
            </div>
            <button type="submit" disabled={pending || belowMin || lines.length === 0} className="btn btn-primary btn-lg w-full">
              {pending ? "Enviando…" : `Enviar pedido · ${formatMoney(total)}`}
            </button>
            <p className="text-center text-xs text-muted">O pagamento é feito na {pickup ? "retirada" : "entrega"}. Você acompanha o pedido logo depois de enviar.</p>
          </form>
        </main>
      </>
    );
  }

  return (
    <>
      {header}
      <main className="mx-auto max-w-3xl px-4 pb-32 pt-4">
        {!menu.open && (
          <p role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong>Estamos fechados para pedidos agora.</strong> Você pode ver o cardápio, mas não é possível pedir neste momento.
          </p>
        )}
        {menu.notice && <p className="mb-4 whitespace-pre-line rounded-lg border border-gold-300 bg-gold-50 px-4 py-3 text-sm">{menu.notice}</p>}
        {(menu.freightCents > 0 || menu.minOrderCents > 0) && (
          <p className="mb-4 text-xs text-muted">
            {menu.freightCents > 0 ? `Taxa de entrega: ${formatMoney(menu.freightCents)} (retirada no restaurante: grátis)` : "Entrega grátis"}
            {menu.minOrderCents > 0 && ` · Pedido mínimo: ${formatMoney(menu.minOrderCents)}`}
          </p>
        )}

        {menu.groups.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center text-muted">
            <UtensilsCrossed className="size-8" />
            <p>O cardápio ainda não tem itens.</p>
          </div>
        ) : (
          <>
            <nav aria-label="Categorias" className="scroll-x sticky top-0 z-10 -mx-4 mb-4 flex gap-2 bg-[#faf6ee]/95 px-4 py-2 backdrop-blur">
              {menu.groups.map((g, i) => <a key={g.name} href={`#g-${i}`} className="chip shrink-0">{g.name}</a>)}
            </nav>
            {menu.groups.map((g, i) => (
              <section key={g.name} id={`g-${i}`} className="mb-6 scroll-mt-14">
                <h2 className="mb-2 text-xl">{g.name}</h2>
                <ul className="space-y-3">
                  {g.items.map((item) => {
                    const qty = cart[item.id] ?? 0;
                    return (
                      <li key={item.id} className="card flex gap-3 p-3">
                        {item.photo ? (
                          <img src={item.photo} alt={item.name} loading="lazy" width={112} height={112} className="size-24 shrink-0 rounded-xl object-cover sm:size-28" />
                        ) : (
                          <div className="grid size-24 shrink-0 place-items-center rounded-xl bg-gold-50 text-gold-600 sm:size-28" aria-hidden><UtensilsCrossed className="size-7" /></div>
                        )}
                        <div className="flex min-w-0 flex-1 flex-col">
                          <h3 className="text-base font-semibold leading-snug">{item.name}</h3>
                          {item.description && <p className="mt-0.5 line-clamp-2 text-xs text-muted">{item.description}</p>}
                          <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                            <span className="font-semibold tabular-nums text-brand-700">{formatMoney(item.priceCents)}</span>
                            {menu.open && (qty > 0
                              ? <Stepper qty={qty} onChange={(n) => setQty(item.id, n)} label={item.name} />
                              : <button type="button" onClick={() => setQty(item.id, 1)} className="btn btn-primary btn-sm" aria-label={`Adicionar ${item.name}`}><Plus className="size-4" /> Adicionar</button>)}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </>
        )}
      </main>

      {menu.open && count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <button type="button" onClick={() => setView("checkout")} className="btn btn-primary btn-lg mx-auto flex w-full max-w-3xl justify-between">
            <span className="inline-flex items-center gap-2"><ShoppingBag className="size-5" /> Ver meu pedido ({count})</span>
            <span className="tabular-nums">{formatMoney(subtotal)}</span>
          </button>
        </div>
      )}
    </>
  );
}
