-- Edição de pedido já pago e exclusão de pedido.
--
-- Pedido pago continua protegido no banco: só a aplicação, dentro de uma transação que liga
-- `app.order_edit`, pode corrigir itens e valores (e ela também acerta estoque e financeiro).
-- "Excluir" nunca apaga linhas: o pedido é cancelado (receita estornada, estoque devolvido) e
-- marcado como excluído, sumindo das listas; o histórico fica na auditoria.

ALTER TABLE "orders" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);
ALTER TABLE "orders" ADD CONSTRAINT "orders_deleted" CHECK ("deleted_at" IS NULL OR "status" = 'CANCELED');

CREATE OR REPLACE FUNCTION "check_order"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  editing boolean := coalesce(current_setting('app.order_edit', true), '') = 'on';
BEGIN
  IF OLD.status = 'CANCELED' THEN
    -- única alteração permitida em pedido cancelado: marcá-lo como excluído
    IF editing AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
       AND (to_jsonb(NEW) - 'deleted_at' - 'updated_at') = (to_jsonb(OLD) - 'deleted_at' - 'updated_at') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION '[regra] Pedido cancelado não pode ser alterado.';
  END IF;
  IF OLD.status = 'PAID' THEN
    IF NEW.status NOT IN ('PAID', 'CANCELED') THEN
      RAISE EXCEPTION '[regra] Pedido pago só pode ser cancelado.';
    END IF;
    IF NEW.status = 'PAID' AND NOT editing
       AND (NEW.total_cents <> OLD.total_cents OR NEW.discount_cents <> OLD.discount_cents OR NEW.freight_cents <> OLD.freight_cents) THEN
      RAISE EXCEPTION '[regra] Pedido pago não pode ser alterado.';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION "check_order_item"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  st "OrderStatus";
  editing boolean := coalesce(current_setting('app.order_edit', true), '') = 'on';
BEGIN
  SELECT status INTO st FROM orders WHERE id = COALESCE(NEW.order_id, OLD.order_id);
  IF st IS DISTINCT FROM 'OPEN' AND NOT (editing AND st = 'PAID') THEN
    RAISE EXCEPTION '[regra] Só é possível alterar os itens de um pedido aberto.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
