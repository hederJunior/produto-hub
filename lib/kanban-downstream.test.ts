// Regra de "desenvolvedor" do card do Kanban do Downstream (quadro Desenvolvimento). Rodar: npm run test:kanban-downstream
import { test } from "node:test";
import assert from "node:assert/strict";
import { desenvolvedoresDoPbi, ehTaskDeQa, type TaskFilhaDoPbi } from "./kanban-downstream";

const task = (o: Partial<TaskFilhaDoPbi>): TaskFilhaDoPbi => ({ tipo: "Task", state: "Em Execução", titulo: "01 — Campos da Reforma", activity: "", responsavel: "Guilherme Augusto Silva", ...o });

test("a Task de desenvolvimento dá o desenvolvedor; a de QA e o Assesment do PO ficam de fora (caso real do PBI 47432)", () => {
  const devs = desenvolvedoresDoPbi([
    task({ tipo: "Assesment", state: "Análise Horas", titulo: "Abertura de chamados KMM | Nova Demanda", responsavel: "Ricardo Martins" }),
    task({}),
    task({ state: "Backlog", titulo: "[QA] Sprint 9.01 | Execução dos Testes do PBI 47432", activity: "Testing", responsavel: "Marcio Marcelo do Lago" }),
  ]);
  assert.deepEqual(devs, ["Guilherme Augusto Silva"]);
});

test("QA é reconhecido pelo título [QA] sozinho (Activity vazia) ou pela Activity Testing sozinha", () => {
  assert.equal(ehTaskDeQa({ titulo: "[QA] Execução dos Testes do PBI 61393", activity: "" }), true);
  assert.equal(ehTaskDeQa({ titulo: "  [ qa ] testes", activity: "" }), true);
  assert.equal(ehTaskDeQa({ titulo: "Validar fluxo", activity: "Testing" }), true);
  assert.equal(ehTaskDeQa({ titulo: "01 — Configuração Vale Pedágio", activity: "" }), false);
  assert.equal(ehTaskDeQa({ titulo: "Corrigir tela de QA", activity: "Development" }), false);
});

test("dois desenvolvedores em Tasks diferentes aparecem na ordem das Tasks, sem repetir o mesmo nome", () => {
  const devs = desenvolvedoresDoPbi([
    task({ responsavel: "David De Barros Lobato", state: "Pronto para Testes" }),
    task({ responsavel: "david de barros lobato" }),
    task({ responsavel: "Ana Souza" }),
  ]);
  assert.deepEqual(devs, ["David De Barros Lobato", "Ana Souza"]);
});

test("Bug conta como desenvolvimento; Task removida ou cancelada e Task sem responsável não contam", () => {
  const devs = desenvolvedoresDoPbi([
    task({ tipo: "Bug", responsavel: "Caio Lima" }),
    task({ state: "Removed", responsavel: "Fulano" }),
    task({ state: "Cancelado", responsavel: "Beltrano" }),
    task({ responsavel: "" }),
    task({ responsavel: "   " }),
  ]);
  assert.deepEqual(devs, ["Caio Lima"]);
});

test("PBI sem nenhuma Task: lista vazia", () => {
  assert.deepEqual(desenvolvedoresDoPbi([]), []);
});
