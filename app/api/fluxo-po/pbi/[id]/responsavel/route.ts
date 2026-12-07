import { NextResponse } from "next/server";
import { getUsuarioAtual } from "@/lib/auth-server";
import { ErroFluxoPo } from "@/lib/fluxo-po-servidor";
import { alocarResponsavel } from "@/lib/fluxo-po-responsavel-servidor";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function resposta(err: unknown) {
  if (err instanceof ErroFluxoPo) return NextResponse.json({ erro: err.message, codigo: err.codigo, faltas: err.faltas }, { status: err.status });
  console.error("[fluxo-po/responsavel] falha inesperada:", err);
  return NextResponse.json({ erro: "Não foi possível alocar o responsável do PBI." }, { status: 500 });
}

/**
 * "Alocar responsável": corpo `{ email }` com o e-mail de um PO do cadastro de acesso. Grava a pessoa no Responsável (Assigned To) e no PO do PBI.
 * Só quem pode movimentar o fluxo. 200 { pbi, jaTinha, alteracoes, avisos } · 403 · 409 · 422 · 502.
 */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const usuario = await getUsuarioAtual();
  if (!usuario) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 });
  let corpo: { email?: unknown } = {};
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ erro: "Corpo da requisição inválido." }, { status: 400 });
  }
  try {
    return NextResponse.json(await alocarResponsavel({ id: params.id, email: corpo?.email, usuario }));
  } catch (err) {
    return resposta(err);
  }
}
