"use client";

import { useEffect, useRef } from "react";

const COUNT_PREFIX = /^\(\d+\) /;

/** Quando chega pedido novo: toca um aviso curto e mostra a contagem no título da aba. */
export function NewOrderAlert({ count }: { count: number }) {
  const previous = useRef<number | null>(null);

  useEffect(() => {
    const base = document.title.replace(COUNT_PREFIX, "");
    document.title = count > 0 ? `(${count}) ${base}` : base;
    if (previous.current !== null && count > previous.current) {
      try {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
        osc.start();
        osc.stop(ctx.currentTime + 0.6);
      } catch {
        // o navegador pode bloquear o som até o primeiro toque na tela
      }
    }
    previous.current = count;
    return () => {
      document.title = document.title.replace(COUNT_PREFIX, "");
    };
  }, [count]);

  return null;
}
