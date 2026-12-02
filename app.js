// Painel do Grupo de Ofertas (JS puro, sem build). Dados e login no Supabase.
const CFG = window.PAINEL_CONFIG || {};
const $app = document.getElementById("app");

// ---------- utilidades ----------
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  const late = {};
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "onsubmit") n.addEventListener("submit", async event => {
      event.preventDefault();
      if (n.dataset.sending) return;
      n.dataset.sending = "1";
      writes++;
      try { await v(event); }
      finally { delete n.dataset.sending; writes--; finishEditing(); }
    });
    else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
    else if (["value", "checked", "disabled", "selected", "hidden"].includes(k)) late[k] = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    n.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  for (const [k, v] of Object.entries(late)) n[k] = v;
  return n;
}
const sel = (opts, value, props = {}) =>
  el("select", props, opts.map(([v, l]) => el("option", { value: v, selected: String(v) === String(value ?? "") }, l)));

const STATUS = [["a_fazer", "A fazer"], ["fazendo", "Fazendo"], ["esperando", "Esperando"], ["feito", "Feito"]];
const STATUS_LABEL = Object.fromEntries(STATUS);
const PRIO = [["alta", "Alta"], ["media", "Média"], ["baixa", "Baixa"]];
const PRIO_LABEL = { alta: "alta", media: "média", baixa: "baixa" };
const PRIO_RANK = { alta: 0, media: 1, baixa: 2 };
const CAMP_STATUS = [["planejar", "Planejar"], ["preparar", "Preparar"], ["executar", "Executar"], ["concluida", "Concluída"]];
const PLATAFORMAS = ["Shopee", "Amazon", "Mercado Livre"];

const pad = (n) => String(n).padStart(2, "0");
const toStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseD = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const today = () => toStr(new Date());
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return toStr(d); };
const diffDays = (a, b) => Math.round((parseD(a) - parseD(b)) / 86400000);
const fmtD = (s) => (s ? s.split("-").reverse().join("/") : "");
const fmtShort = (s) => (s ? s.split("-").reverse().slice(0, 2).join("/") : "");
const nf = new Intl.NumberFormat("pt-BR");
const brl = (v) => (v === null || v === undefined || isNaN(v) ? "n/d" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v));
const num = (v) => nf.format(v || 0);
const sum = (rows, f) => rows.reduce((a, r) => a + (Number(typeof f === "function" ? f(r) : r[f]) || 0), 0);
const toIntOrNull = (v) => (v === "" || v === null || v === undefined || isNaN(parseInt(v, 10)) ? null : parseInt(v, 10));
const toNumOrNull = (v) => { if (v === "" || v === null || v === undefined) return null; const n = Number(String(v).replace(",", ".")); return isNaN(n) ? null : n; };
const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

let toastTimer;
function toast(msg, isErr = false) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.className = isErr ? "err" : ""; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), isErr ? 6000 : 2800);
}

function friendly(err) {
  const m = String((err && (err.message || err.error_description)) || err || "");
  if (/invalid login credentials/i.test(m)) return "Email ou senha incorretos.";
  if (/email not confirmed/i.test(m)) return "Este email ainda não foi confirmado. Peça para confirmar o usuário no painel do Supabase.";
  if (/failed to fetch|networkerror|load failed|network request/i.test(m)) return "Não foi possível conectar ao Supabase. Verifique a internet. Se o projeto ficou parado por inatividade, ele pode estar pausado (veja o README, seção sobre pausa).";
  if (/row-level security|permission denied|42501/i.test(m)) return "Sem permissão para essa ação. Confirme se seu email está na tabela membros.";
  if (/rate limit|too many/i.test(m)) return "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.";
  if (/same password|different from the old/i.test(m)) return "A nova senha precisa ser diferente da anterior.";
  if (/password should be at least/i.test(m)) return "A senha precisa ter pelo menos 6 caracteres.";
  if (/relation .* does not exist|schema cache|PGRST205/i.test(m)) return "As tabelas ainda não existem. Confira a migração aprovada do painel.";
  if (err?.code === "40001") return "Conflito de edição. Confira a versão atual antes de tentar novamente.";
  if (/duplicate key/i.test(m)) return "Já existe um registro com essa data ou chave. Confira também a lixeira.";
  return "Algo deu errado: " + m;
}

function csvDownload(nome, header, rows) {
  const esc = value => {
    let text = value == null ? "" : Array.isArray(value) ? value.join(", ") : String(value);
    if (typeof value === "number") text = text.replace(".", ",");
    else if (/^\s*[=+@-]|^[\t\r]/.test(text)) text = "'" + text;
    return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [header.map(esc).join(";"), ...rows.map((r) => r.map((v) => esc(v)).join(";"))];
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = el("a", { href: URL.createObjectURL(blob), download: `${nome}-${today()}.csv` });
  document.body.append(a); a.click(); a.remove();
}

// ---------- configuracao ----------
const configOk = /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/i.test(String(CFG.SUPABASE_URL || "").trim()) &&
  String(CFG.SUPABASE_ANON_KEY || "").length > 20 && !/COLE_AQUI/.test(CFG.SUPABASE_ANON_KEY);

function showSetup() {
  $app.replaceChildren(el("div", { class: "center" }, el("div", { class: "card setup" },
    el("h1", {}, "Falta configurar o painel"),
    el("p", {}, "O arquivo ", el("code", {}, "config.js"), " ainda tem os valores de exemplo. Para ativar o painel:"),
    el("ol", {},
      el("li", {}, "Confirme o projeto e a migração com a administradora."),
      el("li", {}, "Em Project Settings > API, copie a ", el("b", {}, "Project URL"), " e a chave ", el("b", {}, "anon / publishable"), "."),
      el("li", {}, "Cole os dois valores em ", el("code", {}, "SUPABASE_URL"), " e ", el("code", {}, "SUPABASE_ANON_KEY"), " no ", el("code", {}, "config.js"), " e publique de novo."),
      el("li", {}, "Nunca use a chave ", el("code", {}, "service_role"), " aqui.")),
    el("p", { class: "muted small" }, "O passo a passo completo está no README.md do repositório."))));
}

// ---------- estado ----------
let sb = null, session = null, isMember = false, enteredFor = null;
const S = { tarefas: [], metricas: [], campanhas: [], decisoes: [] };
let view = "proximos";
// Cor por responsavel: Carol (roxo), Nathalia (verde-agua), Nos duas (laranja), outros (neutro)
function respClasse(nome) {
  const n = String(nome || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (n.startsWith("carol")) return " resp-carol";
  if (n.startsWith("nath") || n.startsWith("nat")) return " resp-nathalia";
  if (n.includes("duas") || n.includes("ambas")) return " resp-ambas";
  return "";
}
function respBadge(nome) { return nome ? el("span", { class: "badge" + respClasse(nome) }, nome) : null; }

const filtros = { fase: "", responsavel: "", plataforma: "" };
let live = false, syncLabel = "conectando", generation = 0, readSequence = 0;
let trash = [], links = {}, pendingRender = false, writes = 0, recovery = false;
const tables = { tarefas: "tarefas", metricas: "metricas_diarias", campanhas: "campanhas", decisoes: "decisoes" };
const keyFor = (table) => table === "metricas_diarias" ? "data" : "id";

async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}
const orderBy = { tarefas: ["ordem","id"], metricas: ["data"], campanhas: ["data","id"], decisoes: ["data","id"] };
async function readRows(section) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    let query = sb.from(tables[section]).select("*");
    for (const field of orderBy[section]) query = query.order(field, { ascending: !["metricas","decisoes"].includes(section) });
    const page = await q(query.range(offset, offset + 499));
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}
async function loadAll() {
  const owner = generation, sequence = ++readSequence;
  const sections = Object.keys(tables);
  const groups = await Promise.all(sections.map(readRows));
  if (owner !== generation || sequence !== readSequence) return false;
  trash = [];
  sections.forEach((section, i) => {
    S[section] = groups[i].filter(row => !row.excluido_em);
    for (const row of groups[i]) if (row.excluido_em) trash.push({ table: tables[section], row });
  });
  return true;
}
async function change(table, row, patch) {
  const key = keyFor(table);
  const owner = generation;
  const saved = await q(sb.from(table).update({ ...patch, versao: row.versao + 1 })
    .eq(key, row[key]).eq("versao", row.versao).select().maybeSingle());
  if (owner !== generation) throw new Error("Sessão alterada.");
  if (!saved) {
    setStatus("conflito");
    scheduleSync();
    throw new Error("Conflito de edição. A outra versão foi preservada. Confira os dados atuais e reabra a edição.");
  }
  return saved;
}
const discard = (table, row) => change(table, row, { excluido_em: new Date().toISOString() });
async function createRecord(table, row, form) {
  const owner = generation;
  const pedido = form.dataset.pedido || (form.dataset.pedido = crypto.randomUUID());
  const {data, error} = await sb.from(table).insert({ ...row, pedido_id: pedido }).select().single();
  if (owner !== generation) throw new Error("Sessão alterada.");
  if (error?.code === "23505") {
    const previous = await q(sb.from(table).select("*").eq("pedido_id", pedido).maybeSingle());
    if (owner !== generation) throw new Error("Sessão alterada.");
    if (previous) {
      const changed = Object.entries(row).some(([key, value]) =>
        key !== "ordem" && JSON.stringify(previous[key]) !== JSON.stringify(value));
      if (changed || previous.excluido_em) throw new Error("Esta criação já foi salva. Confira o registro no painel ou na lixeira antes de editá-lo.");
      return previous;
    }
  }
  if (error) throw error;
  return data;
}

// ---------- autenticacao ----------
function authShell(title, ...body) {
  $app.replaceChildren(el("div", { class: "center" }, el("div", { class: "card" },
    el("div", { class: "brand", style: "margin-bottom:1rem" }, el("i"), "Painel do Grupo de Ofertas"), el("h1", { style: "font-size:1.3rem" }, title), body)));
}

function showLogin(note = "") {
  const msg = el("div", { "aria-live": "polite" }, note ? el("div", { class: "msg ok" }, note) : null);
  const email = el("input", { type: "email", id: "email", autocomplete: "username", required: true, inputmode: "email" });
  const pass = el("input", { type: "password", id: "senha", autocomplete: "current-password", required: true });
  const btn = el("button", { class: "btn primary", type: "submit", style: "width:100%" }, "Entrar");
  const form = el("form", {
    onsubmit: async (e) => {
      e.preventDefault(); btn.disabled = true; btn.textContent = "Entrando...";
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      if (error) { msg.replaceChildren(el("div", { class: "msg err", role: "alert" }, friendly(error))); btn.disabled = false; btn.textContent = "Entrar"; }
    }
  },
    el("div", { class: "field" }, el("label", { for: "email" }, "Email"), email),
    el("div", { class: "field" }, el("label", { for: "senha" }, "Senha"), pass),
    btn);
  const reset = el("button", {
    class: "link-btn", type: "button",
    onclick: async () => {
      if (!email.value.trim()) { msg.replaceChildren(el("div", { class: "msg warn" }, "Digite seu email acima e clique de novo em \"Esqueci a senha\".")); email.focus(); return; }
      const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + location.pathname });
      msg.replaceChildren(error ? el("div", { class: "msg err", role: "alert" }, friendly(error)) : el("div", { class: "msg ok" }, "Se esse email estiver cadastrado, você vai receber um link para criar uma nova senha."));
    }
  }, "Esqueci a senha");
  authShell("Entrar", msg, form, reset, el("p", { class: "muted small" }, "Acesso restrito às duas pessoas da equipe. Não há cadastro pelo site."));
}

function showNewPassword() {
  const msg = el("div");
  const p1 = el("input", { type: "password", id: "np", autocomplete: "new-password", minlength: "6", required: true });
  const form = el("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      const { error } = await sb.auth.updateUser({ password: p1.value });
      if (error) { msg.replaceChildren(el("div", { class: "msg err", role: "alert" }, friendly(error))); return; }
      history.replaceState(null, "", location.pathname);
      toast("Senha alterada com sucesso.");
      recovery = false; enteredFor = session.user.id; await enterApp();
    }
  }, el("div", { class: "field" }, el("label", { for: "np" }, "Nova senha (mínimo 6 caracteres)"), p1), el("button", { class: "btn primary", type: "submit" }, "Salvar nova senha"));
  authShell("Criar nova senha", msg, form);
}

function showNotMember() {
  authShell("Acesso não liberado",
    el("div", { class: "msg warn" }, `O email ${session.user.email} entrou, mas não está na lista de membros do painel.`),
    el("p", {}, "Peça à administradora para conferir o vínculo da sua conta na tabela ", el("code", {}, "membros"), "."),
    el("button", { class: "btn", onclick: () => sb.auth.signOut() }, "Sair"));
}

// ---------- app principal ----------
const TABS = [["proximos", "Próximos passos"], ["kanban", "Kanban"], ["metricas", "Métricas"], ["campanhas", "Campanhas"], ["decisoes", "Decisões"], ["links", "Links"], ["lixeira", "Lixeira"], ["historico", "Alterações"]];

async function enterApp() {
  if (!session || recovery) return;
  const owner = generation;
  try {
    const m = await q(sb.from("membros").select("user_id").eq("user_id", session.user.id).maybeSingle());
    if (owner !== generation) return;
    isMember = Boolean(m);
    if (!isMember) return showNotMember();
    const entries = await q(sb.from("painel_links").select("chave,url"));
    if (owner !== generation) return;
    links = Object.fromEntries(entries.map(r => [r.chave, r.url]));
    if (!await loadAll()) return;
  } catch (e) {
    if (owner !== generation) return;
    authShell("Não foi possível carregar", el("div", { class: "msg err", role: "alert" }, friendly(e)),
      el("div", { class: "row" }, el("button", { class: "btn primary", onclick: enterApp }, "Tentar de novo"), el("button", { class: "btn", onclick: () => sb.auth.signOut() }, "Sair")));
    return;
  }
  const h = location.hash.replace("#", "");
  if (TABS.some(([k]) => k === h)) view = h;
  renderShell();
  startRealtime();
}

function renderShell() {
  const liveBadge = el("span", { class: "live" + (live ? " on" : ""), id: "live", title: "Sincronização das quatro seções operacionais", "aria-live": "polite" }, syncLabel);
  const top = el("header", { class: "topbar", id: "topbar" },
    el("div", { class: "brand" }, el("i"), "Painel de Ofertas"),
    el("div", { class: "user" }, liveBadge, el("span", {}, session.user.email),
      el("button", { class: "btn small", onclick: () => sb.auth.signOut() }, "Sair")));
  const nav = el("nav", { class: "tabs", "aria-label": "Seções" }, TABS.map(([k, l]) =>
    el("button", { type: "button", "aria-current": k === view ? "page" : null, onclick: () => go(k) }, l)));
  const main = el("main", { id: "main", tabindex: "-1" });
  $app.replaceChildren(top, nav, main);
  document.documentElement.style.setProperty("--topbar-h", top.offsetHeight + "px");
  renderView();
}
function go(k) { view = k; history.replaceState(null, "", "#" + k); renderShell(); window.scrollTo(0, 0); }
function renderView() {
  const main = document.getElementById("main"); if (!main) return;
  const fn = { proximos: vProximos, kanban: vKanban, metricas: vMetricas, campanhas: vCampanhas, decisoes: vDecisoes, links: vLinks, lixeira: vLixeira, historico: vHistorico }[view];
  pendingRender = false;
  main.replaceChildren(fn());
}
async function guarded(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
  catch (e) { toast(friendly(e), true); return undefined; }
}

// ---------- realtime ----------
let rtChannel = null, rtTimer = null;
function setStatus(label) {
  syncLabel = label;
  const badge = document.getElementById("live");
  if (badge) { badge.textContent = label; badge.classList.toggle("on", label === "ao vivo"); }
}
function editing() {
  return document.getElementById("modal").open || document.querySelector("main form[data-dirty]") ||
    document.activeElement?.matches("main input, main textarea, main select");
}
async function sync() {
  if (!isMember || !rtChannel) return;
  const owner = generation;
  try {
    setStatus("sincronizando");
    const member = await q(sb.from("membros").select("user_id").eq("user_id", session.user.id).maybeSingle());
    if (owner !== generation) return;
    if (!member) { clearSession(); showNotMember(); return; }
    if (!await loadAll()) return;
    if (editing() || writes) pendingRender = true;
    else renderView();
    setStatus(pendingRender ? "atualização recebida" : live ? "ao vivo" : "sem conexão ao vivo");
  } catch {
    if (generation === owner) setStatus("falha ao sincronizar");
  }
}
function scheduleSync() {
  clearTimeout(rtTimer);
  rtTimer = setTimeout(sync, 180);
}
document.addEventListener("input", e => {
  const form = e.target.closest("main form");
  if (form) form.dataset.dirty = "1";
});
function finishEditing() {
  if (pendingRender && !editing() && !writes) {
    renderView();
    setStatus(live ? "ao vivo" : "sem conexão ao vivo");
  }
}
document.addEventListener("focusout", () => setTimeout(finishEditing, 0));
document.getElementById("modal").addEventListener("close", finishEditing);
function startRealtime() {
  if (rtChannel) sb.removeChannel(rtChannel);
  const channel = sb.channel("painel-" + generation);
  rtChannel = channel;
  for (const table of Object.values(tables)) {
    channel.on("postgres_changes", { event: "*", schema: "public", table }, scheduleSync);
  }
  channel.subscribe(status => {
    if (rtChannel !== channel) return;
    live = status === "SUBSCRIBED";
    if (live) scheduleSync();
    else setStatus("sem conexão ao vivo");
  });
}
window.addEventListener("online", scheduleSync);
window.addEventListener("focus", scheduleSync);
window.addEventListener("offline", () => { live = false; setStatus("offline"); });

// ---------- 1. Proximos passos ----------
function sortOpen(a, b) {
  return (PRIO_RANK[a.prioridade] - PRIO_RANK[b.prioridade]) ||
    ((a.prazo || "9999") < (b.prazo || "9999") ? -1 : (a.prazo || "9999") > (b.prazo || "9999") ? 1 : 0) ||
    (a.ordem - b.ordem) || (a.id - b.id);
}
function prazoEl(t) {
  if (!t.prazo) return null;
  const late = t.status !== "feito" && t.prazo < today();
  return el("span", { class: "prazo" + (late ? " late" : "") }, (late ? "Atrasada: " : "Prazo: ") + fmtD(t.prazo));
}
function vProximos() {
  const open = S.tarefas.filter((t) => t.status !== "feito").sort(sortOpen).slice(0, 5);
  const counts = STATUS.map(([k, l]) => el("div", { class: "stat" }, el("b", {}, S.tarefas.filter((t) => t.status === k).length), el("span", {}, l)));
  const t0 = today();
  const camps = S.campanhas.filter((c) => c.status !== "concluida" && c.data >= t0).sort((a, b) => a.data.localeCompare(b.data)).slice(0, 2);

  const tarefasCard = el("section", { class: "card" }, el("h2", {}, "Próximas 5 tarefas"),
    open.length ? el("ul", { class: "list" }, open.map((t) => el("li", { class: "item" },
      el("div", {}, el("button", { class: "link-btn t", style: "text-decoration:none;color:inherit;padding:0;min-height:0;text-align:left", onclick: () => taskModal(t) }, t.titulo),
        el("div", { class: "meta" }, el("span", { class: "badge " + t.prioridade }, "Prioridade " + PRIO_LABEL[t.prioridade]), el("span", { class: "badge" }, STATUS_LABEL[t.status]),
          respBadge(t.responsavel), prazoEl(t), t.fase && el("span", { class: "muted small" }, t.fase))),
      el("button", { class: "btn small", title: "Marcar como feita", onclick: () => moveTask(t, "feito") }, "Concluir"))))
      : el("p", { class: "muted" }, S.tarefas.length ? "Nenhuma tarefa aberta. Bom trabalho!" : "Ainda não há tarefas. Crie a primeira no Kanban."));

  const campCard = el("section", { class: "card" }, el("h2", {}, "Próximas campanhas"),
    camps.length ? el("ul", { class: "list" }, camps.map((c) => {
      const dias = diffDays(c.data, t0), ini = addDays(c.data, -(c.preparo_dias || 0));
      const atrasado = ini <= t0;
      return el("li", { class: "item camp" },
        el("div", {}, el("div", { class: "t" }, c.nome), el("div", { class: "muted small" }, fmtD(c.data) + " | " + (c.plataformas || []).join(", ")),
          el("div", { class: "meta" }, el("span", { class: "badge" + (atrasado ? " late" : "") }, atrasado ? "Preparo já deveria ter começado (" + fmtD(ini) + ")" : "Começar preparo em " + fmtD(ini)), el("span", { class: "badge" }, c.status))),
        el("div", { class: "days" }, dias, el("br"), el("small", {}, dias === 1 ? "dia" : "dias")));
    })) : el("p", { class: "muted" }, "Nenhuma campanha futura cadastrada."));

  return el("div", { class: "grid" }, el("section", { class: "card" }, el("h2", {}, "Situação das tarefas"), el("div", { class: "stats" }, counts)),
    el("div", { class: "grid two" }, tarefasCard, campCard));
}

// ---------- 2. Kanban ----------
async function moveTask(t, status) {
  if (!t || t.status === status) return;
  const ordem = Math.max(0, ...S.tarefas.filter(x => x.status === status).map(x => x.ordem || 0)) + 1;
  await guarded(async () => { await change("tarefas", t, { status, ordem }); await sync(); });

}
function vKanban() {
  const f = (t) => (!filtros.fase || t.fase === filtros.fase) && (!filtros.responsavel || t.responsavel === filtros.responsavel) && (!filtros.plataforma || t.plataforma === filtros.plataforma);
  const mkFilter = (key, label, values) => el("div", {}, el("label", { for: "f-" + key }, label),
    sel([["", "Todos"], ...values.map((v) => [v, v])], filtros[key], { id: "f-" + key, onchange: (e) => { filtros[key] = e.target.value; renderView(); } }));
  const filters = el("div", { class: "filters" },
    mkFilter("fase", "Fase", uniq(S.tarefas.map((t) => t.fase))), mkFilter("responsavel", "Responsável", uniq(S.tarefas.map((t) => t.responsavel))),
    mkFilter("plataforma", "Plataforma", uniq(S.tarefas.map((t) => t.plataforma))),
    el("div", { style: "align-self:end" }, el("button", { class: "btn primary", style: "width:100%", onclick: () => taskModal(null) }, "Nova tarefa")));

  const displayed = new Map(S.tarefas.map(t => [t.id, t]));
  const cols = STATUS.map(([key, label], idx) => {
    const items = S.tarefas.filter((t) => t.status === key && f(t)).sort((a, b) => (a.ordem - b.ordem) || (a.id - b.id));
    const col = el("div", {
      class: "col", "data-status": key,
      ondragover: (e) => { e.preventDefault(); col.classList.add("over"); },
      ondragleave: () => col.classList.remove("over"),
      ondrop: (e) => { e.preventDefault(); col.classList.remove("over"); const id = Number(e.dataTransfer.getData("text/plain")); if (id) moveTask(displayed.get(id), key); }
    }, el("h3", {}, el("span", {}, label), el("span", { class: "muted" }, items.length)),
      el("div", { class: "cards" }, items.map((t) => {
        const card = el("article", {
          class: "kcard p-" + t.prioridade, draggable: "true",
          ondragstart: (e) => { e.dataTransfer.setData("text/plain", String(t.id)); e.dataTransfer.effectAllowed = "move"; card.classList.add("dragging"); },
          ondragend: () => card.classList.remove("dragging")
        },
          el("button", { class: "t", type: "button", onclick: () => taskModal(t), "aria-label": "Editar tarefa: " + t.titulo }, t.titulo),
          el("div", { class: "meta" }, el("span", { class: "badge " + t.prioridade }, PRIO_LABEL[t.prioridade]), respBadge(t.responsavel), t.plataforma && el("span", { class: "badge" }, t.plataforma), prazoEl(t)),
          t.fase && el("div", { class: "muted small", style: "margin-top:.3rem" }, t.fase),
          el("div", { class: "mv" },
            el("button", { class: "btn small", disabled: idx === 0, "aria-label": "Mover para " + STATUS[idx - 1]?.[1], onclick: () => moveTask(t, STATUS[idx - 1][0]) }, "←"),
            el("button", { class: "btn small", disabled: idx === STATUS.length - 1, "aria-label": "Mover para " + STATUS[idx + 1]?.[1], onclick: () => moveTask(t, STATUS[idx + 1][0]) }, "→")));
        return card;
      })));
    return col;
  });
  return el("div", {}, filters, el("div", { class: "board" }, cols));
}

function taskModal(t) {
  const isNew = !t, d = document.getElementById("modal");
  const v = t || { titulo: "", descricao: "", status: "a_fazer", prioridade: "media", responsavel: "", prazo: "", fase: "", plataforma: "" };
  const dl = (id, vals) => el("datalist", { id }, vals.map((x) => el("option", { value: x })));
  const f = {
    titulo: el("input", { type: "text", id: "m-titulo", required: true, value: v.titulo, maxlength: "200" }),
    descricao: el("textarea", { id: "m-desc", value: v.descricao || "" }),
    status: sel(STATUS, v.status, { id: "m-status" }), prioridade: sel(PRIO, v.prioridade, { id: "m-prio" }),
    responsavel: el("input", { type: "text", id: "m-resp", list: "dl-resp", value: v.responsavel || "" }),
    prazo: el("input", { type: "date", id: "m-prazo", value: v.prazo || "" }),
    fase: el("input", { type: "text", id: "m-fase", list: "dl-fase", value: v.fase || "" }),
    plataforma: el("input", { type: "text", id: "m-plat", list: "dl-plat", value: v.plataforma || "" })
  };
  const err = el("div", { "aria-live": "polite" });
  const fld = (label, node, id) => el("div", { class: "field" }, el("label", { for: id }, label), node);
  const form = el("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      const row = {
        titulo: f.titulo.value.trim(), descricao: f.descricao.value.trim() || null, status: f.status.value, prioridade: f.prioridade.value,
        responsavel: f.responsavel.value.trim() || null, prazo: f.prazo.value || null, fase: f.fase.value.trim() || null, plataforma: f.plataforma.value.trim() || null
      };
      if (!row.titulo) { err.replaceChildren(el("div", { class: "msg err" }, "Dê um título à tarefa.")); return; }
      try {
        if (isNew) {
          row.ordem = Math.max(0, ...S.tarefas.filter((x) => x.status === row.status).map((x) => x.ordem || 0)) + 1;
          await createRecord("tarefas", row, form);
        } else {
          await change("tarefas", t, row);
        }
        d.close(); await sync(); toast("Tarefa salva.");
      } catch (e2) { err.replaceChildren(el("div", { class: "msg err", role: "alert" }, friendly(e2))); }
    }
  },
    el("h2", {}, isNew ? "Nova tarefa" : "Editar tarefa"),
    fld("Título", f.titulo, "m-titulo"), fld("Descrição", f.descricao, "m-desc"),
    el("div", { class: "row" }, el("div", { style: "flex:1;min-width:140px" }, fld("Status", f.status, "m-status")), el("div", { style: "flex:1;min-width:140px" }, fld("Prioridade", f.prioridade, "m-prio"))),
    el("div", { class: "row" }, el("div", { style: "flex:1;min-width:140px" }, fld("Responsável", f.responsavel, "m-resp")), el("div", { style: "flex:1;min-width:140px" }, fld("Prazo", f.prazo, "m-prazo"))),
    el("div", { class: "row" }, el("div", { style: "flex:1;min-width:140px" }, fld("Fase", f.fase, "m-fase")), el("div", { style: "flex:1;min-width:140px" }, fld("Plataforma", f.plataforma, "m-plat"))),
    dl("dl-resp", uniq(["Carol", "Nathalia", "Nós duas", ...S.tarefas.map((x) => x.responsavel)])), dl("dl-fase", uniq(S.tarefas.map((x) => x.fase))), dl("dl-plat", uniq([...PLATAFORMAS, "Telegram", "WhatsApp", ...S.tarefas.map((x) => x.plataforma)])),
    err,
    el("div", { class: "row end" },
      !isNew && el("button", {
        class: "btn danger", type: "button", style: "margin-right:auto",
        onclick: async () => {
          if (!confirm("Mover esta tarefa para a lixeira?")) return;
          try { await discard("tarefas", t); await loadAll(); d.close(); renderView(); toast("Tarefa excluída."); }
          catch (e2) { err.replaceChildren(el("div", { class: "msg err", role: "alert" }, friendly(e2))); }
        }
      }, "Excluir"),
      el("button", { class: "btn", type: "button", onclick: () => d.close() }, "Cancelar"), el("button", { class: "btn primary", type: "submit" }, "Salvar")));
  d.replaceChildren(form); d.showModal(); f.titulo.focus();
}

// ---------- 3. Metricas ----------
const MFIELDS = [
  ["membros_wpp", "Membros WPP", "int"], ["membros_tg", "Membros TG", "int"], ["entradas", "Entradas", "int"], ["saidas", "Saídas", "int"],
  ["posts_wpp", "Posts WPP", "int"], ["posts_tg", "Posts TG", "int"], ["cliques", "Cliques", "int"], ["pedidos", "Pedidos", "int"],
  ["comissao_shopee", "Comissão Shopee (R$)", "num"], ["comissao_amazon", "Comissão Amazon (R$)", "num"], ["comissao_ml", "Comissão ML (R$)", "num"],
  ["tempo_min", "Tempo (min)", "int"], ["nota", "Nota", "text"]
];
const comTotal = (r) => (Number(r.comissao_shopee) || 0) + (Number(r.comissao_amazon) || 0) + (Number(r.comissao_ml) || 0);
const membrosTotal = (r) => (r.membros_wpp == null && r.membros_tg == null ? null : (r.membros_wpp || 0) + (r.membros_tg || 0));

function windowRows(n) { const from = addDays(today(), -(n - 1)); return S.metricas.filter((r) => r.data >= from && r.data <= today()); }
function totalsCard(n) {
  const rows = windowRows(n);
  const posts = sum(rows, (r) => (r.posts_wpp || 0) + (r.posts_tg || 0));
  const total = sum(rows, comTotal);
  const impr = sum(rows, (r) => (r.membros_wpp || 0) * (r.posts_wpp || 0));
  const cliques = sum(rows, "cliques");
  const saldo = sum(rows, "entradas") - sum(rows, "saidas");
  const atual = S.metricas.find((r) => membrosTotal(r) !== null);
  const dd = (k, v) => [el("dt", {}, k), el("dd", {}, v)];
  return el("section", { class: "card" }, el("h3", {}, `Últimos ${n} dias`), el("p", { class: "muted small" }, rows.length + " dia(s) com registro"),
    el("dl", { class: "kv" },
      dd("Cliques", num(cliques)), dd("Pedidos", num(sum(rows, "pedidos"))),
      dd("Comissão total", brl(total)), dd("Shopee", brl(sum(rows, "comissao_shopee"))), dd("Amazon", brl(sum(rows, "comissao_amazon"))), dd("Mercado Livre", brl(sum(rows, "comissao_ml"))),
      dd("Saldo de membros (entradas menos saídas)", (saldo > 0 ? "+" : "") + num(saldo)),
      dd("Membros agora (WPP + TG)", atual ? num(membrosTotal(atual)) : "n/d"),
      dd("R$ por post", posts ? brl(total / posts) : "n/d"),
      dd("CTR aprox. (cliques / (membros WPP x posts WPP))", impr ? ((cliques / impr) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%" : "n/d")));
}

function chartEl() {
  const t0 = today(), days = Array.from({ length: 30 }, (_, i) => addDays(t0, i - 29));
  const by = Object.fromEntries(S.metricas.map((r) => [r.data, r]));
  const com = days.map((d) => (by[d] ? comTotal(by[d]) : null)), mem = days.map((d) => (by[d] ? membrosTotal(by[d]) : null));
  const NS = "http://www.w3.org/2000/svg", W = 640, H = 240, L = 48, R = 52, T = 14, B = 30;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "chart"); svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Gráfico de linhas dos últimos 30 dias: comissão total em reais e total de membros");
  const add = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text !== undefined) n.textContent = text; svg.append(n); return n; };
  const any = (a) => a.some((v) => v !== null);
  if (!any(com) && !any(mem)) return el("p", { class: "muted" }, "Sem dados nos últimos 30 dias. Adicione o registro de hoje para ver o gráfico.");
  const x = (i) => L + (i * (W - L - R)) / 29;
  const scale = (arr, left) => {
    const vals = arr.filter((v) => v !== null), lo = left ? 0 : Math.min(...vals), hi = Math.max(...vals);
    const min = left ? 0 : Math.max(0, lo - (hi - lo) * 0.1 - (hi === lo ? 1 : 0)), max = hi === lo && left ? hi + 1 : hi + (hi - min) * 0.1 + (hi === min ? 1 : 0);
    return { min, max, y: (v) => T + (H - T - B) * (1 - (v - min) / (max - min || 1)) };
  };
  const sc = any(com) ? scale(com, true) : null, sm = any(mem) ? scale(mem, false) : null;
  for (let g = 0; g <= 4; g++) { const y = T + ((H - T - B) * g) / 4; add("line", { x1: L, x2: W - R, y1: y, y2: y, stroke: "currentColor", "stroke-opacity": ".12" }); }
  if (sc) for (let g = 0; g <= 4; g++) add("text", { x: L - 6, y: T + ((H - T - B) * g) / 4 + 4, "text-anchor": "end" }, Math.round(sc.max - ((sc.max - sc.min) * g) / 4));
  if (sm) for (let g = 0; g <= 4; g++) add("text", { x: W - R + 6, y: T + ((H - T - B) * g) / 4 + 4 }, Math.round(sm.max - ((sm.max - sm.min) * g) / 4));
  [0, 7, 14, 21, 29].forEach((i) => add("text", { x: x(i), y: H - 10, "text-anchor": i === 0 ? "start" : i === 29 ? "end" : "middle" }, fmtShort(days[i])));
  const line = (arr, s, color, dash) => {
    let path = "";
    arr.forEach((v, i) => { path += v === null ? "" : (path && arr[i - 1] !== null && arr[i - 1] !== undefined ? "L" : "M") + x(i).toFixed(1) + " " + s.y(v).toFixed(1) + " "; });
    add("path", { d: path, fill: "none", stroke: color, "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round", ...(dash ? { "stroke-dasharray": dash } : {}) });
    arr.forEach((v, i) => { if (v !== null) { const c = add("circle", { cx: x(i), cy: s.y(v), r: 3.5, fill: color }); const tt = document.createElementNS(NS, "title"); tt.textContent = fmtD(days[i]) + ": " + (color === "var(--accent)" ? brl(v) : num(v) + " membros"); c.append(tt); } });
  };
  if (sc) line(com, sc, "var(--accent)");
  if (sm) line(mem, sm, "var(--blue)", "6 4");
  const wrap = el("div", {}, svg, el("div", { class: "legend" },
    el("span", {}, el("i", { style: "background:var(--accent)" }), "Comissão total (R$, eixo esquerdo)"),
    el("span", {}, el("i", { style: "background:var(--blue)" }), "Membros WPP + TG (eixo direito, tracejado)")));
  return wrap;
}

function vMetricas() {
  const wrap = el("div", { class: "grid" });
  const sumBox = el("div", { class: "totals" }), chartBox = el("section", { class: "card" });
  const refreshAside = () => { sumBox.replaceChildren(totalsCard(7), totalsCard(30)); chartBox.replaceChildren(el("h3", {}, "Comissão e membros (30 dias)"), chartEl()); };
  refreshAside();

  // formulario de novo dia
  const snapshot = new Map(S.metricas.map(r => [r.data, r]));
  const inputs = {}, dataIn = el("input", { type: "date", id: "n-data", value: today(), required: true });
  const err = el("div");
  const addForm = el("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      const row = { data: dataIn.value };
      MFIELDS.forEach(([k, , type]) => { const v = inputs[k].value; const val = type === "int" ? toIntOrNull(v) : type === "num" ? toNumOrNull(v) : v.trim() || null; if (val !== null) row[k] = val; }); // so envia campos preenchidos: nao apaga o que o robo gravou
      try {
        const before = snapshot.get(row.data);
        if (before) {
          const { data, ...fields } = row;
          await change("metricas_diarias", before, fields);
        } else await createRecord("metricas_diarias", row, addForm);
        await loadAll(); toast("Dia salvo."); renderView();
      } catch (e2) { err.replaceChildren(el("div", { class: "msg err", role: "alert" }, friendly(e2))); }
    }
  }, el("h3", {}, "Adicionar ou atualizar um dia"), el("p", { class: "muted small" }, "Se a data já existir, os valores dela são substituídos."),
    el("div", { class: "addgrid" }, el("div", {}, el("label", { for: "n-data" }, "Data"), dataIn),
      MFIELDS.map(([k, l, type]) => { inputs[k] = el("input", { id: "n-" + k, type: type === "text" ? "text" : "number", inputmode: type === "num" ? "decimal" : type === "int" ? "numeric" : null, step: type === "num" ? "0.01" : type === "int" ? "1" : null, min: type === "text" ? null : "0" }); return el("div", {}, el("label", { for: "n-" + k }, l), inputs[k]); })),
    err, el("div", { class: "row", style: "margin-top:.75rem" }, el("button", { class: "btn primary", type: "submit" }, "Salvar dia")));

  // tabela editavel
  const rowsSorted = S.metricas;
  const saveCell = async (r, k, type, node) => {
    const val = type === "int" ? toIntOrNull(node.value) : type === "num" ? toNumOrNull(node.value) : node.value.trim() || null;
    if (val === (r[k] ?? null)) return;
    const old = r[k];
    try { const saved = await change("metricas_diarias", r, { [k]: val }); Object.assign(r, saved); refreshAside(); scheduleSync(); toast("Salvo."); }
    catch (e) { node.value = old ?? ""; toast(friendly(e), true); }
  };
  const table = el("table", {}, el("thead", {}, el("tr", {}, el("th", {}, "Data"), MFIELDS.map(([, l]) => el("th", {}, l)), el("th", {}, "Excluir"))),
    el("tbody", {}, rowsSorted.map((r) => el("tr", {}, el("td", { style: "white-space:nowrap;font-weight:600" }, fmtD(r.data)),
      MFIELDS.map(([k, l, type]) => { const n = el("input", { type: type === "text" ? "text" : "number", "aria-label": `${l} em ${fmtD(r.data)}`, value: r[k] ?? "", step: type === "num" ? "0.01" : type === "int" ? "1" : null, min: type === "text" ? null : "0", onchange: () => saveCell(r, k, type, n) }); return el("td", { class: type === "text" ? "wide" : "" }, n); }),
      el("td", {}, el("button", { class: "btn small danger", "aria-label": "Excluir dia " + fmtD(r.data), onclick: async () => { if (!confirm("Excluir o registro de " + fmtD(r.data) + "?")) return; await guarded(async () => { await discard("metricas_diarias", r); await loadAll(); renderView(); }, "Registro excluído."); } }, "X"))))));
  const tableCard = el("section", {}, el("div", { class: "row", style: "justify-content:space-between;margin-bottom:.5rem" }, el("h3", { style: "margin:0" }, "Planilha diária"),
    el("button", { class: "btn", onclick: () => csvDownload("metricas", ["data", ...MFIELDS.map(([, l]) => l)], [...S.metricas].reverse().map((r) => [r.data, ...MFIELDS.map(([k]) => r[k])])) }, "Exportar CSV")),
    S.metricas.length ? el("div", { class: "scroll" }, table) : el("p", { class: "muted" }, "Nenhum dia registrado ainda."));

  wrap.append(el("section", { class: "card" }, addForm), sumBox, chartBox, tableCard);
  return wrap;
}

// ---------- 4. Campanhas ----------
function vCampanhas() {
  const t0 = today();
  const err = el("div");
  const nome = el("input", { type: "text", id: "c-nome", required: true }), data = el("input", { type: "date", id: "c-data", required: true });
  const prep = el("input", { type: "number", id: "c-prep", min: "0", value: "7" });
  const checks = PLATAFORMAS.map((p) => el("input", { type: "checkbox", value: p, checked: p === "Shopee", id: "c-p-" + p }));
  const add = el("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      const row = { nome: nome.value.trim(), data: data.value, preparo_dias: toIntOrNull(prep.value) ?? 7, plataformas: checks.filter((c) => c.checked).map((c) => c.value), status: "planejar" };
      try { await createRecord("campanhas", row, add); await loadAll(); toast("Campanha criada."); renderView(); }
      catch (e2) { err.replaceChildren(el("div", { class: "msg err", role: "alert" }, friendly(e2))); }
    }
  }, el("h3", {}, "Nova campanha"),
    el("div", { class: "addgrid" }, el("div", {}, el("label", { for: "c-nome" }, "Nome"), nome), el("div", {}, el("label", { for: "c-data" }, "Data"), data), el("div", {}, el("label", { for: "c-prep" }, "Dias de preparo"), prep)),
    el("div", { class: "row", style: "margin:.6rem 0" }, el("b", { class: "small" }, "Plataformas:"), checks.map((c, i) => el("label", { style: "display:inline-flex;gap:.3rem;align-items:center;font-weight:400;margin:0", for: c.id }, c, PLATAFORMAS[i]))),
    err, el("button", { class: "btn primary", type: "submit" }, "Adicionar"));

  const patch = async (c, changes, node) => {
    try { const saved = await change("campanhas", c, changes); Object.assign(c, saved); await loadAll(); renderView(); toast("Salvo."); }
    catch (e) { toast(friendly(e), true); scheduleSync(); }

  };
  const table = el("table", {}, el("thead", {}, el("tr", {}, ["Campanha", "Data", "Faltam", "Começar preparo em", "Preparo (dias)", "Plataformas", "Status", "Comissão (R$)", "Aprendizados", ""].map((h) => el("th", {}, h)))),
    el("tbody", {}, S.campanhas.map((c) => {
      const dias = diffDays(c.data, t0), ini = addDays(c.data, -(c.preparo_dias || 0));
      const done = c.status === "concluida";
      const com = el("input", { type: "number", step: "0.01", min: "0", "aria-label": "Comissão de " + c.nome, value: c.comissao ?? "", onchange: () => patch(c, { comissao: toNumOrNull(com.value) }) });
      const apr = el("textarea", { rows: "1", "aria-label": "Aprendizados de " + c.nome, value: c.aprendizados || "", onchange: () => patch(c, { aprendizados: apr.value.trim() || null }) });
      const prepIn = el("input", { type: "number", min: "0", "aria-label": "Dias de preparo de " + c.nome, value: c.preparo_dias ?? 0, onchange: () => patch(c, { preparo_dias: toIntOrNull(prepIn.value) ?? 0 }) });
      return el("tr", {}, el("td", { style: "font-weight:600;min-width:9rem" }, c.nome), el("td", { style: "white-space:nowrap" }, fmtD(c.data)),
        el("td", { style: "white-space:nowrap" }, done ? "" : dias < 0 ? el("span", { class: "badge late" }, "passou há " + -dias + " d") : dias + " dia" + (dias === 1 ? "" : "s")),
        el("td", { style: "white-space:nowrap" }, done ? "" : el("span", { class: !done && ini <= t0 && dias >= 0 ? "prazo late" : "" }, fmtD(ini))), el("td", {}, prepIn),
        el("td", {}, (c.plataformas || []).join(", ")),
        el("td", {}, sel(CAMP_STATUS, c.status, { "aria-label": "Status de " + c.nome, onchange: (e) => patch(c, { status: e.target.value }) })), el("td", {}, com), el("td", { class: "wide" }, apr),
        el("td", {}, el("button", { class: "btn small danger", "aria-label": "Excluir " + c.nome, onclick: async () => { if (!confirm("Excluir a campanha " + c.nome + "?")) return; await guarded(async () => { await discard("campanhas", c); await loadAll(); renderView(); }, "Campanha excluída."); } }, "X")));
    })));
  return el("div", { class: "grid" }, el("section", { class: "card" }, add),
    el("section", {}, el("div", { class: "row", style: "justify-content:space-between;margin-bottom:.5rem" }, el("h3", { style: "margin:0" }, "Calendário de campanhas"),
      el("button", { class: "btn", onclick: () => csvDownload("campanhas", ["campanha", "data", "dias_restantes", "comecar_preparo_em", "preparo_dias", "plataformas", "status", "comissao", "aprendizados"], S.campanhas.map((c) => [c.nome, c.data, diffDays(c.data, t0), addDays(c.data, -(c.preparo_dias || 0)), c.preparo_dias, c.plataformas, c.status, c.comissao, c.aprendizados])) }, "Exportar CSV")),
      S.campanhas.length ? el("div", { class: "scroll" }, table) : el("p", { class: "muted" }, "Nenhuma campanha ainda.")));
}

// ---------- 5. Decisoes ----------
function vDecisoes() {
  const err = el("div");
  const data = el("input", { type: "date", id: "d-data", value: today(), required: true }), dec = el("textarea", { id: "d-dec", required: true }), mot = el("textarea", { id: "d-mot" });
  const resp = el("input", { type: "text", id: "d-resp", list: "dl-d-resp" });
  const add = el("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      const row = { data: data.value, decisao: dec.value.trim(), motivo: mot.value.trim() || null, responsavel: resp.value.trim() || null };
      try { await createRecord("decisoes", row, add); await loadAll(); toast("Decisão registrada."); renderView(); }
      catch (e2) { err.replaceChildren(el("div", { class: "msg err", role: "alert" }, friendly(e2))); }
    }
  }, el("h3", {}, "Registrar decisão"),
    el("div", { class: "field" }, el("label", { for: "d-data" }, "Data"), data), el("div", { class: "field" }, el("label", { for: "d-dec" }, "Decisão"), dec),
    el("div", { class: "field" }, el("label", { for: "d-mot" }, "Motivo"), mot), el("div", { class: "field" }, el("label", { for: "d-resp" }, "Quem decidiu"), resp),
    el("datalist", { id: "dl-d-resp" }, ["Carol", "Nathalia", "Nós duas"].map((x) => el("option", { value: x }))), err, el("button", { class: "btn primary", type: "submit" }, "Registrar"));
  const list = S.decisoes.length ? el("ul", { class: "list" }, S.decisoes.map((d) => el("li", { class: "item" },
    el("div", {}, el("div", { class: "muted small" }, fmtD(d.data) + (d.responsavel ? " | " + d.responsavel : "")), el("div", { class: "t" }, d.decisao), d.motivo && el("div", { class: "muted" }, "Motivo: " + d.motivo)),
    el("button", { class: "btn small danger", "aria-label": "Excluir decisão", onclick: async () => { if (!confirm("Excluir esta decisão do registro?")) return; await guarded(async () => { await discard("decisoes", d); await loadAll(); renderView(); }, "Decisão excluída."); } }, "X"))))
    : el("p", { class: "muted" }, "Nenhuma decisão registrada ainda. Anote aqui o que vocês decidirem, para não esquecer o porquê.");
  return el("div", { class: "grid two" }, el("section", { class: "card" }, add), el("section", { class: "card" }, el("h3", {}, "Histórico"), list));
}

// ---------- 6. Links ----------
function vLinks() {
  const items = [
    ["Planilha Google (Apps Script)", links.LINK_PLANILHA, "LINK_PLANILHA"], ["Canal do Telegram", links.LINK_TELEGRAM, "LINK_TELEGRAM"],
    ["Grupo do WhatsApp", links.LINK_GRUPO_WPP, "LINK_GRUPO_WPP"], ["Painel Shopee Afiliados", "https://affiliate.shopee.com.br", null], ["Guia", links.LINK_GUIA, "LINK_GUIA"]
  ];
  return el("section", { class: "card" }, el("h2", {}, "Links úteis"),
    el("div", { class: "links" }, items.map(([label, url, key]) => /^https:\/\//i.test(url || "")
      ? el("a", { class: "btn", href: url, target: "_blank", rel: "noopener noreferrer" }, label)
      : el("span", { class: "btn", "aria-disabled": "true", title: "Configure " + key + " na tabela painel_links" }, label + " (não configurado)"))),
    el("p", { class: "muted small", style: "margin-top:1rem" }, "Os links sem configuração aparecem apagados. A administradora pode ativá-los na tabela painel_links."));
}

function vLixeira() {
  const wrap = el("section", { class: "card" }, el("h2", {}, "Lixeira"));
  if (!trash.length) wrap.append(el("p", {}, "A lixeira está vazia."));
  for (const { table, row } of trash) {
    const title = row.titulo || row.nome || row.decisao || fmtD(row.data);
    wrap.append(el("div", { class: "item" }, el("span", {}, title),
      el("button", { class: "btn small", onclick: () => guarded(async () => {
        await change(table, row, { excluido_em: null }); await loadAll(); renderView();
      }, "Registro recuperado.") }, "Recuperar")));
  }
  return wrap;
}
function vHistorico() {
  const list = el("ul", { class: "list" });
  const wrap = el("section", { class: "card" }, el("h2", {}, "Últimas 100 alterações"), list);
  q(sb.from("painel_historico").select("instante,tabela,chave,operacao,nome_autora,origem").order("id", { ascending: false }).limit(100))
    .then(rows => {
      if (!rows.length) list.append(el("li", {}, "Ainda não há alterações registradas."));
      for (const r of rows) list.append(el("li", { class: "item" },
        new Date(r.instante).toLocaleString("pt-BR") + " · " + (r.nome_autora || r.origem) +
        " · " + r.operacao + " · " + r.tabela + " #" + r.chave));
    }).catch(e => { wrap.append(el("p", { role: "alert" }, friendly(e))); });
  return wrap;
}
function clearSession() {
  generation++; readSequence++; clearTimeout(rtTimer);
  $app.replaceChildren();
  document.getElementById("toast").hidden = true;
  for (const key of Object.keys(filtros)) filtros[key] = "";
  const old = rtChannel; rtChannel = null;
  if (old) sb.removeChannel(old);
  const modal = document.getElementById("modal");
  if (modal.open) modal.close();
  modal.replaceChildren();
  for (const section of Object.keys(S)) S[section] = [];
  trash = []; links = {}; pendingRender = false;
  enteredFor = null; isMember = false; recovery = false; live = false; setStatus("conectando");
}
// ---------- inicializacao ----------
async function boot() {
  if (!configOk) return showSetup();
  const createClient = window.supabase?.createClient;
  if (!createClient) {
    $app.replaceChildren(el("div", { class: "center" }, el("div", { class: "card" }, el("h1", {}, "Sem conexão"), el("div", { class: "msg err" }, "Não foi possível carregar a biblioteca do Supabase. Verifique a internet e recarregue a página."), el("button", { class: "btn primary", onclick: () => location.reload() }, "Recarregar"))));
    return;
  }
  sb = createClient(CFG.SUPABASE_URL.trim(), CFG.SUPABASE_ANON_KEY.trim(), { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  sb.auth.onAuthStateChange((event, s) => {
    if (session?.user.id !== s?.user.id || !s || event === "PASSWORD_RECOVERY") clearSession();
    session = s;
    if (!s) return showLogin(event === "SIGNED_OUT" ? "Você saiu." : "");
    if (event === "PASSWORD_RECOVERY") { recovery = true; return showNewPassword(); }
    if (!recovery && enteredFor !== s.user.id) {
      enteredFor = s.user.id;
      setTimeout(enterApp, 0);
    }
  });

}
// App instalavel (PWA): registra o service worker (caminho relativo, funciona no GitHub Pages).
function registrarSW() {
  if (!("serviceWorker" in navigator)) return;
  const reg = () => navigator.serviceWorker.register("sw.js", { scope: "./" }).catch((e) => console.warn("Service worker não registrado:", e));
  if (document.readyState === "complete") reg(); else window.addEventListener("load", reg);
}
registrarSW();
boot();
