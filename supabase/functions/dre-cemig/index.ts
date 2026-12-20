// Extrato privado da geração. A sessão da equipe é validada aqui, como no dre-sync.
// Apenas leitura. Não aceita credenciais da coleta, tokens de máquina ou ids do cliente.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
const JWT_SECRET = Deno.env.get("EQUIPE_JWT_SECRET") ?? "";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } });
const headers = {
  "Access-Control-Allow-Origin": "https://leogpereira-afk.github.io",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json; charset=utf-8",
  "Vary": "Origin, Authorization"
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const restrito = () => json({erro:"Extratos disponíveis apenas para o titular autorizado.", restrito:true},403);
const indisponivel = () => json({erro:"Não foi possível consultar os extratos."},503);
async function lerCracha(token: string): Promise<any | null> {
  if (!JWT_SECRET || !token) return null;
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  try {
    const enc = new TextEncoder();
    const chave = await crypto.subtle.importKey(
      "raw", enc.encode(JWT_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const b64url = (s: string) => {
      s = s.replace(/-/g, "+").replace(/_/g, "/");
      while (s.length % 4) s += "=";
      const bin = atob(s);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    };
    const ok = await crypto.subtle.verify(
      "HMAC", chave, b64url(partes[2]), enc.encode(`${partes[0]}.${partes[1]}`));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(b64url(partes[1])));
    if (!Number.isFinite(p.exp) || p.exp <= Date.now() / 1000 || typeof p.sub !== "string" || !p.sub.trim()) return null;
    // O cracha e emitido POR SISTEMA. Um cracha do Brief nao abre o DRE --
    // era exatamente esse o furo da acao "eu" da equipe-auth.
    if (p.sis !== "dre") return null;
    return p;
  } catch {
    return null;
  }
}


Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status:204, headers });
  if (req.method !== "POST") return json({erro:"Use POST."},405);
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const cracha = token && await lerCracha(token);
  if (!cracha) return json({erro:"Entre novamente no Financeiro.",semSessao:true},401);
  if (req.headers.has("x-token")) return restrito();
  const body = await req.json().catch(() => null);
  if (body?.action !== "extratos" || Object.keys(body).length !== 1) return json({erro:"Consulta inválida."},400);
  try {
    const {data:revogado,error:falha} = await sb.rpc("acesso_revogado", {
      p_sistema:"dre",p_sub:cracha.sub,p_papel:String(cracha.papel ?? "")
    });
    if (falha || typeof revogado !== "boolean") return indisponivel();
    if (revogado) return restrito();
    const cfg = await sb.from("dre_config_global").select("config").eq("id",true).maybeSingle();
    if (cfg.error || !cfg.data) return indisponivel();
    const papel = cfg.data.config?.permissoes?.[cracha.sub] ||
      (["admin","master","direcao"].includes(cracha.papel) ? "admin" : "edicao");
    if (papel !== "admin") return restrito();
    const {data,error} = await sb.from("dre_meta").select("valor").eq("chave","cemig_gd")
      .eq("valor->>titular",cracha.sub).maybeSingle();
    if (error) return indisponivel();
    if (!data || data.valor?.titular !== cracha.sub) return restrito();
    const fonte = data.valor.dados;
    if (!fonte?.lotes?.length || !fonte.nomes) return indisponivel();
    return json({ok:true,fonte});
  } catch {
    return indisponivel();
  }
});
