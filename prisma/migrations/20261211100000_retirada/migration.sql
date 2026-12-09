-- Cardápio online: o cliente escolhe entre receber em casa ou retirar no restaurante.
ALTER TABLE "orders" ADD COLUMN "pickup" BOOLEAN NOT NULL DEFAULT false;
