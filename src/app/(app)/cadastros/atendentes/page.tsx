import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireModule } from "@/lib/auth";
import { Badge, Card, EmptyState, param } from "@/components/ui/primitives";
import { AttendantForm } from "@/components/simple-forms";
import { RowActions } from "@/components/row-actions";

export const metadata: Metadata = { title: "Atendentes" };

export default async function AttendantsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { canEdit } = await requireModule("CADASTROS");
  const edit = param((await searchParams).edit);
  const people = await db.attendant.findMany();
  people.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "pt-BR"));
  const editing = canEdit ? people.find((p) => p.id === edit) : undefined;

  return (
    <div className="max-w-3xl space-y-5">
      {canEdit && (
        <Card title={editing ? "Editar atendente" : "Novo atendente"}>
          <AttendantForm initial={editing ? { id: editing.id, name: editing.name } : undefined} />
        </Card>
      )}
      {people.length === 0 ? (
        <EmptyState title="Nenhum atendente" description="Cadastre quem atende as mesas: no pedido de mesa ou comanda você escolhe o atendente." />
      ) : (
        <Card title="Atendentes" padded={false}>
          <ul className="divide-y divide-line">
            {people.map((p) => (
              <li key={p.id} className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${p.active ? "" : "opacity-60"}`}>
                <span className="flex items-center gap-2 text-sm font-medium">{p.name}{!p.active && <Badge>Inativo</Badge>}</span>
                <RowActions entity="atendente" id={p.id} active={p.active} editHref={`/cadastros/atendentes?edit=${p.id}`} canEdit={canEdit} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
