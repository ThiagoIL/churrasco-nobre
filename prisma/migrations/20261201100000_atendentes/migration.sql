-- Cadastro de atendentes e atendente no pedido de mesa/comanda.
CREATE TABLE "attendants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "attendants_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "attendants_name_key" ON "attendants"("name");
CREATE UNIQUE INDEX "attendants_name_ci" ON "attendants" (lower("name"));

-- O pedido guarda o nome no momento (o histórico não muda se o atendente for renomeado ou excluído).
ALTER TABLE "orders" ADD COLUMN "attendant_id" UUID;
ALTER TABLE "orders" ADD COLUMN "attendant_name" TEXT;
ALTER TABLE "orders" ADD CONSTRAINT "orders_attendant_id_fkey" FOREIGN KEY ("attendant_id") REFERENCES "attendants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
