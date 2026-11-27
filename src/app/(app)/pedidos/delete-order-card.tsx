"use client";

import { Trash2 } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form-kit";
import { Card } from "@/components/ui/primitives";
import { deleteOrderAction } from "@/app/(app)/pedidos/actions";

/** Excluir o pedido (dentro da edição). Se estava pago, a receita é cancelada e o estoque volta. */
export function DeleteOrderCard({ id, number, paid }: { id: string; number: number; paid: boolean }) {
  return (
    <Card title="Excluir pedido" description={paid ? "A venda é desfeita: a receita é cancelada, o estoque volta e o pedido some das listas." : "O pedido some das listas."}>
      <ActionForm action={deleteOrderAction}>
        <input type="hidden" name="id" value={id} />
        <SubmitButton variant="danger" confirm={`Excluir o pedido nº ${number}? Esta ação não pode ser desfeita.`}>
          <Trash2 className="size-4" /> Excluir pedido
        </SubmitButton>
      </ActionForm>
    </Card>
  );
}
