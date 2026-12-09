"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { loadSettings } from "@/lib/access";
import { methodBucket } from "@/lib/cash-close";
import { UserError, optional, optionalMoney, parseForm, required, requiredEnum, uuid, type FormState } from "@/lib/form";
import { parseLines } from "@/lib/lines";
import { MAX_CENTS, formatMoney, lineTotal } from "@/lib/money";
import { withinLimit } from "@/lib/rate-limit";
import { requestInfo } from "@/lib/request-info";

const MAX_UNITS_PER_ITEM = 50;

const schema = z.object({
  name: required("Seu nome", 80),
  phone: required("Telefone", 30),
  fulfillment: requiredEnum(["DELIVERY", "PICKUP"] as const, "Entrega ou retirada"),
  address: optional(200),
  reference: optional(100),
  paymentMethodId: uuid("a forma de pagamento"),
  changeFor: optionalMoney("Troco"),
  note: optional(300),
  lines: z.string().max(20_000).optional(),
  // campo escondido: pessoas não preenchem, robôs sim
  website: z.string().max(200).optional(),
});

/**
 * Pedido feito pelo cliente no cardápio online (sem login). Nada vem do navegador além de quem pede, o que pede e
 * como pretende pagar: preços, frete e itens disponíveis são conferidos no servidor.
 */
export async function placeOnlineOrderAction(_: FormState, formData: FormData): Promise<FormState> {
  let token: string;
  try {
    const parsed = parseForm(schema, formData);
    if (parsed.state) return parsed.state;
    const d = parsed.data;
    if (d.website) throw new UserError("Não foi possível enviar o pedido. Tente novamente.");

    const settings = await loadSettings();
    if (!settings.features.includes("CARDAPIO_ONLINE") || settings.blocked) throw new UserError("O cardápio online está indisponível no momento.");
    const config = await db.systemSettings.findUnique({ where: { id: "singleton" } });
    if (config && !config.menuOpen) throw new UserError("Estamos fechados para pedidos agora. Volte em breve!");

    const phoneDigits = d.phone.replace(/\D/g, "");
    if (phoneDigits.length < 10 || phoneDigits.length > 13) throw new UserError("Informe o telefone com DDD.", { phone: "Telefone inválido" });
    const pickup = d.fulfillment === "PICKUP";
    if (!pickup && (d.address ?? "").length < 8) throw new UserError("Informe a rua, o número e o bairro.", { address: "Endereço incompleto" });

    // limites: por aparelho/rede e por telefone (sem IP confiável todos caem no mesmo balde, então o limite é maior)
    const { ip } = await requestInfo();
    const perIp = ip === "desconhecido" ? 60 : 8;
    if (!(await withinLimit(`cardapio:ip:${ip}`, perIp, 15 * 60)) || !(await withinLimit(`cardapio:tel:${phoneDigits}`, 5, 60 * 60))) {
      throw new UserError("Muitos pedidos em pouco tempo. Aguarde alguns minutos e tente de novo.");
    }

    let lines;
    try {
      lines = parseLines(d.lines);
    } catch (error) {
      throw new UserError((error as Error).message);
    }
    for (const l of lines) {
      if (l.qtyMilli % 1000 !== 0 || l.qtyMilli < 1000 || l.qtyMilli > MAX_UNITS_PER_ITEM * 1000) {
        throw new UserError(`Cada item aceita de 1 a ${MAX_UNITS_PER_ITEM} unidades.`);
      }
    }

    const items = await db.item.findMany({ where: { id: { in: lines.map((l) => l.itemId) }, active: true, sellable: true, showOnline: true } });
    const byId = new Map(items.map((i) => [i.id, i]));
    const rows = lines.map((l) => {
      const item = byId.get(l.itemId);
      if (!item) throw new UserError("Um dos itens saiu do cardápio. Atualize a página e monte o pedido de novo.");
      const totalCents = lineTotal(item.priceCents, l.qtyMilli);
      return { itemId: item.id, name: item.name, unit: item.unit, qtyMilli: l.qtyMilli, unitPriceCents: item.priceCents, totalCents, note: null as string | null };
    });
    const subtotal = rows.reduce((s, r) => s + r.totalCents, 0);
    if (subtotal <= 0) throw new UserError("O pedido está sem valor. Atualize a página e tente de novo.");
    const minOrder = config?.menuMinOrderCents ?? 0;
    if (subtotal < minOrder) throw new UserError(`O pedido mínimo é de ${formatMoney(minOrder)} (sem o frete).`);
    const freight = pickup ? 0 : config?.menuFreightCents ?? 0;
    const total = subtotal + freight;
    if (total > MAX_CENTS) throw new UserError("O pedido passou do valor máximo.");

    const method = await db.paymentMethod.findUnique({ where: { id: d.paymentMethodId } });
    if (!method || !method.active) throw new UserError("Escolha uma forma de pagamento.", { paymentMethodId: "Forma de pagamento inválida" });
    let onlinePayment = `Pagar na ${pickup ? "retirada" : "entrega"}: ${method.name}`;
    if (d.changeFor && methodBucket(method.name) === "CASH") {
      if (d.changeFor < total) throw new UserError(`O valor para o troco precisa ser maior que o total (${formatMoney(total)}).`, { changeFor: "Menor que o total" });
      onlinePayment += ` — troco para ${formatMoney(d.changeFor)}`;
    }

    token = randomBytes(18).toString("base64url");
    const address = pickup ? null : d.reference ? `${d.address} — ${d.reference}` : d.address ?? null;
    await db.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          channel: "DELIVERY", pickup, origin: "ONLINE", deliveryStage: "RECEIVED", publicToken: token,
          customerName: d.name, phone: d.phone, address, note: d.note, onlinePayment,
          freightCents: freight, totalCents: total, items: { create: rows },
        },
      });
      await audit({
        action: "pedido.criou", entity: "pedido", entityId: order.id, actor: "Cardápio online",
        data: { numero: order.number, canal: "DELIVERY", entrega: pickup ? "retirada" : "entrega", origem: "cardápio online", total, frete: freight, itens: rows.length, cliente: d.name },
      }, tx);
    });
  } catch (error) {
    if (error instanceof UserError) return { error: error.message, fieldErrors: error.fieldErrors };
    console.error("[cardapio] pedido falhou:", error);
    return { error: "Não foi possível enviar o pedido agora. Tente novamente em instantes." };
  }
  redirect(`/cardapio/pedido/${token}`);
}
