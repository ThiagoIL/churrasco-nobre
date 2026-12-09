"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Bike, Utensils } from "lucide-react";
import { ActionForm, FormGrid, SelectField, StickyActions, SubmitButton, TextField, TextareaField, useFieldError } from "@/components/ui/form-kit";
import { LineBuilder, type CatalogItem } from "@/components/line-builder";
import { formatMoney, parseMoney } from "@/lib/money";
import type { FormLine } from "@/lib/lines";
import { saveOrderAction } from "@/app/(app)/pedidos/actions";

type Channel = "TABLE" | "DELIVERY";
const CHANNELS = [
  { value: "TABLE", label: "Mesa / comanda", icon: Utensils },
  { value: "DELIVERY", label: "Delivery", icon: Bike },
] as const;

export type OrderFormInitial = {
  id: string; channel: Channel; tableLabel: string; attendantId: string; customerId: string; customerName: string; phone: string; address: string;
  freight: string; note: string; lines: FormLine[];
};

/** Pedido já pago: também se corrige a forma de pagamento e o desconto. */
export type PaidOrderInfo = { methods: { id: string; name: string }[]; paymentMethodId: string; discount: string };

/** Campo de valor controlado (o total do pedido muda junto com o frete e o desconto). */
function MoneyInput({ name, label, hint, value, onChange }: { name: string; label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const error = useFieldError(name);
  const id = `order-${name}`;
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">R$</span>
        <input
          id={id} name={name} type="text" inputMode="decimal" autoComplete="off" placeholder="0,00" maxLength={16}
          value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} className="input pl-10 tabular-nums"
        />
      </div>
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function OrderForm({
  items, customers, tables, attendants, initial, customersEnabled = false, paid, defaultChannel,
}: { items: CatalogItem[]; customers: { id: string; name: string }[]; tables: string[]; attendants: { id: string; name: string }[]; initial?: OrderFormInitial; customersEnabled?: boolean; paid?: PaidOrderInfo; defaultChannel?: Channel }) {
  const [channel, setChannel] = useState<Channel>(initial?.channel ?? defaultChannel ?? "TABLE");
  const [freight, setFreight] = useState(initial?.freight ?? "");
  const [discount, setDiscount] = useState(paid?.discount ?? "");
  const [summary, setSummary] = useState({ total: 0, count: 0 });
  const onChange = useCallback((s: { total: number; count: number }) => setSummary(s), []);
  const delivery = channel === "DELIVERY";
  const freightCents = delivery ? parseMoney(freight) ?? 0 : 0;
  const discountCents = paid ? parseMoney(discount) ?? 0 : 0;

  // mesa do pedido que já saiu do cadastro continua escolhível enquanto o pedido está aberto
  const tableOptions = [...new Set([...(initial?.tableLabel ? [initial.tableLabel] : []), ...tables])];

  return (
    <ActionForm action={saveOrderAction} className="space-y-6">
      {initial && <input type="hidden" name="id" value={initial.id} />}

      <div role="radiogroup" aria-label="Tipo do pedido" className="grid grid-cols-2 gap-2">
        {CHANNELS.map(({ value, label, icon: Icon }) => (
          <label
            key={value}
            className={clsx(
              "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 px-3 text-base font-semibold transition-colors",
              channel === value ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line bg-surface text-muted hover:bg-gold-50",
            )}
          >
            <input type="radio" name="channel" value={value} checked={channel === value} onChange={() => setChannel(value)} className="sr-only" />
            <Icon className="size-5" /> {label}
          </label>
        ))}
      </div>

      {channel === "TABLE" && (
        tableOptions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line bg-surface px-4 py-4 text-sm text-muted">
            Nenhuma mesa ou comanda cadastrada. <Link href="/cadastros/mesas" className="font-medium text-brand-700 underline">Cadastre em Cadastros › Mesas e comandas</Link> para abrir pedidos de mesa.
          </p>
        ) : (
          <FormGrid cols={3}>
            <SelectField name="tableLabel" label="Mesa ou comanda" defaultValue={initial?.tableLabel ?? ""} placeholder="Escolha…" required options={tableOptions.map((t) => ({ value: t, label: t }))} />
            {attendants.length > 0 && (
              <SelectField name="attendantId" label="Atendente (opcional)" defaultValue={initial?.attendantId ?? ""} placeholder="Não informar" options={attendants.map((a) => ({ value: a.id, label: a.name }))} />
            )}
          </FormGrid>
        )
      )}

      {delivery && (
        <FormGrid cols={3}>
          {customersEnabled && <SelectField name="customerId" label="Cliente cadastrado (opcional)" defaultValue={initial?.customerId ?? ""} placeholder="Novo / não cadastrado" options={customers.map((c) => ({ value: c.id, label: c.name }))} />}
          <TextField name="customerName" label="Nome do cliente" defaultValue={initial?.customerName} required maxLength={80} />
          <TextField name="phone" label="Telefone / WhatsApp" type="tel" inputMode="tel" defaultValue={initial?.phone} maxLength={30} />
          <TextField name="address" label="Endereço de entrega (opcional)" defaultValue={initial?.address} maxLength={200} span={2} />
          <MoneyInput name="freight" label="Frete (opcional)" hint="Soma ao total do pedido." value={freight} onChange={setFreight} />
        </FormGrid>
      )}

      <LineBuilder items={items} mode="order" initial={initial?.lines} onChange={onChange} emptyHint="Cadastre os itens do cardápio em Cadastros › Itens e valores (marque “É vendido”)." />

      {paid && (
        <FormGrid cols={3}>
          <SelectField name="paymentMethodId" label="Forma de pagamento" defaultValue={paid.paymentMethodId} placeholder="Escolha…" required options={paid.methods.map((m) => ({ value: m.id, label: m.name }))} />
          <MoneyInput name="discount" label="Desconto (opcional)" hint="Abate do total do pedido." value={discount} onChange={setDiscount} />
        </FormGrid>
      )}

      <TextareaField name="note" label="Observação do pedido (opcional)" defaultValue={initial?.note} rows={2} maxLength={300} placeholder="Ex.: carne ao ponto, sem pimenta" />

      <StickyActions>
        <div className="mr-auto leading-tight">
          <p className="text-xs text-muted">
            {summary.count} {summary.count === 1 ? "item" : "itens"}{freightCents > 0 ? ` + frete ${formatMoney(freightCents)}` : ""}{discountCents > 0 ? ` − desconto ${formatMoney(discountCents)}` : ""}
          </p>
          <p className="text-lg font-semibold tabular-nums text-brand-700">{formatMoney(Math.max(0, summary.total + freightCents - discountCents))}</p>
        </div>
        <SubmitButton size="lg">{initial ? "Salvar alterações" : "Abrir pedido"}</SubmitButton>
      </StickyActions>
    </ActionForm>
  );
}
