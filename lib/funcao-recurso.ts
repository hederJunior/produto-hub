/**
 * Função (Dev, QA ou PO) de cada recurso do painel "Alocação por sprint" (Roadmap e entregas). Regras PURAS.
 *
 * Origem: antes só existiam Dev e QA, e Dev era o padrão de todo mundo que não estivesse no Cadastro de devs com função "QA". Os POs fazem a validação
 * interna e apareciam como Dev. Decisão do Heder (2026-12-15): os POs vêm do **cadastro de acesso** (AllowedUser com papel PO), sem um segundo
 * cadastro para manter. Ordem de decisão:
 *  1. A pessoa está no Cadastro de devs com uma função preenchida → vale o cadastro (função com "QA" = QA; qualquer outra = Dev);
 *  2. senão, está no cadastro de acesso com papel PO → PO (casando pelo e-mail da Task e, na falta dele, pelo nome sem acento/caixa);
 *  3. senão → Dev (como sempre foi).
 */

export type FuncaoRecurso = "Dev" | "QA" | "PO";
export const FUNCOES_RECURSO: readonly FuncaoRecurso[] = ["Dev", "QA", "PO"];

/** PO do cadastro de acesso (o que GET /api/fluxo-po/pos devolve). */
export type PoDoAcesso = { email: string; nome: string };

export function normalizarNomePessoa(nome: string): string {
  return nome.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

export function ehPapelQA(papel: string | null | undefined): boolean {
  return !!papel && /qa/i.test(papel);
}

export function funcaoDoRecurso(args: {
  nome: string;
  /** E-mail (uniqueName) do responsável nas Tasks do Azure, quando se sabe. */
  email?: string | null;
  /** "Função" do Cadastro de devs (Administração), quando a pessoa está lá. */
  papelNoCadastroDeDevs?: string | null;
  pos: readonly PoDoAcesso[];
}): FuncaoRecurso {
  const papel = String(args.papelNoCadastroDeDevs ?? "").trim();
  if (papel) return ehPapelQA(papel) ? "QA" : "Dev";
  const email = String(args.email ?? "").trim().toLowerCase();
  const nome = normalizarNomePessoa(args.nome);
  const ehPo = args.pos.some((p) => (email && p.email.trim().toLowerCase() === email) || (nome && normalizarNomePessoa(p.nome) === nome));
  return ehPo ? "PO" : "Dev";
}
