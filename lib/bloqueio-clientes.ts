/**
 * Regra interna "Bloqueado para novas demandas" (pedido por Heder em 2026-11-24): um cliente fica bloqueado de
 * abrir novas demandas quando chega a 3 demandas em Backlog, OU a 3 em Execução, OU a 3 em HML com cliente.
 * Só regras PURAS (sem fetch) — a verificação diária (JOB) e as telas usam este módulo; o resultado é
 * guardado na tabela ClienteBloqueio e as telas leem de lá (lib/bloqueio-clientes-servidor.ts).
 *
 * Definições (decisões minhas, registradas em docs/decisoes-e-conhecimento.md):
 * - "chegar a 3" = 3 ou mais;
 * - Backlog = a mesma lista "Demandas em backlog" da Gestão de clientes (State Backlog nas etapas Backlog, Análise ou Comitê);
 * - Execução = State Execução (qualquer etapa); HML com cliente = State Teste Aceite Usuário;
 * - conta KMM4 + KMM5 juntos, por cliente (campo Custom.Cliente); "KMM (INTERNO)" e PBI sem cliente ficam de fora;
 * - (2026-11-24) demandas de algumas Area Paths NÃO entram na conta (AREAS_FORA_DA_CONTA): as esteiras SWAT, Ecossistema e
 *   Obrigações Legais e Financeiras e o Area Path "KMM5" sem esteira (a raiz do projeto);
 * - não há desbloqueio manual: a verificação do dia seguinte recalcula e libera sozinha quem caiu abaixo de 3.
 */
import { CLIENTE_EXCLUIDO_VIABILIDADE } from "./demandas-agregacao";
import { emBacklogDemanda, norm, type PbiGestaoCliente } from "./gestao-clientes";

export const LIMITE_BLOQUEIO = 3;
export const ROTULO_BLOQUEIO = "Bloqueado para novas demandas";

/**
 * Area Paths cujas demandas NÃO contam para o bloqueio (pedido por Heder em 2026-11-24). As esteiras são comparadas pelo nome
 * depois do "TMS - " (sem acento e sem diferença de maiúsculas: o Azure grava "Obrigacoes Legais e Financeiras"); "KMM5" vale só
 * para o Area Path que é exatamente a raiz do projeto, sem esteira (as esteiras do KMM5 que não estão na lista contam normalmente).
 */
// (2026-12-16) No Azure DevOps a esteira "Obrigações Legais e Financeiras" passou a se chamar "Atualizações Legais e Melhorias Obrigatórias";
// o nome novo vale igual, e o antigo fica na lista por compatibilidade (PBIs antigos, scripts e testes).
export const AREAS_FORA_DA_CONTA = ["SWAT", "Ecossistema", "Atualizações Legais e Melhorias Obrigatórias", "Obrigações Legais e Financeiras", "KMM5"] as const;

/** A demanda é de um Area Path que não conta para o bloqueio? */
export function areaForaDaConta(areaPath: string | null | undefined): boolean {
  const partes = String(areaPath ?? "").split("\\").map((p) => p.trim()).filter(Boolean);
  if (!partes.length) return false;
  const nome = norm(partes[partes.length - 1].replace(/^TMS\s*-\s*/i, ""));
  return AREAS_FORA_DA_CONTA.some((a) => {
    const alvo = norm(a);
    return partes.length === 1 ? nome === alvo && alvo === "kmm5" : nome === alvo && alvo !== "kmm5";
  });
}

export type MotivoBloqueio = "backlog" | "execucao" | "hml";

export const ROTULO_MOTIVO: Record<MotivoBloqueio, string> = {
  backlog: "Backlog",
  execucao: "Execução",
  hml: "HML com cliente",
};

/** Situação de um cliente na verificação do dia. */
export type BloqueioCliente = {
  cliente: string;
  qtdBacklog: number;
  qtdExecucao: number;
  qtdHml: number;
  bloqueado: boolean;
  motivos: MotivoBloqueio[];
};

/** Situação guardada (e devolvida às telas): a avaliação do cliente + o instante da verificação (ISO). */
export type LinhaBloqueio = BloqueioCliente & { verificadoEm: string };

/** Calcula a situação de cada cliente que tem alguma demanda em Backlog, Execução ou HML. Ordem alfabética. */
export function avaliarBloqueios(itens: readonly PbiGestaoCliente[], limite = LIMITE_BLOQUEIO): BloqueioCliente[] {
  const porCliente = new Map<string, BloqueioCliente>();
  for (const p of itens) {
    const cliente = (p.cliente ?? "").trim();
    if (!cliente || norm(cliente) === norm(CLIENTE_EXCLUIDO_VIABILIDADE) || areaForaDaConta(p.areaPath)) continue;
    const estado = norm(p.state);
    const campo = emBacklogDemanda(p) ? "qtdBacklog" : estado === "execucao" ? "qtdExecucao" : estado === "teste aceite usuario" ? "qtdHml" : null;
    if (!campo) continue;
    let b = porCliente.get(cliente);
    if (!b) {
      b = { cliente, qtdBacklog: 0, qtdExecucao: 0, qtdHml: 0, bloqueado: false, motivos: [] };
      porCliente.set(cliente, b);
    }
    b[campo] += 1;
  }
  for (const b of porCliente.values()) {
    b.motivos = [
      ...(b.qtdBacklog >= limite ? (["backlog"] as const) : []),
      ...(b.qtdExecucao >= limite ? (["execucao"] as const) : []),
      ...(b.qtdHml >= limite ? (["hml"] as const) : []),
    ];
    b.bloqueado = b.motivos.length > 0;
  }
  return Array.from(porCliente.values()).sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
}

/** "3 demandas em Backlog · 4 em Execução" — só os motivos que causaram o bloqueio. */
export function descreverMotivos(b: Pick<BloqueioCliente, "qtdBacklog" | "qtdExecucao" | "qtdHml" | "motivos">): string {
  const qtd: Record<MotivoBloqueio, number> = { backlog: b.qtdBacklog, execucao: b.qtdExecucao, hml: b.qtdHml };
  return b.motivos
    .map((m, i) => (i === 0 ? `${qtd[m]} ${qtd[m] === 1 ? "demanda" : "demandas"} em ${ROTULO_MOTIVO[m]}` : `${qtd[m]} em ${ROTULO_MOTIVO[m]}`))
    .join(" · ");
}

/**
 * "Posição em 24/11/2026 22h43" (horário de Brasília): quando a tabela guardada foi calculada. O aviso de bloqueio é uma posição fixa do
 * dia da verificação (pedido do Heder, 2026-11-30), por isso mostra data e hora e não acompanha os filtros da tela.
 */
export function rotuloPosicao(iso: string | null | undefined): string {
  const d = new Date(String(iso ?? ""));
  if (Number.isNaN(d.getTime())) return "Posição em data desconhecida";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return `Posição em ${p.day}/${p.month}/${p.year} ${p.hour}h${p.minute}`;
}

/** Aviso fixo sob o cartão: a contagem é do cliente todo (não muda com o filtro de Squad) e segue as regras do bloqueio, não as do painel de status. */
export const NOTA_CONTAGEM_BLOQUEIO = "Contagem do cliente inteiro, sem filtro de Squad. Não inclui SWAT, Ecossistema, Atualizações Legais e Melhorias Obrigatórias nem KMM5 sem esteira.";

/** Procura o cliente na lista (sem acento e sem diferença de maiúsculas). */
export function acharBloqueio<T extends { cliente: string }>(lista: readonly T[], cliente: string | null | undefined): T | undefined {
  const alvo = norm(cliente);
  if (!alvo) return undefined;
  return lista.find((b) => norm(b.cliente) === alvo);
}
