// Fechamento de caixa: agrupa o que entrou e saiu no dia por forma de pagamento. Regra pura, sem servidor.

export type MethodBucket = "PIX" | "CASH" | "CARD" | "OTHER";

export const BUCKET_LABELS: Record<MethodBucket, string> = { PIX: "Pix", CASH: "Dinheiro", CARD: "Cartão", OTHER: "Outras formas" };
export const BUCKET_ORDER: MethodBucket[] = ["PIX", "CASH", "CARD", "OTHER"];

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Classifica o nome de uma forma de pagamento cadastrada em Pix, dinheiro, cartão ou outra. */
export function methodBucket(name: string | null | undefined): MethodBucket {
  if (!name) return "OTHER";
  const n = plain(name);
  if (/\bpix\b/.test(n)) return "PIX";
  if (/dinheiro|especie|\bcash\b/.test(n)) return "CASH";
  if (/cartao|credito|debito|visa|master|\belo\b|maquin/.test(n)) return "CARD";
  return "OTHER";
}

export type MethodTotal = { methodId: string | null; name: string; count: number; cents: number };
export type BucketTotals = Record<MethodBucket, { count: number; cents: number }>;

/** Soma os totais por forma de pagamento nos quatro grupos do fechamento. */
export function bucketTotals(rows: MethodTotal[]): BucketTotals {
  const out: BucketTotals = { PIX: { count: 0, cents: 0 }, CASH: { count: 0, cents: 0 }, CARD: { count: 0, cents: 0 }, OTHER: { count: 0, cents: 0 } };
  for (const r of rows) {
    const b = out[methodBucket(r.methodId ? r.name : null)];
    b.count += r.count;
    b.cents += r.cents;
  }
  return out;
}

/** Dinheiro que deve estar na gaveta: dinheiro recebido − dinheiro pago em despesas. */
export const expectedCash = (receivedCash: number, paidCash: number) => receivedCash - paidCash;
