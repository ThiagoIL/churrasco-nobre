"use server";

import { z } from "zod";
import { db, type Tx } from "@/lib/db";
import { runAction } from "@/lib/action";
import { audit } from "@/lib/audit";
import { UserError, optional, optionalMoney, optionalUuid, parseForm, requiredEnum, uuid, type FormState } from "@/lib/form";
import { parseLines } from "@/lib/lines";
import { MAX_CENTS, formatMoney, lineTotal } from "@/lib/money";
import { dateOnly, todayString } from "@/lib/dates";
import { moveStock } from "@/lib/stock-service";
import { SYSTEM_CATEGORIES } from "@/lib/system-categories";
import { orderWho } from "@/lib/order-utils";
import { featureOn } from "@/lib/features";

const orderSchema = z.object({
  id: optionalUuid(),
  channel: requiredEnum(["TABLE", "DELIVERY"] as const, "Tipo do pedido"),
  tableLabel: optional(30),
  attendantId: optionalUuid(),
  customerId: optionalUuid(),
  customerName: optional(80),
  phone: optional(30),
  address: optional(200),
  freight: optionalMoney("Frete"),
  note: optional(300),
  lines: z.string().max(60_000).optional(),
  // só no pedido já pago
  paymentMethodId: optionalUuid(),
  discount: optionalMoney("Desconto"),
});

/** Cria ou edita um pedido (aberto ou já pago). Os preços vêm do cadastro, nunca do navegador. */
export async function saveOrderAction(_: FormState, formData: FormData): Promise<FormState> {
  return runAction("PEDIDOS", formData, async (user) => {
    const parsed = parseForm(orderSchema, formData);
    if (parsed.state) return parsed.state;
    const d = parsed.data;

    let lines;
    try {
      lines = parseLines(d.lines);
    } catch (error) {
      throw new UserError((error as Error).message);
    }

    let customerName = d.customerName;
    let phone = d.phone;
    const customersOn = await featureOn("CLIENTES");
    if (d.customerId && customersOn) {
      const customer = await db.customer.findUnique({ where: { id: d.customerId } });
      if (!customer) throw new UserError("Cliente não encontrado.");
      customerName ||= customer.name;
      phone ||= customer.phone;
    }
    if (d.channel === "TABLE") {
      if (!d.tableLabel) throw new UserError("Escolha a mesa ou comanda.", { tableLabel: "Escolha a mesa ou comanda" });
      // só mesas cadastradas e ativas; um pedido já aberto pode manter a mesa que tinha
      const known = await db.diningTable.findFirst({ where: { name: d.tableLabel, active: true }, select: { id: true } });
      const current = d.id ? await db.order.findUnique({ where: { id: d.id }, select: { tableLabel: true } }) : null;
      if (!known && current?.tableLabel !== d.tableLabel) throw new UserError("Escolha uma mesa ou comanda cadastrada.", { tableLabel: "Mesa ou comanda não cadastrada" });
    }
    if (d.channel === "DELIVERY" && !customerName) throw new UserError("Informe o nome do cliente.", { customerName: "Informe o nome" });
    const freight = d.channel === "DELIVERY" ? d.freight ?? 0 : 0;

    // atendente (só mesa/comanda): cadastrado e ativo; um pedido que já o tinha pode mantê-lo
    let attendant: { id: string; name: string } | null = null;
    if (d.channel === "TABLE" && d.attendantId) {
      const found = await db.attendant.findUnique({ where: { id: d.attendantId } });
      const current = d.id ? await db.order.findUnique({ where: { id: d.id }, select: { attendantId: true } }) : null;
      if (!found || (!found.active && current?.attendantId !== found.id)) throw new UserError("Escolha um atendente cadastrado.", { attendantId: "Atendente inválido" });
      attendant = { id: found.id, name: found.name };
    }

    const items = await db.item.findMany({ where: { id: { in: lines.map((l) => l.itemId) } } });
    const byId = new Map(items.map((i) => [i.id, i]));
    const rows = lines.map((l) => {
      const item = byId.get(l.itemId);
      if (!item || !item.active || !item.sellable) throw new UserError("Um dos itens não está disponível para venda.");
      const totalCents = lineTotal(item.priceCents, l.qtyMilli);
      if (totalCents > MAX_CENTS) throw new UserError(`Valor muito alto no item “${item.name}”.`);
      return { itemId: item.id, name: item.name, unit: item.unit, qtyMilli: l.qtyMilli, unitPriceCents: item.priceCents, totalCents, note: l.note };
    });
    const subtotal = rows.reduce((s, r) => s + r.totalCents, 0);
    if (subtotal + freight > MAX_CENTS) throw new UserError("O total do pedido passou do limite permitido.");

    const header = {
      channel: d.channel,
      tableLabel: d.channel === "TABLE" ? d.tableLabel : null,
      attendantId: attendant?.id ?? null,
      attendantName: attendant?.name ?? null,
      customerId: d.channel === "DELIVERY" && d.customerId && customersOn ? d.customerId : null,
      customerName: d.channel === "DELIVERY" ? customerName : null,
      phone: d.channel === "DELIVERY" ? phone : null,
      address: d.channel === "DELIVERY" ? d.address : null,
      freightCents: freight,
      note: d.note,
    };

    if (d.id) {
      const orderId = d.id;
      await db.$transaction(async (tx) => {
        const status = await lockEditableOrder(tx, orderId);
        const current = await tx.order.findUniqueOrThrow({ where: { id: orderId } });

        if (status === "OPEN") {
          const discount = Math.min(current.discountCents, subtotal);
          await tx.orderItem.deleteMany({ where: { orderId } });
          await tx.orderItem.createMany({ data: rows.map((r) => ({ ...r, orderId })) });
          const total = subtotal - discount + freight;
          const stage = d.channel === "DELIVERY" ? current.deliveryStage ?? "RECEIVED" : null;
          await tx.order.update({ where: { id: orderId }, data: { ...header, deliveryStage: stage, discountCents: discount, totalCents: total } });
          await audit({ action: "pedido.editou", entity: "pedido", entityId: orderId, userId: user.id, actor: user.email, data: { numero: current.number, total, frete: freight, itens: rows.length } }, tx);
          return;
        }

        // ── pedido já pago: corrige itens e valores e acerta receita e estoque na mesma transação ──
        if (!d.paymentMethodId) throw new UserError("Escolha a forma de pagamento.", { paymentMethodId: "Escolha a forma de pagamento" });
        const method = await tx.paymentMethod.findUnique({ where: { id: d.paymentMethodId } });
        if (!method || (!method.active && method.id !== current.paymentMethodId)) throw new UserError("Escolha uma forma de pagamento ativa.", { paymentMethodId: "Forma de pagamento inválida" });
        const discount = d.discount ?? 0;
        if (discount > subtotal) throw new UserError("O desconto não pode ser maior que o total dos itens.", { discount: "Maior que o total" });
        const total = subtotal - discount + freight;
        if (total <= 0) throw new UserError("O total de um pedido pago não pode ser zero. Para desfazer a venda, exclua o pedido.");

        await tx.$executeRaw`SELECT set_config('app.order_edit', 'on', true)`;

        // estoque: lança só a diferença entre o que já saiu e o que deve sair agora
        const before = await netSoldByItem(tx, orderId);
        const after = new Map<string, number>();
        for (const r of rows) after.set(r.itemId, (after.get(r.itemId) ?? 0) + r.qtyMilli);
        const itemIds = [...new Set([...before.keys(), ...after.keys()])];
        const tracked = new Set((await tx.item.findMany({ where: { id: { in: itemIds }, trackStock: true }, select: { id: true } })).map((i) => i.id));
        for (const itemId of itemIds) {
          if (!tracked.has(itemId)) continue;
          const delta = (after.get(itemId) ?? 0) - (before.get(itemId) ?? 0);
          if (delta > 0) await moveStock(tx, { itemId, direction: "OUT", reason: "SALE", qtyMilli: delta, note: `Alteração do pedido nº ${current.number}`, orderId, createdById: user.id });
          if (delta < 0) await moveStock(tx, { itemId, direction: "IN", reason: "REVERSAL", qtyMilli: -delta, note: `Alteração do pedido nº ${current.number}`, orderId, createdById: user.id });
        }

        await tx.orderItem.deleteMany({ where: { orderId } });
        await tx.orderItem.createMany({ data: rows.map((r) => ({ ...r, orderId })) });
        const updated = await tx.order.update({ where: { id: orderId }, data: { ...header, deliveryStage: d.channel === "DELIVERY" ? current.deliveryStage : null, discountCents: discount, totalCents: total, paymentMethodId: method.id } });

        // receita: acompanha o novo total, a forma de pagamento e o cliente
        const description = `Pedido nº ${updated.number} — ${orderWho(updated)}`;
        const entry = await tx.financialEntry.findFirst({ where: { orderId, status: { not: "CANCELED" } } });
        if (entry) {
          await tx.financialEntry.update({ where: { id: entry.id }, data: { amountCents: total, description, paymentMethodId: method.id, customerId: updated.customerId } });
        } else {
          const category = await tx.financialCategory.findFirst({ where: { isSystem: true, kind: SYSTEM_CATEGORIES.SALES.kind, name: SYSTEM_CATEGORIES.SALES.name } });
          if (!category) throw new UserError("A categoria “Vendas” não foi encontrada. Reinicie o sistema.");
          await tx.financialEntry.create({
            data: {
              kind: "INCOME", status: "PAID", description, amountCents: total, date: dateOnly(todayString()), categoryId: category.id,
              paymentMethodId: method.id, customerId: updated.customerId, source: "ORDER", orderId, createdById: user.id,
            },
          });
        }
        await audit({
          action: "pedido.editou", entity: "pedido", entityId: orderId, userId: user.id, actor: user.email,
          data: { numero: current.number, pago: true, total: { de: current.totalCents, para: total }, frete: freight, desconto: discount, pagamento: method.name, itens: rows.length },
        }, tx);
      });
      return { redirectTo: `/pedidos/${orderId}` };
    }

    const order = await db.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: { ...header, deliveryStage: d.channel === "DELIVERY" ? "RECEIVED" : null, totalCents: subtotal + freight, createdById: user.id, items: { create: rows } },
      });
      await audit({ action: "pedido.criou", entity: "pedido", entityId: created.id, userId: user.id, actor: user.email, data: { numero: created.number, canal: d.channel, total: subtotal + freight, frete: freight, itens: rows.length } }, tx);
      return created;
    });
    return { redirectTo: `/pedidos/${order.id}` };
  });
}

/** Trava a linha do pedido e confirma que ele continua aberto (evita fechar/editar duas vezes ao mesmo tempo). */
async function lockOpenOrder(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ status: string }[]>`SELECT status::text FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
  if (rows.length === 0) throw new UserError("Pedido não encontrado.");
  if (rows[0].status !== "OPEN") throw new UserError("Este pedido não está mais aberto.");
}

/** Trava o pedido para edição: aberto ou pago. Cancelado ou excluído não se edita. */
async function lockEditableOrder(tx: Tx, id: string): Promise<"OPEN" | "PAID"> {
  const rows = await tx.$queryRaw<{ status: string; deleted: boolean }[]>`SELECT status::text, (deleted_at IS NOT NULL) AS deleted FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
  if (rows.length === 0 || rows[0].deleted) throw new UserError("Pedido não encontrado.");
  if (rows[0].status === "CANCELED") throw new UserError("Pedido cancelado não pode ser editado.");
  return rows[0].status as "OPEN" | "PAID";
}

/** Quanto de cada item já saiu do estoque por este pedido (vendas menos estornos). */
async function netSoldByItem(tx: Tx, orderId: string): Promise<Map<string, number>> {
  const moves = await tx.stockMovement.findMany({ where: { orderId, reason: { in: ["SALE", "REVERSAL"] } }, select: { itemId: true, direction: true, qtyMilli: true } });
  const net = new Map<string, number>();
  for (const m of moves) net.set(m.itemId, (net.get(m.itemId) ?? 0) + (m.direction === "OUT" ? m.qtyMilli : -m.qtyMilli));
  return net;
}

/** Desfaz os efeitos de um pedido pago: cancela a receita e devolve ao estoque o que saiu (pelo saldo líquido de cada item). */
async function revertPaidOrder(tx: Tx, orderId: string, number: number, userId: string) {
  await tx.financialEntry.updateMany({ where: { orderId, status: { not: "CANCELED" } }, data: { status: "CANCELED", canceledAt: new Date() } });
  const net = await netSoldByItem(tx, orderId);
  const tracked = new Set((await tx.item.findMany({ where: { id: { in: [...net.keys()] }, trackStock: true }, select: { id: true } })).map((i) => i.id));
  for (const [itemId, qtyMilli] of net) {
    if (qtyMilli > 0 && tracked.has(itemId)) {
      await moveStock(tx, { itemId, direction: "IN", reason: "REVERSAL", qtyMilli, note: `Cancelamento do pedido nº ${number}`, orderId, createdById: userId });
    }
  }
}

/**
 * Fecha o pedido com o pagamento: grava forma de pagamento e desconto, lança a receita no financeiro
 * e dá baixa no estoque dos itens vendidos que controlam saldo.
 */
export async function payOrderAction(_: FormState, formData: FormData): Promise<FormState> {
  return runAction("PEDIDOS", formData, async (user) => {
    const parsed = parseForm(z.object({ id: uuid("o pedido"), paymentMethodId: uuid("a forma de pagamento"), discount: optionalMoney("Desconto") }), formData);
    if (parsed.state) return parsed.state;
    const { id, paymentMethodId } = parsed.data;

    const method = await db.paymentMethod.findUnique({ where: { id: paymentMethodId } });
    if (!method || !method.active) throw new UserError("Escolha uma forma de pagamento ativa.", { paymentMethodId: "Forma de pagamento inválida" });
    const category = await db.financialCategory.findFirst({ where: { isSystem: true, kind: SYSTEM_CATEGORIES.SALES.kind, name: SYSTEM_CATEGORIES.SALES.name } });
    if (!category) throw new UserError("A categoria “Vendas” não foi encontrada. Reinicie o sistema.");

    await db.$transaction(async (tx) => {
      await lockOpenOrder(tx, id);
      const order = await tx.order.findUniqueOrThrow({ where: { id }, include: { items: { include: { item: { select: { trackStock: true } } } } } });
      if (order.items.length === 0) throw new UserError("O pedido não tem itens.");
      const subtotal = order.items.reduce((s, l) => s + l.totalCents, 0);
      const discount = parsed.data.discount ?? 0;
      if (discount > subtotal) throw new UserError("O desconto não pode ser maior que o total do pedido.", { discount: "Maior que o total" });
      const total = subtotal - discount + order.freightCents;

      await tx.order.update({ where: { id }, data: { status: "PAID", paidAt: new Date(), paymentMethodId, discountCents: discount, totalCents: total } });
      if (total > 0) {
        await tx.financialEntry.create({
          data: {
            kind: "INCOME", status: "PAID", description: `Pedido nº ${order.number} — ${orderWho(order)}`, amountCents: total, date: dateOnly(todayString()),
            categoryId: category.id, paymentMethodId, customerId: order.customerId, source: "ORDER", orderId: id, createdById: user.id,
          },
        });
      }
      for (const l of order.items) {
        if (l.item.trackStock) await moveStock(tx, { itemId: l.itemId, direction: "OUT", reason: "SALE", qtyMilli: l.qtyMilli, orderId: id, createdById: user.id });
      }
      await audit({ action: "pedido.pagou", entity: "pedido", entityId: id, userId: user.id, actor: user.email, data: { numero: order.number, total, desconto: discount, frete: order.freightCents, pagamento: method.name } }, tx);
    });
    return { redirectTo: `/pedidos/${id}` };
  });
}

const STAGE_ORDER = ["RECEIVED", "PREPARING", "ON_THE_WAY", "DELIVERED"] as const;

/** Muda a etapa da entrega de um pedido de delivery (novo → em preparo → saiu para entrega → entregue). */
export async function setDeliveryStageAction(_: FormState, formData: FormData): Promise<FormState> {
  return runAction("PEDIDOS", formData, async (user) => {
    const parsed = parseForm(z.object({ id: uuid("o pedido"), stage: requiredEnum(STAGE_ORDER, "Etapa") }), formData);
    if (parsed.state) return parsed.state;
    const { id, stage } = parsed.data;
    await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ status: string; deleted: boolean; channel: string; stage: string | null }[]>`SELECT status::text, (deleted_at IS NOT NULL) AS deleted, channel::text, delivery_stage::text AS stage FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
      if (rows.length === 0 || rows[0].deleted) throw new UserError("Pedido não encontrado.");
      if (rows[0].channel !== "DELIVERY") throw new UserError("Só pedidos de delivery têm etapa de entrega.");
      if (rows[0].status === "CANCELED") throw new UserError("Este pedido está cancelado.");
      const order = await tx.order.update({ where: { id }, data: { deliveryStage: stage } });
      await audit({ action: "pedido.entrega", entity: "pedido", entityId: id, userId: user.id, actor: user.email, data: { numero: order.number, de: rows[0].stage ?? "RECEIVED", para: stage } }, tx);
    });
    return { success: "Etapa atualizada." };
  });
}

/** Cancela o pedido. Se já estava pago, estorna a receita e devolve o estoque. */
export async function cancelOrderAction(_: FormState, formData: FormData): Promise<FormState> {
  return runAction("PEDIDOS", formData, async (user) => {
    const parsed = parseForm(z.object({ id: uuid("o pedido") }), formData);
    if (parsed.state) return parsed.state;
    const { id } = parsed.data;

    await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ status: string; deleted: boolean }[]>`SELECT status::text, (deleted_at IS NOT NULL) AS deleted FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
      if (rows.length === 0 || rows[0].deleted) throw new UserError("Pedido não encontrado.");
      if (rows[0].status === "CANCELED") throw new UserError("Este pedido já está cancelado.");
      const wasPaid = rows[0].status === "PAID";

      const order = await tx.order.update({ where: { id }, data: { status: "CANCELED", canceledAt: new Date() } });
      if (wasPaid) await revertPaidOrder(tx, id, order.number, user.id);
      await audit({ action: "pedido.cancelou", entity: "pedido", entityId: id, userId: user.id, actor: user.email, data: { numero: order.number, estava_pago: wasPaid, total: formatMoney(order.totalCents) } }, tx);
    });
    return { redirectTo: `/pedidos/${id}` };
  });
}

/**
 * Exclui o pedido: se estava pago, a receita é cancelada e o estoque volta; o pedido some das listas.
 * Nenhuma linha é apagada do banco (o histórico do caixa e do estoque continua fechando); o que foi
 * excluído fica registrado na auditoria, com os itens e o valor.
 */
export async function deleteOrderAction(_: FormState, formData: FormData): Promise<FormState> {
  return runAction("PEDIDOS", formData, async (user) => {
    const parsed = parseForm(z.object({ id: uuid("o pedido") }), formData);
    if (parsed.state) return parsed.state;
    const { id } = parsed.data;

    await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ status: string; deleted: boolean }[]>`SELECT status::text, (deleted_at IS NOT NULL) AS deleted FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
      if (rows.length === 0 || rows[0].deleted) throw new UserError("Pedido não encontrado.");
      const wasStatus = rows[0].status;

      await tx.$executeRaw`SELECT set_config('app.order_edit', 'on', true)`;
      const order = await tx.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
      if (wasStatus !== "CANCELED") {
        await tx.order.update({ where: { id }, data: { status: "CANCELED", canceledAt: new Date() } });
        if (wasStatus === "PAID") await revertPaidOrder(tx, id, order.number, user.id);
      }
      await tx.order.update({ where: { id }, data: { deletedAt: new Date() } });
      await audit({
        action: "pedido.excluiu", entity: "pedido", entityId: id, userId: user.id, actor: user.email,
        data: {
          numero: order.number, situacao_anterior: wasStatus, canal: order.channel, quem: orderWho(order), total: formatMoney(order.totalCents),
          frete: order.freightCents, desconto: order.discountCents, itens: order.items.map((l) => ({ item: l.name, qtd: l.qtyMilli / 1000, total: l.totalCents })),
        },
      }, tx);
    });
    return { redirectTo: "/pedidos" };
  });
}
