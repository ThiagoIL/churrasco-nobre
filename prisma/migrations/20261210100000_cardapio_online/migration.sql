-- Cardápio online (pedido pelo celular do cliente) e acompanhamento do delivery.

CREATE TYPE "OrderOrigin" AS ENUM ('INTERNAL', 'ONLINE');
CREATE TYPE "DeliveryStage" AS ENUM ('RECEIVED', 'PREPARING', 'ON_THE_WAY', 'DELIVERED');

-- Pedido: de onde veio, etapa da entrega, link público de acompanhamento e como o cliente pretende pagar.
ALTER TABLE "orders" ADD COLUMN "origin" "OrderOrigin" NOT NULL DEFAULT 'INTERNAL';
ALTER TABLE "orders" ADD COLUMN "delivery_stage" "DeliveryStage";
ALTER TABLE "orders" ADD COLUMN "public_token" TEXT;
ALTER TABLE "orders" ADD COLUMN "online_payment" TEXT;
CREATE UNIQUE INDEX "orders_public_token_key" ON "orders"("public_token");
CREATE INDEX "orders_delivery_idx" ON "orders"("channel", "status", "delivery_stage");

-- Item: aparece no cardápio online e descrição que o cliente lê.
ALTER TABLE "items" ADD COLUMN "show_online" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "items" ADD COLUMN "menu_description" TEXT;

-- Foto do item (separada para não pesar nas consultas de itens).
CREATE TABLE "item_photos" (
    "item_id" UUID NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "item_photos_pkey" PRIMARY KEY ("item_id")
);
ALTER TABLE "item_photos" ADD CONSTRAINT "item_photos_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Configuração do cardápio online (uma só por instalação).
ALTER TABLE "system_settings" ADD COLUMN "menu_open" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "system_settings" ADD COLUMN "menu_freight_cents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "system_settings" ADD COLUMN "menu_min_order_cents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "system_settings" ADD COLUMN "menu_phone" TEXT;
ALTER TABLE "system_settings" ADD COLUMN "menu_notice" TEXT;
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_menu_values" CHECK ("menu_freight_cents" >= 0 AND "menu_min_order_cents" >= 0);
