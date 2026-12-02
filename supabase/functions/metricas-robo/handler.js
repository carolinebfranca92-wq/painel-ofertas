import { createHash, timingSafeEqual } from "node:crypto";

const digest = value => createHash("sha256").update(value).digest();
const fields = ["posts_tg", "membros_tg", "pedidos", "comissao_shopee"];
const reply = (status, body = {}) => Response.json(body, {
  status, headers: { "Cache-Control": "no-store" }
});

// Só o servidor tem a credencial de banco. O robô opera sobre a métrica do dia.
export async function handleMetrics(request, env, fetcher) {
  const token = env.get("METRICAS_ROBO_TOKEN");
  if (!token || token.length < 32 ||
      !timingSafeEqual(digest(request.headers.get("Authorization") || ""), digest("Bearer " + token))) {
    return reply(403);
  }
  if (request.method !== "POST") return reply(405);
  let input;
  try { input = await request.json(); } catch { return reply(400); }
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" }).format(new Date());
  if (input?.data !== today || !["consultar", "gravar"].includes(input.acao)) return reply(400);
  const apiKey = env.get("SUPABASE_SERVICE_ROLE_KEY");
  const url = env.get("SUPABASE_URL") + "/rest/v1/metricas_diarias";
  const headers = { apikey: apiKey, Authorization: "Bearer " + apiKey, "Content-Type": "application/json" };
  try {
    const lookup = await fetcher(url + "?data=eq." + today + "&select=versao,excluido_em,nota", { headers });
    if (!lookup.ok) return reply(502);
    const [row] = await lookup.json();
    if (row?.excluido_em) return reply(409);
    const version = row?.versao ?? 0;
    if (input.acao === "consultar") return reply(200, { versao: version });
    if (input.versao !== version) return reply(409);
    const values = input.valores;
    if (!values || Array.isArray(values) || typeof values !== "object" ||
        !Object.keys(values).every(key => fields.includes(key) && Number.isFinite(values[key]) &&
          (key === "comissao_shopee" || Number.isInteger(values[key])) && values[key] >= 0)) return reply(400);
    const patch = { ...values };
    if (!row?.nota?.trim()) patch.nota = input.shopee_indisponivel
      ? "Registro automático (Telegram e Shopee). Shopee indisponível neste registro."
      : "Registro automático (Telegram e Shopee).";
    if (row) patch.versao = version + 1;
    else patch.data = today;
    const filter = row ? "?data=eq." + today + "&versao=eq." + version + "&excluido_em=is.null&select=versao" : "?select=versao";
    const saved = await fetcher(url + filter, {
      method: row ? "PATCH" : "POST", headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify(patch)
    });
    if (saved.status === 409) return reply(409);
    if (!saved.ok) return reply(502);
    return (await saved.json()).length === 1 ? reply(200) : reply(409);
  } catch { return reply(502); }
}
