// Servidores substitutos de Auth, REST e WebSocket. O navegador usa o SDK distribuído no site.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const temp = await mkdtemp(join(tmpdir(), "painel-test-"));
const site = join(temp, "site");
execFileSync("./scripts/preparar-pages.sh", [site]);
const prefix = "/painel-ofertas/";
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (!path.startsWith(prefix) || path.includes("..")) { res.writeHead(404).end(); return; }
  const file = path.slice(prefix.length) || "index.html";
  try {
    const data = file === "config.js" ? 'window.PAINEL_CONFIG={SUPABASE_URL:"https://teste-local.supabase.co",SUPABASE_ANON_KEY:"chave-publica-ficticia-do-teste"}' : await readFile(join(site, file));
    const type = { html: "text/html", js: "text/javascript", css: "text/css", webmanifest: "application/manifest+json", png: "image/png" };
    res.setHeader("Content-Type", type[file.split(".").pop()] || "text/plain");
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port + prefix;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const sockets = new Map();
const tables = { tarefas: [], metricas_diarias: [], campanhas: [], decisoes: [], painel_links: [], painel_historico: [] };
const accounts = ["carol", "nathalia", "terceira"].map((name, index) => ({
  id: "00000000-0000-4000-8000-00000000000" + (index + 1), email: name + "@example.invalid", aud: "authenticated"
}));
const errors = [];
let redirect;
function session(user) {
  const enc = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const token = [enc({ alg: "HS256" }), enc({ sub: user.id, exp: Math.floor(Date.now()/1000) + 3600 }), "ZmljdGljaW8"].join(".");
  return { user, access_token: token, refresh_token: "refresh-ficticio", token_type: "bearer", expires_in: 3600 };
}
function broadcast(table, type, row) {
  for (const [socket, channel] of sockets) {
    const binding = channel.bindings.find(b => b.table === table);
    if (binding) socket.send(JSON.stringify([channel.joinRef, null, channel.topic, "postgres_changes", {
      ids: [binding.id], data: { schema: "public", table, type, columns: [], record: row, old_record: {} }
    }]));
  }
}
async function client(user, mobile = false) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }, serviceWorkers: "block" });
  await context.routeWebSocket("**/realtime/v1/websocket**", socket => {
    socket.onMessage(raw => {
      const [joinRef, ref, topic, event, payload] = JSON.parse(raw);
      let response = {};
      if (event === "phx_join") {
        const bindings = payload.config.postgres_changes.map((b, i) => ({ ...b, id: i + 1 }));
        sockets.set(socket, { bindings, joinRef, topic });
        response = { postgres_changes: bindings };
      }
      socket.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status: "ok", response }]));
    });
    socket.onClose(() => sockets.delete(socket));
  });
  await context.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === new URL(base).origin) return route.continue();
    if (url.hostname !== "teste-local.supabase.co") return route.abort();
    const path = url.pathname;
    const json = (value, status = 200) => route.fulfill({ status, json: value });
    if (path.endsWith("/token")) return json(session(user));
    if (path.endsWith("/recover")) { redirect = url.searchParams.get("redirect_to"); return json({}); }
    if (path.endsWith("/user")) return json(user);
    if (path.endsWith("/logout")) return json({});
    if (!path.startsWith("/rest/v1/")) return json({}, 404);
    const table = path.split("/").pop();
    if (table === "membros") return json(user === accounts[2] ? [] : [{ user_id: user.id }]);
    const rows = tables[table];
    if (!rows) return json({}, 404);
    const selected = rows.filter(row => [...url.searchParams].every(([key, value]) =>
      !value.startsWith("eq.") || String(row[key]) === value.slice(3)));
    if (req.method() === "GET") return json(selected);
    const input = req.postDataJSON();
    if (req.method() === "POST") {
      const row = { id: rows.length + 1, versao: 1, ...input };
      rows.push(row); broadcast(table, "INSERT", row);
      return json(req.headers().accept?.includes("object") ? row : [row], 201);
    }
    for (const row of selected) { Object.assign(row, input); broadcast(table, "UPDATE", row); }
    return json(selected);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => d.accept());
  await page.goto(base);
  await page.locator("#email").fill(user.email);
  return page;
}
async function login(page) {
  await page.locator("#senha").fill("somente-fixture");
  await page.getByRole("button", { name: "Entrar" }).click();
}
const btn = (page, name) => page.getByRole("button", { name, exact: true });
try {
  const a = await client(accounts[0]), b = await client(accounts[1], true);
  await btn(a, "Esqueci a senha").click();
  await a.getByText(/vai receber um link/).waitFor();
  assert.equal(redirect, base);
  await login(a); await login(b);
  for (const p of [a,b]) { await p.getByText("ao vivo", { exact: true }).waitFor(); await btn(p, "Kanban").click(); }
  await btn(a, "Nova tarefa").click();
  await a.locator("#m-titulo").fill("Tarefa de teste");
  await btn(a, "Salvar").click();
  const card = p => p.getByRole("button", { name: "Editar tarefa: Tarefa de teste", exact: true });
  await card(b).waitFor();
  await card(b).click(); await card(a).click();
  await a.locator("#m-titulo").fill("Editada por Carol"); await btn(a, "Salvar").click();
  await a.getByRole("button", { name: "Editar tarefa: Editada por Carol" }).waitFor();
  await b.locator("#m-titulo").fill("Rascunho de Nathalia"); await btn(b, "Salvar").click();
  await b.getByRole("alert").filter({ hasText: "Conflito" }).waitFor();
  assert.equal(tables.tarefas[0].titulo, "Editada por Carol");
  assert.equal(await b.locator("#m-titulo").inputValue(), "Rascunho de Nathalia");
  await btn(b, "Cancelar").click();
  await a.getByRole("button", { name: "Editar tarefa: Editada por Carol" }).click(); await btn(a, "Excluir").click();
  await btn(b, "Lixeira").click(); await btn(b, "Recuperar").click();
  await a.getByRole("button", { name: "Editar tarefa: Editada por Carol" }).waitFor();
  for (const tab of ["Métricas","Campanhas","Decisões","Links","Alterações"]) await btn(b, tab).click();
  await btn(b, "Decisões").click();
  for (const [tab, table, row, label] of [
    ["Campanhas", "campanhas", { id: 1, data: "2026-01-01", nome: "Campanha ao vivo", plataformas: [], status: "planejar", versao: 1 }, "Campanha ao vivo"],
    ["Métricas", "metricas_diarias", { data: "2026-01-02", nota: "Nota ao vivo", versao: 1 }, "02/01/2026"],
    ["Decisões", "decisoes", { id: 2, data: "2026-01-03", decisao: "Decisão ao vivo", versao: 1 }, "Decisão ao vivo"]
  ]) {
    await btn(b, tab).click();
    tables[table].push(row); broadcast(table, "INSERT", row);
    await b.getByText(label, { exact: true }).first().waitFor();
  }
  // O registro muda durante uma desconexão simulada sem evento de alteração.
  tables.decisoes.push({ id: 1, data: "2026-01-01", decisao: "Após reconexão", versao: 1 });
  for (const socket of sockets.keys()) socket.close({ code: 1000 });
  await b.getByText("Após reconexão", { exact: true }).waitFor({ timeout: 15000 });
  const other = await client(accounts[2]); await login(other);
  await other.getByRole("heading", { name: "Acesso não liberado" }).waitFor();
  await btn(a, "Sair").click(); await a.locator("#email").waitFor();
  assert.equal(await a.locator("dialog").innerText(), "");
  // Retorno do fluxo de recuperação com sessão fictícia do provedor local.
  const recovery = await client(accounts[0]);
  const params = new URLSearchParams({ ...session(accounts[0]), type: "recovery", expires_in: "3600" });
  await recovery.goto(base + "#" + params); await recovery.reload();
  await recovery.locator("#np").fill("nova-senha-ficticia");
  await btn(recovery, "Salvar nova senha").click(); await btn(recovery, "Kanban").waitFor();
  const pwa = await browser.newContext();
  const offline = await pwa.newPage();
  await offline.goto(base);
  await offline.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise(resolve =>
      navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
  });
  const cached = await offline.evaluate(async () => {
    const keys = await caches.keys();
    const cache = await caches.open(keys.find(k => k.startsWith("painel-app-")));
    return (await cache.keys()).map(r => r.url);
  });
  assert.equal(cached.length, 11);
  assert.ok(cached.every(url => url.startsWith(base) && !url.includes("?")));
  await pwa.setOffline(true); await offline.reload(); await offline.locator("#email").waitFor();
  await pwa.close();
  assert.deepEqual(errors, []);
  console.log("Chromium desktop e móvel: login, terceiro, colaboração, conflito, lixeira, reconexão, recuperação e casco PWA offline OK.");
} finally {
  await browser.close(); server.close(); await rm(temp, { recursive: true, force: true });
}
