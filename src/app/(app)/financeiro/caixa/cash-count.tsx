"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { formatMoney, parseMoney } from "@/lib/money";

/** Conferência do dinheiro da gaveta: o valor contado não é gravado, só calcula a diferença na tela. */
export function CashCount({ expectedCents }: { expectedCents: number }) {
  const [counted, setCounted] = useState("");
  const cents = counted.trim() ? parseMoney(counted) : null;
  const diff = cents === null ? null : cents - expectedCents;
  return (
    <div className="space-y-3">
      <div className="no-print max-w-xs">
        <label htmlFor="cash-counted" className="label">Dinheiro contado na gaveta</label>
        <input id="cash-counted" inputMode="decimal" placeholder="0,00" value={counted} onChange={(e) => setCounted(e.target.value)} className="input" />
      </div>
      {diff !== null && (
        <p
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm ${diff === 0 ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}
        >
          {diff === 0 ? (
            <strong>Caixa conferido: o dinheiro contado bate com o esperado.</strong>
          ) : diff > 0 ? (
            <>Sobra de <strong>{formatMoney(diff)}</strong> em relação ao esperado ({formatMoney(expectedCents)}).</>
          ) : (
            <>Falta de <strong>{formatMoney(-diff)}</strong> em relação ao esperado ({formatMoney(expectedCents)}).</>
          )}
        </p>
      )}
    </div>
  );
}

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="no-print btn btn-outline">
      <Printer className="size-4" /> Imprimir
    </button>
  );
}
