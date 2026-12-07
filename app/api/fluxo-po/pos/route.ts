import { NextResponse } from "next/server";
import { getUsuarioAtual } from "@/lib/auth-server";
import { ErroFluxoPo } from "@/lib/fluxo-po-servidor";
import { listarPosDoCadastro } from "@/lib/fluxo-po-responsavel-servidor";

export const dynamic = "force-dynamic";

/** Os POs que "Alocar responsável" oferece (cadastro de acesso com papel de PO). Qualquer usuário logado lê. 200 { pos: [{ email, nome }] }. */
export async function GET() {
  const usuario = await getUsuarioAtual();
  if (!usuario) return NextResponse.json({ erro: "Não autenticado." }, { status: 401 });
  try {
    return NextResponse.json({ pos: await listarPosDoCadastro() });
  } catch (err) {
    if (err instanceof ErroFluxoPo) return NextResponse.json({ erro: err.message, codigo: err.codigo }, { status: err.status });
    console.error("[fluxo-po/pos] falha inesperada:", err);
    return NextResponse.json({ erro: "Não foi possível ler a lista de POs." }, { status: 500 });
  }
}
