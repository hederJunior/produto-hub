// Função (Dev/QA/PO) do recurso no painel "Alocação por sprint". Rodar: npm run test:funcao-recurso
import { test } from "node:test";
import assert from "node:assert/strict";
import { ehPapelQA, funcaoDoRecurso, normalizarNomePessoa } from "./funcao-recurso";

const POS = [
  { email: "ricardo.martins@nstech.com.br", nome: "Ricardo Martins" },
  { email: "claudio.dias@nstech.com.br", nome: "Claudio Junio Correa Dias" },
];

test("PO do cadastro de acesso, mesmo sem estar no Cadastro de devs, vira PO (caso do Ricardo Martins)", () => {
  assert.equal(funcaoDoRecurso({ nome: "Ricardo Martins", email: "ricardo.martins@nstech.com.br", pos: POS }), "PO");
});

test("casa pelo e-mail mesmo quando o nome do Azure é diferente do cadastrado, e pelo nome (sem acento/caixa) quando não há e-mail", () => {
  assert.equal(funcaoDoRecurso({ nome: "Cláudio J. C. Dias", email: "CLAUDIO.DIAS@nstech.com.br", pos: POS }), "PO");
  assert.equal(funcaoDoRecurso({ nome: "  RICARDO martins ", pos: POS }), "PO");
  assert.equal(funcaoDoRecurso({ nome: "Claudio Junio Correa Dias", email: null, pos: POS }), "PO");
});

test("quem não é PO do acesso nem está no cadastro de devs continua Dev", () => {
  assert.equal(funcaoDoRecurso({ nome: "Guilherme Augusto Silva", email: "guilherme@nstech.com.br", pos: POS }), "Dev");
  assert.equal(funcaoDoRecurso({ nome: "Guilherme Augusto Silva", pos: [] }), "Dev");
});

test("Cadastro de devs com função preenchida manda: QA vira QA mesmo sendo PO no acesso; outra função (Backend) fica Dev", () => {
  assert.equal(funcaoDoRecurso({ nome: "Ricardo Martins", papelNoCadastroDeDevs: "QA automation", pos: POS }), "QA");
  assert.equal(funcaoDoRecurso({ nome: "Ricardo Martins", papelNoCadastroDeDevs: "Backend", pos: POS }), "Dev");
  assert.equal(funcaoDoRecurso({ nome: "Marcio Lago", papelNoCadastroDeDevs: "qa", pos: [] }), "QA");
});

test("Cadastro de devs com função em branco não impede o PO do acesso de ser PO", () => {
  assert.equal(funcaoDoRecurso({ nome: "Ricardo Martins", papelNoCadastroDeDevs: "  ", pos: POS }), "PO");
  assert.equal(funcaoDoRecurso({ nome: "Ricardo Martins", papelNoCadastroDeDevs: null, pos: POS }), "PO");
});

test("auxiliares: ehPapelQA e normalizarNomePessoa", () => {
  assert.equal(ehPapelQA("QA automation"), true);
  assert.equal(ehPapelQA("Full stack"), false);
  assert.equal(ehPapelQA(null), false);
  assert.equal(normalizarNomePessoa("  Cláudio  "), "claudio");
});
