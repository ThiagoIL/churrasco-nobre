"use client";

import { ActionForm, CheckboxField, FormActions, FormGrid, MoneyField, SubmitButton, TextField, TextareaField } from "@/components/ui/form-kit";
import { saveMenuSettingsAction } from "@/app/(app)/cadastros/actions";

export function MenuSettingsForm({ initial, canEdit }: { initial: { open: boolean; freight: string; minOrder: string; phone: string; notice: string }; canEdit: boolean }) {
  return (
    <ActionForm action={saveMenuSettingsAction} className="space-y-4">
      <CheckboxField name="open" label="Recebendo pedidos pelo cardápio agora" defaultChecked={initial.open} hint="Desmarque para fechar: o cliente continua vendo o cardápio, mas não consegue pedir." />
      <FormGrid cols={3}>
        <MoneyField name="freight" label="Frete (taxa de entrega)" defaultValue={initial.freight} hint="Deixe vazio para entrega grátis." />
        <MoneyField name="minOrder" label="Pedido mínimo" defaultValue={initial.minOrder} hint="Sem contar o frete. Vazio = sem mínimo." />
        <TextField name="phone" label="Telefone do restaurante" defaultValue={initial.phone} maxLength={30} placeholder="(11) 99999-9999" hint="Aparece no cardápio e no acompanhamento." />
      </FormGrid>
      <TextareaField name="notice" label="Aviso no topo do cardápio (opcional)" defaultValue={initial.notice} rows={2} maxLength={300} placeholder="Ex.: Entregamos de terça a domingo, das 11h às 22h. Tempo médio: 45 min." />
      {canEdit && <FormActions><SubmitButton size="lg">Salvar configuração</SubmitButton></FormActions>}
    </ActionForm>
  );
}
