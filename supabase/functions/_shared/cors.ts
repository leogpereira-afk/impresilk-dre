// CORS das portas de dados do DRE (dre-sync e dre-financas).
//
// O navegador envia o header Origin. Workflows e scripts do DRE chamam estas
// funções sem Origin: a resposta segue normal, só sem ecoar origem.
//
// A allowlist é fechada. Se a origem estiver nela, a resposta devolve ESSA
// origem em Access-Control-Allow-Origin (nunca "*" e nunca várias juntas).
// Origem de fora não é refletida. Vary: Origin entra sempre, para o cache
// não misturar respostas de origens diferentes.

export const ORIGENS_DRE = [
  "https://leogpereira-afk.github.io",
  "https://www.minaslab.online",
  "https://minaslab.online",
  "https://domoconstrutora.com.br",
  "https://www.domoconstrutora.com.br",
  "https://impresilk.com.br",
  "https://www.impresilk.com.br",
] as const;

const PERMITIDAS = new Set<string>(ORIGENS_DRE);

const ALLOW_HEADERS = "authorization, x-client-info, apikey, content-type, x-token";
const ALLOW_METHODS = "POST, OPTIONS";

export function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": ALLOW_HEADERS,
    "Access-Control-Allow-Methods": ALLOW_METHODS,
    "Vary": "Origin",
  };
  if (origin && PERMITIDAS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}
