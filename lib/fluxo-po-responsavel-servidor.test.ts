// Testes de "Alocar responsável" (Assigned To + PO) com Azure, lista de POs e log simulados. Rodar: npm run test:fluxo-po
import { test } from "node:test";
import assert from "node:assert/strict";
import { alocarResponsavel, type DependenciasResponsavel } from "./fluxo-po-responsavel-servidor";
import { ErroFluxoPo } from "./fluxo-po-servidor";
import { ehPapelPo, type PbiFluxo } from "./fluxo-po";
import type { LinhaLogMovimento } from "./fluxo-po-log";

const usuarioPo = { email: "ana@nstech.com.br", nome: "Ana", tipo: "comum", papel: "PO" };
const leitor = { email: "leo@nstech.com.br", nome: "Leo", tipo: "comum", papel: null };
const POS = [
  { email: "bia@nstech.com.br", nome: "Bia Souza" },
  { email: "caio@nstech.com.br", nome: "Caio Lima" },
];

function montar(opcoes: { responsavel?: string; responsavelEmail?: string; po?: string; etapa?: string } = {}) {
  const chamadas: { patches: { id: number; ops: unknown[] }[]; logs: LinhaLogMovimento[] } = { patches: [], logs: [] };
  const estado = { responsavel: opcoes.responsavel ?? "", responsavelEmail: opcoes.responsavelEmail ?? "", po: opcoes.po ?? "" };
  const deps: DependenciasResponsavel = {
    listarPos: async () => POS,
    lerPbi: async () => ({ id: 46766, status: "Backlog", etapa: opcoes.etapa ?? "Backlog", areaPath: "KMM5\\TMS - SWAT", tags: "", rev: 40, ...estado }) as unknown as PbiFluxo,
    aplicarPatch: async (id, ops) => {
      chamadas.patches.push({ id, ops });
      const mail = String(ops.find((o) => o.path === "/fields/System.AssignedTo")?.value ?? "");
      if (mail) {
        estado.responsavelEmail = mail;
        estado.responsavel = POS.find((p) => p.email === mail)?.nome ?? mail;
      }
      const po = ops.find((o) => o.path === "/fields/Custom.PO");
      if (po) estado.po = POS.find((p) => p.email === po.value)?.nome ?? String(po.value);
      return { rev: 41 };
    },
    registrarLog: async (linha) => {
      chamadas.logs.push(linha);
      return true;
    },
  };
  return { deps, chamadas };
}

async function recusa(promessa: Promise<unknown>, status: number, codigo: string) {
  await assert.rejects(promessa, (e: unknown) => e instanceof ErroFluxoPo && e.status === status && e.codigo === codigo);
}

test("ehPapelPo: PO e Product Owner, em lista e sem acento/caixa; outros papéis não", () => {
  assert.equal(ehPapelPo("PO"), true);
  assert.equal(ehPapelPo("po"), true);
  assert.equal(ehPapelPo("PM, PO"), true);
  assert.equal(ehPapelPo("Product Owner"), true);
  assert.equal(ehPapelPo("GPM e PO"), true);
  assert.equal(ehPapelPo("PM"), false);
  assert.equal(ehPapelPo("Product Ops"), false);
  assert.equal(ehPapelPo("Posição"), false);
  assert.equal(ehPapelPo(null), false);
  assert.equal(ehPapelPo(""), false);
});

test("sem responsável: grava Responsável e PO com o e-mail do PO escolhido, com test /rev, e registra no log", async () => {
  const { deps, chamadas } = montar();
  const r = await alocarResponsavel({ id: 46766, email: "BIA@nstech.com.br", usuario: usuarioPo, deps });
  assert.deepEqual(chamadas.patches, [
    { id: 46766, ops: [{ op: "test", path: "/rev", value: 40 }, { op: "add", path: "/fields/System.AssignedTo", value: "bia@nstech.com.br" }, { op: "add", path: "/fields/Custom.PO", value: "bia@nstech.com.br" }] },
  ]);
  assert.equal(r.jaTinha, false);
  assert.equal(r.pbi.responsavel, "Bia Souza");
  assert.deepEqual(r.alteracoes.map((a) => [a.rotulo, a.de, a.para]), [["Responsável", null, "Bia Souza"], ["PO", null, "Bia Souza"]]);
  assert.equal(chamadas.logs.length, 1);
  assert.equal(chamadas.logs[0].direcao, "responsavel");
  assert.equal(chamadas.logs[0].resultado, "sucesso");
  assert.equal(chamadas.logs[0].origem, "1.2");
  assert.equal(chamadas.logs[0].destino, "Responsável: Bia Souza");
});

test("trocar: só o campo que difere é gravado (já é o PO, muda o responsável)", async () => {
  const { deps, chamadas } = montar({ responsavel: "Caio Lima", responsavelEmail: "caio@nstech.com.br", po: "Bia Souza" });
  const r = await alocarResponsavel({ id: 46766, email: "bia@nstech.com.br", usuario: usuarioPo, deps });
  assert.deepEqual(chamadas.patches[0].ops, [{ op: "test", path: "/rev", value: 40 }, { op: "add", path: "/fields/System.AssignedTo", value: "bia@nstech.com.br" }]);
  assert.deepEqual(r.alteracoes.map((a) => [a.rotulo, a.de, a.para]), [["Responsável", "Caio Lima", "Bia Souza"]]);
});

test("já é o responsável e o PO: não grava, avisa e registra", async () => {
  const { deps, chamadas } = montar({ responsavel: "Bia Souza", responsavelEmail: "bia@nstech.com.br", po: "Bia Souza" });
  const r = await alocarResponsavel({ id: 46766, email: "bia@nstech.com.br", usuario: usuarioPo, deps });
  assert.equal(chamadas.patches.length, 0);
  assert.equal(r.jaTinha, true);
  assert.match(r.avisos[0], /já é o responsável e o PO/);
  assert.equal(chamadas.logs.length, 1);
});

test("o nome do Azure difere do nome do cadastro (Responsável e PO mostram o mesmo nome do Azure): também é idempotente", async () => {
  const { deps, chamadas } = montar({ responsavel: "Beatriz Souza Lima", responsavelEmail: "bia@nstech.com.br", po: "Beatriz Souza Lima" });
  const r = await alocarResponsavel({ id: 46766, email: "bia@nstech.com.br", usuario: usuarioPo, deps });
  assert.equal(r.jaTinha, true);
  assert.equal(chamadas.patches.length, 0);
});

test("quem não é PO do cadastro é recusado (422 regra), sem gravar", async () => {
  const { deps, chamadas } = montar();
  await recusa(alocarResponsavel({ id: 46766, email: "leo@nstech.com.br", usuario: usuarioPo, deps }), 422, "regra");
  assert.equal(chamadas.patches.length, 0);
  assert.equal(chamadas.logs[0].resultado, "bloqueado");
});

test("e-mail vazio: 422 entrada_invalida; id inválido: 422", async () => {
  const { deps, chamadas } = montar();
  await recusa(alocarResponsavel({ id: 46766, email: "  ", usuario: usuarioPo, deps }), 422, "entrada_invalida");
  await recusa(alocarResponsavel({ id: "abc", email: "bia@nstech.com.br", usuario: usuarioPo, deps }), 422, "entrada_invalida");
  assert.equal(chamadas.patches.length, 0);
});

test("sem permissão para movimentar: 403, nada gravado, vai para o log", async () => {
  const { deps, chamadas } = montar();
  await recusa(alocarResponsavel({ id: 46766, email: "bia@nstech.com.br", usuario: leitor, deps }), 403, "sem_permissao");
  assert.equal(chamadas.patches.length, 0);
  assert.equal(chamadas.logs[0].resultado, "sem_permissao");
});

test("conflito de revisão no Azure: 409 propagado e registrado como conflito", async () => {
  const { deps, chamadas } = montar();
  deps.aplicarPatch = async () => {
    throw new ErroFluxoPo(409, "conflito", "O PBI foi alterado por outra pessoa; nada foi gravado.");
  };
  await recusa(alocarResponsavel({ id: 46766, email: "bia@nstech.com.br", usuario: usuarioPo, deps }), 409, "conflito");
  assert.equal(chamadas.logs[0].resultado, "conflito");
});

test("funciona em qualquer etapa do fluxo (ex.: 2.1 Comitê)", async () => {
  const { deps, chamadas } = montar({ etapa: "Comitê" });
  await alocarResponsavel({ id: 46766, email: "caio@nstech.com.br", usuario: usuarioPo, deps });
  assert.equal(chamadas.patches.length, 1);
  assert.equal(chamadas.logs[0].origem, "2.1");
});
