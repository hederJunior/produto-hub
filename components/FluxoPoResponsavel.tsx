"use client";

import { useEffect, useRef, useState } from "react";
import { UserPlus, UserRound } from "lucide-react";
import { C, PASTEL } from "@/lib/kmm-theme";
import type { PbiFluxo } from "@/lib/fluxo-po";

/**
 * Responsável do card no Fluxo do PO (pedido do Heder, 2026-12-08): mostra o Responsável (Assigned To) do PBI ou "Sem responsável" e, para quem
 * pode movimentar, o atalho "Alocar responsável" (ou "Trocar") que lista os POs do cadastro de acesso e grava a escolha no Azure
 * (Responsável e PO). A gravação e a regra ficam no servidor (PUT /api/fluxo-po/pbi/{id}/responsavel).
 */

export type Po = { email: string; nome: string };

// A lista de POs muda raramente: uma busca por carregamento da página, compartilhada por todos os cards.
let promessaDosPos: Promise<Po[]> | null = null;
export function carregarPos(): Promise<Po[]> {
  if (!promessaDosPos) {
    promessaDosPos = fetch("/api/fluxo-po/pos", { cache: "no-store" })
      .then(async (res) => {
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.erro ?? "Não foi possível carregar a lista de POs.");
        return (j.pos ?? []) as Po[];
      })
      .catch((e) => {
        promessaDosPos = null; // tenta de novo na próxima abertura
        throw e;
      });
  }
  return promessaDosPos;
}

export default function FluxoPoResponsavel({
  pbi,
  podeAlocar,
  aoAlocar,
  compacto,
}: {
  pbi: Pick<PbiFluxo, "id" | "responsavel" | "responsavelEmail">;
  podeAlocar: boolean;
  /** Chamado com o PBI como ficou no Azure depois da gravação. */
  aoAlocar: (pbi: PbiFluxo) => void;
  /** Versão do cabeçalho do detalhe (sem o espaço extra do card). */
  compacto?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<Po[] | null>(null);
  const [gravando, setGravando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const tem = !!pbi.responsavel.trim();

  useEffect(() => {
    if (!aberto) return;
    let cancelado = false;
    setErro(null);
    carregarPos().then(
      (l) => !cancelado && setPos(l),
      (e) => !cancelado && setErro(e instanceof Error ? e.message : "Não foi possível carregar a lista de POs.")
    );
    const fora = (ev: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(ev.target as Node)) setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    return () => {
      cancelado = true;
      document.removeEventListener("mousedown", fora);
    };
  }, [aberto]);

  async function escolher(po: Po) {
    setGravando(po.email);
    setErro(null);
    try {
      const res = await fetch(`/api/fluxo-po/pbi/${pbi.id}/responsavel`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: po.email }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErro(res.status === 409 ? "O PBI foi alterado por outra pessoa. Atualize o quadro e tente de novo." : (j.erro ?? "Não foi possível alocar o responsável."));
        return;
      }
      setAberto(false);
      aoAlocar(j.pbi as PbiFluxo);
    } catch {
      setErro("Não foi possível falar com o servidor. Nada foi alterado.");
    } finally {
      setGravando(null);
    }
  }

  return (
    <div ref={raiz} style={{ position: "relative", display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: compacto ? 0 : 8, fontSize: 11.5 }}>
      <span
        title={tem ? `Responsável (Assigned To): ${pbi.responsavel}` : "O PBI não tem responsável"}
        style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0, color: tem ? C.muted : "#8a5a00", background: tem ? "transparent" : PASTEL.amber.bg, borderRadius: 7, padding: tem ? 0 : "1px 8px", fontWeight: tem ? 400 : 600 }}
      >
        <UserRound size={12} style={{ flexShrink: 0 }} />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{tem ? `Responsável: ${pbi.responsavel}` : "Sem responsável"}</span>
      </span>
      {podeAlocar && (
        <button
          type="button"
          draggable={false}
          aria-haspopup="menu"
          aria-expanded={aberto}
          onClick={() => setAberto((v) => !v)}
          title={tem ? "Trocar o responsável (escolha um PO)" : "Vincular um PO como responsável pelo card"}
          style={{ display: "inline-flex", alignItems: "center", gap: 4, border: `1px solid ${C.border}`, background: "#fff", borderRadius: 7, padding: "1px 8px", fontFamily: "inherit", fontSize: 11.5, color: C.text, cursor: "pointer" }}
        >
          <UserPlus size={11} />
          {tem ? "Trocar" : "Alocar responsável"}
        </button>
      )}
      {aberto && (
        <div role="menu" style={{ position: "absolute", left: 0, top: "100%", marginTop: 4, zIndex: 6, minWidth: 230, maxWidth: 300, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 10, boxShadow: "0 8px 24px rgba(30,27,24,.14)", padding: 4 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: C.muted, padding: "5px 10px 3px" }}>Escolha o PO responsável</div>
          {!pos && !erro && <div style={{ padding: "7px 10px", fontSize: 12, color: C.muted }}>Carregando POs…</div>}
          {pos && pos.length === 0 && <div style={{ padding: "7px 10px", fontSize: 12, color: C.muted }}>Nenhum PO no cadastro de acesso.</div>}
          {pos?.map((p) => {
            const atual = p.email === pbi.responsavelEmail.trim().toLowerCase();
            return (
              <button
                key={p.email}
                type="button"
                role="menuitem"
                disabled={gravando !== null}
                onClick={() => escolher(p)}
                style={{ display: "flex", width: "100%", alignItems: "center", gap: 8, textAlign: "left", border: "none", background: atual ? C.soft : "transparent", cursor: gravando ? "wait" : "pointer", fontFamily: "inherit", fontSize: 12.5, color: C.text, padding: "7px 10px", borderRadius: 8 }}
              >
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.nome}</span>
                {gravando === p.email ? <span style={{ fontSize: 10.5, color: C.muted }}>gravando…</span> : atual ? <span style={{ fontSize: 10.5, color: C.muted }}>atual</span> : null}
              </button>
            );
          })}
          {erro && (
            <div role="alert" style={{ margin: "4px 6px 6px", fontSize: 11.5, color: C.red, background: "#FBE7E4", borderRadius: 8, padding: "5px 8px" }}>
              {erro}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
