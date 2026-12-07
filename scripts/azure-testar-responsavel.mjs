// Fluxo do PO — valida "Alocar responsável" (Assigned To + PO) no PBI DE TESTE.
// Roda as MESMAS funções da rota PUT /api/fluxo-po/pbi/{id}/responsavel (sem a camada de login). Ao final devolve Responsável e PO ao
// valor original e apaga as linhas de log do teste, mesmo se um passo falhar.
//
// Só aceita o PBI de teste 46766. O terceiro argumento é o e-mail do PO que será alocado no teste (use o seu, para não notificar outra pessoa).
// Uso: node --use-system-ca --env-file=.env --import ./scripts/registrar-ts.mjs scripts/azure-testar-responsavel.mjs 46766 seu.email@empresa.com.br
import { ErroFluxoPo, aplicarPatchPbi, lerPbiFluxoPoAtual } from "../lib/fluxo-po-servidor.ts";
import { CAMPOS_PBI } from "../lib/fluxo-po-campos.ts";
import { alocarResponsavel } from "../lib/fluxo-po-responsavel-servidor.ts";
import { getServiceClient } from "../lib/supabase.ts";

const PBI_DE_TESTE = 46766;
const id = Number(process.argv[2]);
const emailPo = String(process.argv[3] ?? "").trim().toLowerCase();
if (id !== PBI_DE_TESTE || !emailPo.includes("@")) {
  console.error(`Recusado: este script só grava no PBI de teste ${PBI_DE_TESTE}. Uso: ... scripts/azure-testar-responsavel.mjs ${PBI_DE_TESTE} email.do.po@empresa.com.br`);
  process.exit(1);
}

const admin = { email: "script-teste-responsavel@local", nome: "Script de teste (responsável)", tipo: "adm", papel: null };
const cs = { email: "visitante-responsavel@local", nome: "Visitante", tipo: "user", papel: "CS" };
const USUARIOS = [admin.email, cs.email];
const INICIO = new Date(Date.now() - 30_000).toISOString();
const resultados = [];
const registrar = (passo, ok, detalhe = "") => {
  resultados.push({ passo, ok });
  console.log(`${ok ? "OK    " : "FALHOU"} ${passo}${detalhe ? ` — ${detalhe}` : ""}`);
};
async function esperarErro(passo, status, fn) {
  try {
    await fn();
    registrar(passo, false, "deveria ter falhado");
  } catch (e) {
    registrar(passo, e instanceof ErroFluxoPo && e.status === status, e instanceof ErroFluxoPo ? `${e.status} ${e.codigo}` : String(e));
  }
}

// O teste usa uma lista de POs simulada só com o e-mail informado (o cadastro real não é tocado); o Azure e o log são os reais.
const deps = { listarPos: async () => [{ email: emailPo, nome: "PO de teste" }] };

const inicial = await lerPbiFluxoPoAtual(id);
const original = { responsavelEmail: inicial.responsavelEmail ?? "", responsavel: inicial.responsavel ?? "", po: inicial.po ?? "" };
console.log(`PBI ${id}: Responsável "${original.responsavel}" (${original.responsavelEmail}), PO "${original.po}".`);

try {
  const r1 = await alocarResponsavel({ id, email: emailPo, usuario: admin, deps });
  registrar("Aloca: Responsável e PO preenchidos no Azure", !r1.jaTinha && r1.pbi.responsavel !== "" && r1.pbi.po !== "" && r1.pbi.responsavelEmail.toLowerCase() === emailPo, `Responsável "${r1.pbi.responsavel}", PO "${r1.pbi.po}"`);
  registrar("O Responsável e o PO são a mesma pessoa", r1.pbi.responsavel.trim().toLowerCase() === r1.pbi.po.trim().toLowerCase());

  const r2 = await alocarResponsavel({ id, email: emailPo, usuario: admin, deps });
  registrar("Repetir é idempotente (não grava de novo)", r2.jaTinha === true && r2.alteracoes.length === 0);

  await esperarErro("Sem permissão (CS) → 403", 403, () => alocarResponsavel({ id, email: emailPo, usuario: cs, deps }));
  await esperarErro("Quem não é PO do cadastro → 422", 422, () => alocarResponsavel({ id, email: "outra.pessoa@empresa.com.br", usuario: admin, deps }));

  const { data: linhas, error } = await getServiceClient().from("FluxoPoMovimento").select("direcao, resultado").eq("workItemId", id).in("usuario", USUARIOS).gte("criadoEm", INICIO);
  if (error) throw new Error(`Falha ao ler o log: ${error.message}`);
  registrar("Todas as tentativas foram para o log (direção responsavel)", (linhas ?? []).length >= 4 && linhas.every((l) => l.direcao === "responsavel"), JSON.stringify((linhas ?? []).map((l) => l.resultado)));
} finally {
  try {
    const agora = await lerPbiFluxoPoAtual(id);
    const ops = [{ op: "test", path: "/rev", value: agora.rev }];
    const volta = (campo, valor) => (valor ? ops.push({ op: "add", path: `/fields/${campo}`, value: valor }) : ops.push({ op: "remove", path: `/fields/${campo}` }));
    volta(CAMPOS_PBI.responsavel, original.responsavelEmail || original.responsavel);
    volta(CAMPOS_PBI.po, original.po);
    await aplicarPatchPbi(id, ops);
    const final = await lerPbiFluxoPoAtual(id);
    registrar("Responsável e PO do PBI de teste devolvidos ao original", final.responsavel === original.responsavel && final.po === original.po, `Responsável "${final.responsavel}", PO "${final.po}"`);
  } catch (e) {
    registrar("Responsável e PO do PBI de teste devolvidos ao original", false, String(e));
  }
  const { error } = await getServiceClient().from("FluxoPoMovimento").delete().eq("workItemId", id).in("usuario", USUARIOS).gte("criadoEm", INICIO);
  registrar("Linhas de log do teste apagadas", !error, error?.message ?? "");
}

const falhas = resultados.filter((r) => !r.ok);
console.log(`\n${resultados.length - falhas.length}/${resultados.length} passos OK.`);
process.exit(falhas.length ? 1 : 0);
