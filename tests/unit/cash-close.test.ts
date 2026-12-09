import { describe, expect, it } from "vitest";
import { bucketTotals, expectedCash, methodBucket } from "@/lib/cash-close";

describe("fechamento de caixa", () => {
  it("classifica as formas de pagamento", () => {
    expect(methodBucket("Pix")).toBe("PIX");
    expect(methodBucket("PIX (chave CNPJ)")).toBe("PIX");
    expect(methodBucket("Dinheiro")).toBe("CASH");
    expect(methodBucket("Espécie")).toBe("CASH");
    expect(methodBucket("Cartão de crédito")).toBe("CARD");
    expect(methodBucket("Débito")).toBe("CARD");
    expect(methodBucket("Vale refeição")).toBe("OTHER");
    expect(methodBucket(null)).toBe("OTHER");
  });

  it("soma por grupo e deixa lançamentos sem forma em 'outras'", () => {
    const t = bucketTotals([
      { methodId: "1", name: "Pix", count: 2, cents: 5000 },
      { methodId: "2", name: "Dinheiro", count: 1, cents: 2500 },
      { methodId: "3", name: "Cartão de crédito", count: 3, cents: 9000 },
      { methodId: "4", name: "Cartão de débito", count: 1, cents: 1000 },
      { methodId: null, name: "Sem forma informada", count: 1, cents: 700 },
    ]);
    expect(t.PIX).toEqual({ count: 2, cents: 5000 });
    expect(t.CASH).toEqual({ count: 1, cents: 2500 });
    expect(t.CARD).toEqual({ count: 4, cents: 10000 });
    expect(t.OTHER).toEqual({ count: 1, cents: 700 });
  });

  it("dinheiro esperado na gaveta", () => expect(expectedCash(10000, 2500)).toBe(7500));
});
