"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { C } from "@/lib/kmm-theme";

export type FerramentaGaveta = { id: string; titulo: string; descricao: string; icone: ReactNode; aoAbrir: () => void };

/**
 * Gaveta lateral oculta (pedido por Heder em 2026-12-15): fica recolhida na borda direita da tela, só com uma aba; ao clicar, desliza para dentro
 * e mostra as ferramentas (ex.: Esforço por sprint, Planejar capacidade). Escolher uma ferramenta recolhe a gaveta e abre a ferramenta.
 * Fecha também com Esc, no X e clicando fora.
 */
export default function GavetaFerramentas({ ferramentas, titulo = "Ferramentas" }: { ferramentas: FerramentaGaveta[]; titulo?: string }) {
  const [aberta, setAberta] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberta) return;
    function aoClicarFora(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberta(false);
    }
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") setAberta(false);
    }
    document.addEventListener("mousedown", aoClicarFora);
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("mousedown", aoClicarFora);
      document.removeEventListener("keydown", aoTeclar);
    };
  }, [aberta]);

  const LARGURA = 300;
  return (
    <div
      ref={ref}
      style={{ position: "fixed", top: 0, right: 0, height: "100vh", width: LARGURA, zIndex: 45, transform: aberta ? "translateX(0)" : `translateX(${LARGURA}px)`, transition: "transform .22s ease", pointerEvents: "none" }}
    >
      {/* Aba sempre visível, colada na borda direita */}
      <button
        type="button"
        aria-label={aberta ? `Recolher ${titulo}` : `Abrir ${titulo}`}
        aria-expanded={aberta}
        title={titulo}
        onClick={() => setAberta((a) => !a)}
        style={{ position: "absolute", top: "42%", left: -34, width: 34, padding: "14px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, background: "#fff", border: `1px solid ${C.border}`, borderRight: "none", borderRadius: "10px 0 0 10px", boxShadow: "-2px 2px 8px rgba(30,27,24,.08)", cursor: "pointer", color: C.muted, fontFamily: "inherit", pointerEvents: "auto" }}
      >
        {aberta ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        <span style={{ writingMode: "vertical-rl", fontSize: 12, fontWeight: 700, letterSpacing: ".04em", color: C.text }}>{titulo}</span>
      </button>
      <aside
        aria-label={titulo}
        aria-hidden={!aberta}
        style={{ height: "100%", background: "#fff", borderLeft: `1px solid ${C.border}`, boxShadow: aberta ? "-8px 0 24px rgba(30,27,24,.12)" : "none", padding: "18px 16px", overflowY: "auto", pointerEvents: aberta ? "auto" : "none" }}
      >
        <div style={{ display: "flex", alignItems: "center", marginBottom: 14 }}>
          <span style={{ fontFamily: "Sora,sans-serif", fontWeight: 800, fontSize: 15, color: C.text }}>{titulo}</span>
          <button type="button" aria-label="Recolher" onClick={() => setAberta(false)} tabIndex={aberta ? 0 : -1} style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: C.muted, display: "flex", padding: 4 }}>
            <X size={16} />
          </button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {ferramentas.map((f) => (
            <button
              key={f.id}
              type="button"
              tabIndex={aberta ? 0 : -1}
              onClick={() => {
                setAberta(false);
                f.aoAbrir();
              }}
              style={{ display: "flex", alignItems: "flex-start", gap: 11, textAlign: "left", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 13px", cursor: "pointer", fontFamily: "inherit" }}
            >
              <span style={{ width: 30, height: 30, borderRadius: 8, background: "#FFF1EA", color: C.orange, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{f.icone}</span>
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: C.text }}>{f.titulo}</span>
                <span style={{ fontSize: 12, color: C.muted, lineHeight: 1.4 }}>{f.descricao}</span>
              </span>
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}
