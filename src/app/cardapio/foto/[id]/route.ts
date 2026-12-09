import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { loadSettings } from "@/lib/access";

export const dynamic = "force-dynamic";

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Foto do item no cardápio online (pública). O endereço leva `?v=` com a data da última troca, então o navegador
 * pode guardar a foto por muito tempo e busca outra quando ela muda. Tipo vindo do banco (já conferido no envio).
 */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidRe.test(id)) return new Response("Não encontrado", { status: 404 });
  const settings = await loadSettings();
  if (!settings.features.includes("CARDAPIO_ONLINE") || settings.blocked) return new Response("Não encontrado", { status: 404 });

  const photo = await db.itemPhoto.findUnique({ where: { itemId: id } });
  if (!photo) return new Response("Não encontrado", { status: 404 });
  return new Response(photo.data as unknown as BodyInit, {
    headers: {
      "Content-Type": photo.contentType,
      "Content-Length": String(photo.sizeBytes),
      "Cache-Control": "public, max-age=2592000",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
