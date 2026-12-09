import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Cardápio",
  description: "Veja o cardápio e faça seu pedido pelo celular.",
  robots: { index: true, follow: true },
};

/** Área pública do cliente: sem menu do sistema, sem login. */
export default function MenuLayout({ children }: { children: ReactNode }) {
  return <div className="min-h-screen bg-[#faf6ee] text-ink">{children}</div>;
}
