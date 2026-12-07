/**
 * Fluxo do PO — "Alocar responsável" no card (SERVIDOR; pedido do Heder em 2026-12-08): vincula um PO ao PBI. Decisão do Heder: grava a MESMA
 * pessoa nos dois campos do Azure, Responsável (System.AssignedTo) e PO (Custom.PO). Quem pode ser escolhido: as pessoas do cadastro de
 * acesso (AllowedUser) com papel de PO. Mesma disciplina das demais gravações: permissão no servidor, PBI lido AGORA, PATCH com `test /rev`
 * (conflito = 409) e TODA tentativa vai para o log (direção "responsavel"). Pode ser usado em qualquer etapa do fluxo.
 */
import { getServiceClient } from "./supabase";
import { ErroFluxoPo, aplicarPatchPbi, exigirPermissaoMovimento, lerPbiFluxoPoAtual, registrarMovimentoNoLog, type UsuarioFluxoPo } from "./fluxo-po-servidor";
import { derivarEtapa, ehPapelPo, type Alteracao, type OperacaoPatch, type PbiFluxo } from "./fluxo-po";
import { CAMPOS_PBI } from "./fluxo-po-campos";
import { linhaDeFalha, linhaDeResponsavel, type ContextoLog, type LinhaLogMovimento } from "./fluxo-po-log";

export type PoDisponivel = { email: string; nome: string };
export type ResultadoResponsavel = { pbi: PbiFluxo; jaTinha: boolean; alteracoes: Alteracao[]; avisos: string[] };

/** Dependências trocáveis só nos testes. */
export type DependenciasResponsavel = {
  listarPos: () => Promise<PoDisponivel[]>;
  lerPbi: (id: number) => Promise<PbiFluxo>;
  aplicarPatch: (id: number, operacoes: OperacaoPatch[]) => Promise<{ rev: number }>;
  registrarLog: (linha: LinhaLogMovimento) => Promise<boolean>;
};

/** As pessoas do cadastro de acesso com papel de PO, em ordem alfabética (nome; sem nome, o e-mail). */
export async function listarPosDoCadastro(): Promise<PoDisponivel[]> {
  const { data, error } = await getServiceClient().from("AllowedUser").select("email, nome, papel");
  if (error) throw new ErroFluxoPo(500, "erro", "Não foi possível ler a lista de POs do cadastro de acesso.");
  return (data ?? [])
    .filter((u) => typeof u.email === "string" && ehPapelPo(typeof u.papel === "string" ? u.papel : null))
    .map((u) => ({ email: String(u.email).trim().toLowerCase(), nome: typeof u.nome === "string" && u.nome.trim() ? u.nome.trim() : String(u.email).trim() }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

const DEPENDENCIAS_REAIS: DependenciasResponsavel = {
  listarPos: listarPosDoCadastro,
  lerPbi: lerPbiFluxoPoAtual,
  aplicarPatch: aplicarPatchPbi,
  registrarLog: registrarMovimentoNoLog,
};

function validarId(valor: unknown): number {
  const n = Number(valor);
  if (!Number.isInteger(n) || n <= 0) throw new ErroFluxoPo(422, "entrada_invalida", "ID do PBI inválido.");
  return n;
}

const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();

export async function alocarResponsavel(params: { id: unknown; email: unknown; usuario: UsuarioFluxoPo; deps?: Partial<DependenciasResponsavel> }): Promise<ResultadoResponsavel> {
  const d = { ...DEPENDENCIAS_REAIS, ...params.deps };
  const idNumerico = Number(params.id);
  const ctx: ContextoLog = {
    workItemId: Number.isInteger(idNumerico) && idNumerico > 0 ? idNumerico : null,
    origem: null,
    destino: "Responsável",
    direcao: "responsavel",
    proposta: false,
    usuario: params.usuario.email,
    usuarioNome: params.usuario.nome?.trim() || null,
    revisaoAntes: null,
    alteracoes: null,
  };
  try {
    const r = await executar(params.usuario, params.id, params.email, d, ctx);
    if (ctx.workItemId !== null && !(await d.registrarLog(linhaDeResponsavel({ ...ctx, workItemId: ctx.workItemId }, r)))) {
      r.avisos.push("O responsável foi alocado, mas não foi possível gravar isso no log da plataforma.");
    }
    return r;
  } catch (e) {
    if (ctx.workItemId !== null) {
      const erro =
        e instanceof ErroFluxoPo ? { codigo: e.codigo, mensagem: e.message, faltas: e.faltas } : { codigo: "erro", mensagem: e instanceof Error ? e.message : "Erro inesperado." };
      await d.registrarLog(linhaDeFalha({ ...ctx, workItemId: ctx.workItemId }, erro));
    }
    throw e;
  }
}

async function executar(usuario: UsuarioFluxoPo, idBruto: unknown, emailBruto: unknown, d: DependenciasResponsavel, ctx: ContextoLog): Promise<ResultadoResponsavel> {
  exigirPermissaoMovimento(usuario);
  const id = validarId(idBruto);
  const email = norm(emailBruto);
  if (!email) throw new ErroFluxoPo(422, "entrada_invalida", "Escolha o PO que será o responsável.");
  const po = (await d.listarPos()).find((p) => norm(p.email) === email);
  if (!po) throw new ErroFluxoPo(422, "regra", "Essa pessoa não está no cadastro de acesso com o papel de PO; nada foi gravado.");

  const pbi = await d.lerPbi(id);
  if (pbi.rev === undefined) throw new ErroFluxoPo(502, "sem_revisao", "O Azure DevOps não informou a revisão do PBI; nada foi gravado.");
  ctx.revisaoAntes = pbi.rev;
  ctx.origem = derivarEtapa(pbi).etapa;
  ctx.destino = `Responsável: ${po.nome}`;

  const responsavelJaEh = norm(pbi.responsavelEmail) === email;
  // O Azure devolve o nome de exibição dele, que pode diferir do nome do cadastro de acesso: se o responsável já é a pessoa, o PO conta como
  // certo quando mostra o mesmo nome que o responsável (foi o que gravamos nos dois campos).
  const poJaEh = norm(pbi.po) === norm(po.nome) || norm(pbi.po) === email || (responsavelJaEh && norm(pbi.po) !== "" && norm(pbi.po) === norm(pbi.responsavel));
  if (responsavelJaEh && poJaEh) {
    return { pbi, jaTinha: true, alteracoes: [], avisos: [`${po.nome} já é o responsável e o PO deste PBI; nada foi alterado.`] };
  }

  const alteracoes: Alteracao[] = [];
  if (!responsavelJaEh) alteracoes.push({ campo: CAMPOS_PBI.responsavel, rotulo: "Responsável", de: pbi.responsavel || null, para: po.nome });
  if (!poJaEh) alteracoes.push({ campo: CAMPOS_PBI.po, rotulo: "PO", de: pbi.po || null, para: po.nome });
  // O Azure identifica a pessoa pelo e-mail; o nome vai só para o log e para a tela.
  const operacoes: OperacaoPatch[] = [{ op: "test", path: "/rev", value: pbi.rev }, ...alteracoes.map((a) => ({ op: "add" as const, path: `/fields/${a.campo}`, value: email }))];
  await d.aplicarPatch(id, operacoes);
  return { pbi: await d.lerPbi(id), jaTinha: false, alteracoes, avisos: [] };
}
