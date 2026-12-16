"use client";

import { useEffect, useRef, useState } from "react";
import { Ban } from "lucide-react";
import { PASTEL } from "@/lib/kmm-theme";
import { NOTA_CONTAGEM_BLOQUEIO, ROTULO_BLOQUEIO, descreverMotivos, rotuloPosicao, type LinhaBloqueio } from "@/lib/bloqueio-clientes";

/**
 * Clientes "Bloqueados para novas demandas" (regra em lib/bloqueio-clientes.ts, verificada uma vez por dia pelo JOB
 * "bloqueio-clientes"). Este arquivo tem o hook que lê o resultado guardado e os dois avisos que as telas mostram.
 */

type Estado = { bloqueios: LinhaBloqueio[]; verificadoEm: string | null; carregando: boolean };

/** Lê os clientes bloqueados da última verificação (uma chamada por tela). Se não houver dado, a tela segue sem aviso. */
export function useBloqueios(): Estado {
  const [estado, setEstado] = useState<Estado>({ bloqueios: [], verificadoEm: null, carregando: true });
  useEffect(() => {
    let cancelado = false;
    fetch("/api/clientes/bloqueios", { cache: "no-store" })
      .then((res) => res.json())
      .then((j) => !cancelado && setEstado({ bloqueios: j.bloqueios ?? [], verificadoEm: j.verificadoEm ?? null, carregando: false }))
      .catch(() => !cancelado && setEstado({ bloqueios: [], verificadoEm: null, carregando: false }));
    return () => {
      cancelado = true;
    };
  }, []);
  return estado;
}

/** Aviso de UM cliente (Gestão de clientes e detalhe do card na etapa 1.1). */
export function AvisoBloqueioCliente({ bloqueio, comCliente }: { bloqueio: LinhaBloqueio; comCliente?: boolean }) {
  return (
    <div role="status" style={{ display: "flex", gap: 11, alignItems: "flex-start", background: PASTEL.red.bg, border: "1px solid #F5C9C4", borderLeft: "4px solid #DD3322", borderRadius: 12, padding: "11px 14px", fontSize: 13, lineHeight: 1.4 }}>
      <Ban size={17} color="#DD3322" style={{ flexShrink: 0, marginTop: 1 }} />
      <div>
        <div style={{ fontWeight: 600, color: "#B42318" }}>{comCliente ? `${bloqueio.cliente}: ${ROTULO_BLOQUEIO.toLowerCase()}` : ROTULO_BLOQUEIO}</div>
        <div style={{ color: "#5C3A36", marginTop: 2 }}>{descreverMotivos(bloqueio)}.</div>
        <div style={{ color: "#8A6F6B", fontSize: 11.5, marginTop: 3 }}>{rotuloPosicao(bloqueio.verificadoEm)}.</div>
        {!comCliente && <div style={{ color: "#8A6F6B", fontSize: 11.5, marginTop: 2 }}>{NOTA_CONTAGEM_BLOQUEIO}</div>}
      </div>
    </div>
  );
}

/**
 * Clientes bloqueados no Fluxo do PO (pedido do Heder, 2026-12-16): em vez da faixa vermelha fixa, um ícone com o número de clientes bloqueados;
 * ao clicar abre a lista (cliente e motivo) com a data/hora da posição. Sem clientes bloqueados, não aparece.
 */
export function BotaoClientesBloqueados({ bloqueios, verificadoEm }: { bloqueios: LinhaBloqueio[]; verificadoEm: string | null }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    function aoClicarFora(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    }
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === "Escape") setAberto(false);
    }
    document.addEventListener("mousedown", aoClicarFora);
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("mousedown", aoClicarFora);
      document.removeEventListener("keydown", aoTeclar);
    };
  }, [aberto]);
  if (!bloqueios.length) return null;
  const titulo = `${bloqueios.length === 1 ? "1 cliente bloqueado" : `${bloqueios.length} clientes bloqueados`} para novas demandas`;
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        aria-label={titulo}
        aria-expanded={aberto}
        title={titulo}
        onClick={() => setAberto((a) => !a)}
        style={{ position: "relative", width: 38, height: 38, borderRadius: 12, border: "1px solid #F5C9C4", background: aberto ? "#FBDAD6" : PASTEL.red.bg, color: "#DD3322", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", padding: 0 }}
      >
        <Ban size={18} />
        <span style={{ position: "absolute", top: -6, right: -6, minWidth: 18, height: 18, borderRadius: 9, background: "#DD3322", color: "#fff", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px", boxShadow: "0 0 0 2px #fff" }}>{bloqueios.length}</span>
      </button>
      {aberto && (
        <div role="dialog" aria-label={titulo} className="kmm-card" style={{ position: "absolute", top: "calc(100% + 8px)", right: 0, zIndex: 40, width: 400, maxWidth: "calc(100vw - 48px)", maxHeight: "min(520px, 70vh)", overflowY: "auto", padding: 0 }}>
          <div style={{ padding: "12px 14px", borderBottom: "1px solid #F5C9C4", background: PASTEL.red.bg, borderRadius: "12px 12px 0 0" }}>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: "#B42318" }}>{titulo}</div>
            {verificadoEm ? <div style={{ fontSize: 11.5, color: "#8A6F6B", marginTop: 2 }}>{rotuloPosicao(verificadoEm)}.</div> : null}
          </div>
          <ul style={{ listStyle: "none", margin: 0, padding: "4px 0" }}>
            {bloqueios.map((b) => (
              <li key={b.cliente} style={{ padding: "8px 14px", borderBottom: "1px solid #F4EFEA", fontSize: 13, lineHeight: 1.35 }}>
                <div style={{ fontWeight: 600, color: "#1E1B18" }}>{b.cliente}</div>
                <div style={{ color: "#5C3A36", fontSize: 12.5 }}>{descreverMotivos(b)}</div>
              </li>
            ))}
          </ul>
          <div style={{ padding: "8px 14px 10px", fontSize: 11.5, color: "#8A6F6B" }}>{NOTA_CONTAGEM_BLOQUEIO}</div>
        </div>
      )}
    </div>
  );
}
