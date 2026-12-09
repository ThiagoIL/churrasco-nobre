import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/auth";
import { requireFeature } from "@/lib/features";
import { centsToInput } from "@/lib/money";
import { Card } from "@/components/ui/primitives";
import { MenuSettingsForm } from "@/app/(app)/cadastros/cardapio/menu-settings-form";
import { CopyLink } from "@/app/(app)/cadastros/cardapio/copy-link";

export const metadata: Metadata = { title: "Cardápio online" };

export default async function MenuSettingsPage() {
  const { canEdit } = await requireModule("CADASTROS");
  await requireFeature("CARDAPIO_ONLINE");
  const [config, onMenu, withoutPhoto, notSellable] = await Promise.all([
    db.systemSettings.findUnique({ where: { id: "singleton" } }),
    db.item.count({ where: { active: true, sellable: true, showOnline: true } }),
    db.item.count({ where: { active: true, sellable: true, showOnline: true, photo: { is: null } } }),
    db.item.count({ where: { active: true, sellable: false } }),
  ]);

  return (
    <div className="max-w-3xl space-y-5">
      <Card title="Link do cardápio" description="Envie este endereço aos clientes (WhatsApp, Instagram, QR code na mesa). Eles escolhem os itens e o pedido chega na tela Delivery.">
        <CopyLink path="/cardapio" />
        <p className="mt-3 text-sm text-muted">
          {onMenu} {onMenu === 1 ? "item aparece" : "itens aparecem"} no cardápio{withoutPhoto > 0 && <> · <strong>{withoutPhoto}</strong> sem foto</>}.{" "}
          Foto, descrição e “aparece no cardápio” ficam no <Link className="underline" href="/cadastros/itens">cadastro de cada item</Link> (só itens marcados como vendidos).
          {notSellable > 0 && ` ${notSellable} item(ns) ativo(s) são só de compra e não aparecem.`}
        </p>
      </Card>
      <Card title="Configuração" description="Frete fixo e pedido mínimo valem para todos os pedidos feitos pelo cardápio.">
        <MenuSettingsForm
          canEdit={canEdit}
          initial={{
            open: config?.menuOpen ?? true,
            freight: config?.menuFreightCents ? centsToInput(config.menuFreightCents) : "",
            minOrder: config?.menuMinOrderCents ? centsToInput(config.menuMinOrderCents) : "",
            phone: config?.menuPhone ?? "",
            notice: config?.menuNotice ?? "",
          }}
        />
      </Card>
    </div>
  );
}
