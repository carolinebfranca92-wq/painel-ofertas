import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { handleMetrics } from "../supabase/functions/metricas-robo/handler.js";

const token = randomUUID();
const env = new Map([["METRICAS_ROBO_TOKEN", token], ["SUPABASE_URL", "https://example.invalid"]]);
const dia = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Bahia" }).format(new Date());
const leitura = { acao: "consultar", data: dia };
const escrita = { ...leitura, acao: "gravar", versao: 2, valores: { posts_tg: 3 } };
function executar(body, responses, auth = token) {
  const calls = [];
  const request = new Request("https://example.invalid", { method: "POST",
    headers: { Authorization: "Bearer " + auth }, body: JSON.stringify(body) });
  const result = handleMetrics(request, env, async (url, options) => {
    calls.push({ url, options });
    return Response.json(responses.shift());
  });
  return { result, calls };
}
test("token inválido não chega ao banco", async () => {
  const { result, calls } = executar(leitura, [], "");
  assert.equal((await result).status, 403); assert.equal(calls.length, 0);
});
test("consulta devolve somente a versão", async () => {
  const { result } = executar(leitura, [[{ versao: 2, nota: "manual" }]]);
  assert.deepEqual(await (await result).json(), { versao: 2 });
});
test("preserva campos manuais e envia a versão lida no filtro", async () => {
  const { result, calls } = executar(escrita, [[{ versao: 2, nota: "manual" }], [{ versao: 3 }]]);
  assert.equal((await result).status, 200);
  assert.deepEqual(JSON.parse(calls[1].options.body), { posts_tg: 3, versao: 3 });
  assert.match(calls[1].url, /versao=eq.2/);
});
test("rejeita conflito, data na lixeira e campo fora da integração", async () => {
  for (const [body, row, status] of [
    [escrita, { versao: 3 }, 409], [escrita, { versao: 2, excluido_em: dia }, 409],
    [{ ...escrita, valores: { nota: "indevida" } }, { versao: 2 }, 400]
  ]) {
    const { result, calls } = executar(body, [[row]]);
    assert.equal((await result).status, status); assert.equal(calls.length, 1);
  }
  assert.equal((await executar(escrita, [[{ versao: 2 }], []]).result).status, 409);
});
