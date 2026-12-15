"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Search, SlidersHorizontal } from "lucide-react";
import { C } from "@/lib/kmm-theme";

/** Minúsculo e sem acento — "servicos" casa "Serviços". */
function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

export type SecaoFiltro = {
  id: string;
  titulo: string;
  /** Texto curto do que está valendo na seção ("Todas", "3 selecionados"...), mostrado no cabeçalho. */
  resumo: string;
  /** A seção tem um filtro ligado (conta no selo do botão e destaca o resumo). */
  ativa: boolean;
  conteudo: ReactNode;
};

/**
 * Menu "Filtros" em sanfona (pedido por Heder em 2026-12-15, Downstream › Alocação por sprint e Demandas): um botão que abre um painel
 * com uma seção por filtro; abrir uma seção fecha a anterior. Cada seção mostra no cabeçalho o que está valendo, então dá para ver o filtro
 * sem abrir. O selo do botão conta as seções com filtro ligado; "Limpar filtros" volta tudo ao padrão (`aoLimpar`).
 */
export default function FiltrosSanfona({ secoes, aoLimpar, rotulo = "Filtros" }: { secoes: SecaoFiltro[]; aoLimpar: () => void; rotulo?: string }) {
  const [aberto, setAberto] = useState(false);
  const [secaoAberta, setSecaoAberta] = useState<string | null>(secoes[0]?.id ?? null);
  const ref = useRef<HTMLDivElement>(null);
  const ligados = secoes.filter((s) => s.ativa).length;

  useEffect(() => {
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
  }, []);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        className="kmm-btn"
        aria-expanded={aberto}
        aria-haspopup="true"
        onClick={() => setAberto((a) => !a)}
        style={ligados ? { borderColor: C.orange, color: C.orange, background: "#FFF1EA" } : undefined}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <SlidersHorizontal size={13} /> {rotulo}
          {ligados > 0 && (
            <span style={{ minWidth: 18, height: 18, borderRadius: 9, background: C.orange, color: "#fff", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px" }}>
              {ligados}
            </span>
          )}
        </span>
      </button>
      {aberto && (
        <div
          className="kmm-card"
          role="region"
          aria-label="Filtros"
          style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 40, width: 360, maxWidth: "calc(100vw - 48px)", maxHeight: "min(640px, 78vh)", overflowY: "auto", padding: 0 }}
        >
          {secoes.map((s) => {
            const abertaAgora = secaoAberta === s.id;
            return (
              <div key={s.id} style={{ borderBottom: `1px solid ${C.border}` }}>
                <button
                  type="button"
                  aria-expanded={abertaAgora}
                  onClick={() => setSecaoAberta(abertaAgora ? null : s.id)}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "11px 14px", background: "none", border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}
                >
                  {abertaAgora ? <ChevronDown size={14} color={C.muted} /> : <ChevronRight size={14} color={C.muted} />}
                  <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{s.titulo}</span>
                  <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: s.ativa ? 700 : 500, color: s.ativa ? C.orange : C.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 170 }}>{s.resumo}</span>
                </button>
                {abertaAgora && <div style={{ padding: "0 14px 12px" }}>{s.conteudo}</div>}
              </div>
            );
          })}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 14px" }}>
            <button
              type="button"
              onClick={aoLimpar}
              disabled={ligados === 0}
              style={{ background: "none", border: "none", cursor: ligados ? "pointer" : "default", color: ligados ? C.orange : C.faint, fontSize: 12.5, fontWeight: 700, fontFamily: "inherit", padding: 0 }}
            >
              Limpar filtros
            </button>
            <button type="button" className="kmm-btn" onClick={() => setAberto(false)}>
              Fechar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Lista de opções com caixas de marcar, para dentro de uma seção da sanfona (nada marcado = "todos"). `pesquisavel` põe uma caixa de busca no topo
 * (ignora maiúsculas e acentos). `formatar` mostra um rótulo diferente do valor filtrado.
 */
export function ListaChecks({
  opcoes,
  selecionados,
  onChange,
  rotuloTodos,
  formatar,
  pesquisavel = false,
  placeholderBusca = "Digite para buscar…",
  renderMarcador,
}: {
  opcoes: string[];
  selecionados: string[];
  onChange: (v: string[]) => void;
  rotuloTodos: string;
  formatar?: (v: string) => string;
  pesquisavel?: boolean;
  placeholderBusca?: string;
  /** Algo antes do rótulo (ex.: o quadradinho com a cor da Área). */
  renderMarcador?: (v: string) => ReactNode;
}) {
  const [busca, setBusca] = useState("");
  const rotuloDe = (v: string) => formatar?.(v) ?? v;
  const visiveis = useMemo(() => {
    const termo = semAcento(busca);
    return termo ? opcoes.filter((op) => semAcento(rotuloDe(op)).includes(termo)) : opcoes;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opcoes, busca]);
  const alternar = (op: string) => onChange(selecionados.includes(op) ? selecionados.filter((s) => s !== op) : [...selecionados, op]);

  return (
    <div>
      {pesquisavel && (
        <div style={{ position: "relative", marginBottom: 6 }}>
          <Search size={13} color={C.muted} style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
          <input
            type="text"
            className="kmm-input"
            value={busca}
            placeholder={placeholderBusca}
            aria-label="Buscar nas opções"
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && visiveis.length === 1) {
                e.preventDefault();
                alternar(visiveis[0]);
              }
            }}
            style={{ paddingLeft: 28, fontSize: 13 }}
          />
        </div>
      )}
      <div style={{ maxHeight: 220, overflowY: "auto" }}>
        {!busca && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 4px", fontSize: 13, cursor: "pointer", borderBottom: `1px solid ${C.border}`, marginBottom: 3 }}>
            <input type="checkbox" checked={selecionados.length === 0} onChange={() => onChange([])} />
            {rotuloTodos}
          </label>
        )}
        {visiveis.map((op) => (
          <label key={op} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 4px", fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={selecionados.includes(op)} onChange={() => alternar(op)} />
            {renderMarcador?.(op)}
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{rotuloDe(op)}</span>
          </label>
        ))}
        {busca && visiveis.length === 0 && <div style={{ padding: 6, fontSize: 12.5, color: C.muted }}>Nenhum resultado para “{busca}”.</div>}
      </div>
    </div>
  );
}

/** Resumo de uma seleção múltipla para o cabeçalho da seção. */
export function resumoDaSelecao(selecionados: string[], rotuloTodos: string, formatar?: (v: string) => string): string {
  if (selecionados.length === 0) return rotuloTodos;
  if (selecionados.length === 1) return formatar?.(selecionados[0]) ?? selecionados[0];
  return `${selecionados.length} selecionados`;
}
